"""
/job-agent/analyze and /job-agent/analyze/stream with the graph's services mocked.

Run from backend/:
    python -m unittest app.api.v1.test_job_agent_stream -v
"""

import json
import os
from pathlib import Path
import tempfile
import unittest
from contextlib import ExitStack
from unittest.mock import AsyncMock, patch

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.api.v1 import job_agent as job_agent_api
from app.api.v1.auth import get_current_user_optional
from app.db.base import Base
from app.db.session import get_db
from app.models.job_analysis import JobAnalysis
from app.models.user import User
from app.schemas.tailor import ResumeTailorResponse
from app.services.browser import url_safety
from app.services.browser.url_safety import BLOCKED_MESSAGE
from app.services.job_agent import nodes
from app.services.resume.parser import ResumeParser
from app.services.job_agent.test_graph import JOB_URL, patch_services


# Own throwaway DB, whatever engine app.db.session created on import
# (another test module may have imported it first with the default DATABASE_URL).
_DB_DIR = tempfile.mkdtemp()
TEST_DB_URL = f"sqlite:///{_DB_DIR}/test.db"
test_engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestSession()
    try:
        yield db
    finally:
        db.close()


def parse_sse(body: str) -> list[tuple[str, object]]:
    """[(event, data)] from an SSE body; comments (": ping") are skipped."""
    messages = []
    for block in body.split("\n\n"):
        lines = [line for line in block.split("\n") if line and not line.startswith(":")]
        if not lines:
            continue
        fields = dict(line.split(": ", 1) for line in lines)
        messages.append((fields["event"], json.loads(fields["data"])))
    return messages


def without_durations(response: dict) -> dict:
    # Timings differ between two runs; everything else must match.
    return {
        **response,
        "trace": [{**e, "duration_ms": 0} for e in response["trace"]],
    }


RETRY_THEN_OK = [
    # Attempt 1 adds a skill that isn't on the resume → retry.
    ResumeTailorResponse(improved_summary="v1", improved_skills=["Python", "Rust"]),
    ResumeTailorResponse(improved_summary="v2", improved_skills=["Python"]),
]


class JobAgentStreamTest(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        Base.metadata.create_all(bind=test_engine)

    def setUp(self):
        # Every DB access the endpoints make goes to the temp DB:
        # get_db (/analyze, optional auth) and SessionLocal (the stream's history save).
        app.dependency_overrides[get_db] = override_get_db
        self.addCleanup(app.dependency_overrides.clear)
        session_patch = patch.object(job_agent_api, "SessionLocal", TestSession)
        session_patch.start()
        self.addCleanup(session_patch.stop)

        # Safety: never write to the real DB.
        bound_url = str(job_agent_api.SessionLocal.kw["bind"].url)
        assert bound_url == TEST_DB_URL, bound_url

        self.client = TestClient(app)
        self.stack = ExitStack()
        self.stack.enter_context(
            patch.object(job_agent_api, "read_pdf_text", return_value="resume text")
        )
        self.addCleanup(lambda: self.stack.close())

        # DNS for the job URL: a public address, no network.
        for target in (
            patch.object(url_safety, "resolve", AsyncMock(return_value=["93.184.215.14"])),
            patch.object(url_safety.settings, "ALLOW_PRIVATE_JOB_URLS", False),
        ):
            target.start()
            self.addCleanup(target.stop)

    def post(self, path: str, job_url: str = JOB_URL, content: bytes = b"%PDF-fake"):
        return self.client.post(
            path,
            files={"resume": ("resume.pdf", content, "application/pdf")},
            data={"job_url": job_url},
        )

    def stream(self, **kwargs):
        response = self.post("/job-agent/analyze/stream", **kwargs)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
        self.assertEqual(response.headers["cache-control"], "no-cache")
        self.assertEqual(response.headers["x-accel-buffering"], "no")
        return parse_sse(response.text)

    def test_stream_sends_trace_in_node_order_then_the_analyze_body(self):
        patch_services(self.stack, match_score=55, tailor_outputs=RETRY_THEN_OK)
        messages = self.stream()

        kinds = [kind for kind, _ in messages]
        self.assertEqual(kinds.count("result"), 1)
        self.assertEqual(kinds[-1], "result")
        self.assertNotIn("error", kinds)

        traces = [data for kind, data in messages if kind == "trace"]
        self.assertEqual(
            [(e["node"], e["status"]) for e in traces],
            [
                ("parse_resume", "started"), ("parse_resume", "done"),
                ("extract_job_page", "started"), ("extract_job_page", "done"),
                ("parse_job", "started"), ("parse_job", "done"),
                ("match_resume", "started"), ("match_resume", "done"),
                ("tailor_resume", "started"), ("tailor_resume", "retry"),
                ("tailor_resume", "started"), ("tailor_resume", "done"),
                ("generate_cover_letter", "started"), ("generate_cover_letter", "done"),
            ],
        )
        retry = traces[9]
        self.assertIn("found 1 skill not in your resume", retry["message"])

        streamed = messages[-1][1]

        # Same mocked run through /analyze.
        self.stack.close()
        self.stack = ExitStack()
        self.stack.enter_context(
            patch.object(job_agent_api, "read_pdf_text", return_value="resume text")
        )
        patch_services(self.stack, match_score=55, tailor_outputs=list(RETRY_THEN_OK))
        plain = self.post("/job-agent/analyze")
        self.assertEqual(plain.status_code, 200)

        self.assertEqual(without_durations(streamed), without_durations(plain.json()))

        # The saved trace holds only finished events (no "started").
        self.assertEqual(
            [(e["node"], e["status"]) for e in streamed["trace"]],
            [(e["node"], e["status"]) for e in traces if e["status"] != "started"],
        )

    def test_analyze_body_keeps_existing_fields_and_adds_trace(self):
        patch_services(self.stack, match_score=85)
        body = self.post("/job-agent/analyze").json()

        self.assertEqual(
            set(body),
            {
                "success", "job", "match", "evidence_map", "original_resume",
                "tailored_resume", "cover_letter", "validation", "trace",
            },
        )
        self.assertTrue(body["success"])
        self.assertEqual(body["job"]["title"], "AI Engineer Intern")
        self.assertEqual(body["match"]["score"], 85)
        self.assertIsNone(body["tailored_resume"])  # score >= 70 skips tailoring
        self.assertEqual(
            [e["node"] for e in body["trace"]],
            ["parse_resume", "extract_job_page", "parse_job", "match_resume", "generate_cover_letter"],
        )

    def test_node_failure_sends_error_trace_and_error_event(self):
        for exc, status in ((ValueError("Job page is empty"), 400), (RuntimeError("boom"), 500)):
            with self.subTest(status=status):
                patch_services(self.stack, match_score=55)
                self.stack.enter_context(
                    patch.object(nodes.JobPageParser, "parse", side_effect=exc)
                )
                messages = self.stream()

                self.assertEqual(messages[-2][0], "trace")
                self.assertEqual(messages[-2][1]["node"], "parse_job")
                self.assertEqual(messages[-2][1]["status"], "error")
                self.assertNotIn("result", [kind for kind, _ in messages])

                kind, data = messages[-1]
                self.assertEqual(kind, "error")
                self.assertEqual(data["status"], status)

                # Same message /analyze gives.
                plain = self.post("/job-agent/analyze")
                self.assertEqual(plain.status_code, status)
                self.assertEqual(plain.json()["detail"], data["message"])

    def test_validation_errors_are_plain_400_json(self):
        for kwargs in ({"job_url": "not a url"}, {"job_url": "https://"}):
            with self.subTest(**kwargs):
                response = self.post("/job-agent/analyze/stream", **kwargs)
                self.assertEqual(response.status_code, 400)
                self.assertTrue(response.headers["content-type"].startswith("application/json"))
                self.assertIn("Invalid job URL", response.json()["detail"])

        # Private / local addresses (SSRF), on both endpoints.
        for path in ("/job-agent/analyze", "/job-agent/analyze/stream"):
            with self.subTest(path=path):
                response = self.post(path, job_url="http://169.254.169.254/latest/meta-data/")
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["detail"], BLOCKED_MESSAGE)

        # A file that isn't a PDF goes through the real PDF reader.
        self.stack.close()
        response = self.post("/job-agent/analyze/stream", content=b"just text, not a pdf")
        self.assertEqual(response.status_code, 400)
        self.assertTrue(response.headers["content-type"].startswith("application/json"))

    def test_streamed_run_saves_history_for_signed_in_user(self):
        with TestSession() as db:
            user = User(name="Stream Test", email="stream-test@example.com", hashed_password="x")
            db.add(user)
            db.commit()
            db.refresh(user)
            user_id = user.id

        app.dependency_overrides[get_current_user_optional] = lambda: user
        patch_services(self.stack, match_score=55)
        messages = self.stream()

        result = messages[-1][1]
        self.assertEqual(messages[-1][0], "result")
        self.assertIn("id", result)

        with TestSession() as db:
            saved = db.get(JobAnalysis, int(result["id"]))
            self.assertEqual(saved.user_id, user_id)
            self.assertEqual(saved.job_url, JOB_URL)
            self.assertEqual(saved.result_data["trace"], result["trace"])

    def test_sample_resume_pdf_runs_end_to_end(self):
        """The demo's sample PDF goes through the real PDF reader and resume parser."""
        sample = Path(__file__).resolve().parents[4] / "frontend" / "public" / "samples" / "alex-morgan-resume.pdf"
        real_parse = ResumeParser.parse

        self.stack.close()  # use the real read_pdf_text
        self.stack = ExitStack()
        mocks = patch_services(self.stack, match_score=55)
        mocks["resume_parse"].side_effect = real_parse

        messages = self.stream(content=sample.read_bytes())
        self.assertEqual(messages[-1][0], "result")

        resume = messages[-1][1]["original_resume"]
        self.assertEqual(resume["contact_info"]["name"], "Alex Morgan")
        self.assertEqual(
            [job["company"] for job in resume["work_experience"]],
            ["Tidewell Labs", "Orbitfold Software"],
        )
        self.assertEqual([p["title"] for p in resume["projects"]], ["DocQuery", "ShipLog"])
        self.assertIn("LangChain", resume["skills"])


if __name__ == "__main__":
    unittest.main()
