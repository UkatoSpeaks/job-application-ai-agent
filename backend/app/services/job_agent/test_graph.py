"""
Graph flow tests with Playwright and every LLM call mocked.

Run from backend/:
    python -m unittest app.services.job_agent.test_graph -v
"""

import os
import unittest
from contextlib import ExitStack
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from app.schemas.cover_letter import CoverLetterResponse
from app.schemas.job_description import JobDescription
from app.schemas.job_page import JobPage
from app.schemas.resume import ParsedResume, Project
from app.schemas.tailor import ResumeTailorResponse

from app.services.job_agent import nodes
from app.services.job_agent.graph import job_agent_graph


JOB_URL = "https://jobs.example.com/ai-engineer-intern"

RESUME = ParsedResume(
    name="Test Candidate",
    skills={"Languages": ["Python", "SQL"]},
    projects=[Project(title="ApplyAI", tech_stack=["Python"])],
)

JOB = JobDescription(
    title="AI Engineer Intern",
    company="Acme",
    location="Remote",
    summary="Build LLM features.",
    responsibilities=["Ship agents"],
    required_skills=["Python", "Rust"],
)

JOB_PAGE = JobPage(
    url=JOB_URL,
    job_description="AI Engineer Intern at Acme. " * 50,
)

COVER_LETTER = CoverLetterResponse(
    company="Acme",
    job_title="AI Engineer Intern",
    cover_letter="Dear Acme team, ...",
    email_subject="Application: AI Engineer Intern",
    email_body="Please find my application attached.",
)


def patch_services(stack: ExitStack, match_score: int, tailor_outputs=None) -> dict:
    """
    Patch Playwright, the LLM-backed services and the matcher.

    Grounding validation stays real for the checks done in the node
    (skills / projects / companies); only the validator's own rewriting
    step is passed through so each tailor output reaches the node as-is.
    """
    tailor_outputs = tailor_outputs or [
        ResumeTailorResponse(improved_summary="Python dev", improved_skills=["Python"])
    ]

    def p(target, **kwargs):
        return stack.enter_context(patch.object(*target, **kwargs))

    return {
        "resume_parse": p((nodes.ResumeParser, "parse"), return_value=RESUME),
        "extract": p((nodes.JobPageExtractor, "extract"), new=AsyncMock(return_value=JOB_PAGE)),
        "page_parse": p((nodes.JobPageParser, "parse"), return_value=JOB),
        "llm_parse": p((nodes.JobDescriptionLLMParser, "parse"), return_value=JOB),
        "match": p(
            (nodes.ResumeJobMatcher, "match"),
            return_value=MagicMock(
                match_score=match_score,
                matched_skills=["Python"],
                missing_skills=["Rust"],
            ),
        ),
        "similarity": p((nodes.SimilarityCalculator, "percentage"), return_value=48),
        # None = evidence check unavailable, so the keyword matcher's score above is used.
        "evidence": p((nodes.EvidenceMatcher, "check"), return_value=None),
        "tailor": p((nodes.ResumeTailor, "tailor"), side_effect=tailor_outputs),
        "validate_tailored": p(
            (nodes.GroundingValidator, "validate_tailored_resume"),
            side_effect=lambda resume, tailored: tailored,
        ),
        "cover_letter": p((nodes.CoverLetterGenerator, "generate"), return_value=COVER_LETTER),
        "validate_cover_letter": p(
            (nodes.GroundingValidator, "validate_cover_letter"),
            side_effect=lambda resume, letter: (letter, []),
        ),
    }


def trace_nodes(result: dict) -> list[str]:
    return [event["node"] for event in result["trace"]]


class JobAgentGraphTest(unittest.IsolatedAsyncioTestCase):

    async def test_url_run_goes_through_every_node_in_order(self):
        with ExitStack() as stack:
            mocks = patch_services(
                stack,
                match_score=55,
                tailor_outputs=[
                    # Attempt 1 adds a skill that isn't on the resume → retry.
                    ResumeTailorResponse(improved_summary="v1", improved_skills=["Python", "Rust"]),
                    ResumeTailorResponse(improved_summary="v2", improved_skills=["Python"]),
                ],
            )

            result = await job_agent_graph.ainvoke(
                {"resume_text": "resume text", "job_url": JOB_URL}
            )

        self.assertEqual(
            trace_nodes(result),
            [
                "parse_resume",
                "extract_job_page",
                "parse_job",
                "match_resume",
                "tailor_resume",
                "tailor_resume",
                "generate_cover_letter",
            ],
        )

        # URL flow uses the structured page parser, not the plain-text parser.
        mocks["extract"].assert_awaited_once_with(JOB_URL)
        mocks["page_parse"].assert_called_once_with(JOB_PAGE)
        mocks["llm_parse"].assert_not_called()

        # Tailoring and the cover letter get the structured job text.
        expected_text = nodes.build_job_description_text(JOB)
        self.assertEqual(result["job_description_text"], expected_text)
        self.assertEqual(mocks["tailor"].call_args.args[1], expected_text)
        self.assertEqual(mocks["cover_letter"].call_args.args[1], expected_text)

        # The retry got the validation feedback from attempt 1.
        self.assertIn(
            "Unsupported skills: Rust",
            mocks["tailor"].call_args.kwargs["validation_feedback"],
        )

        self.assertEqual(result["job_description"], JOB)
        self.assertEqual(result["job_page"], JOB_PAGE)
        self.assertEqual(result["match_score"], 55)
        self.assertTrue(result["tailored_resume_validated"])
        self.assertEqual(result["tailored_resume"].improved_summary, "v2")
        self.assertEqual(result["cover_letter"], COVER_LETTER)
        self.assertTrue(result["cover_letter_validated"])

        # Event shape and readable messages.
        for event in result["trace"]:
            self.assertEqual(
                set(event),
                {"node", "status", "message", "duration_ms", "data"},
            )
            self.assertIsInstance(event["duration_ms"], int)
            self.assertTrue(event["message"])

        events = result["trace"]
        self.assertEqual(events[1]["message"], f"Read job page ({len(JOB_PAGE.job_description):,} characters)")
        self.assertEqual(events[2]["message"], "Parsed job: AI Engineer Intern at Acme")
        self.assertEqual(
            events[3]["message"],
            "Used keyword matching (evidence check unavailable), score 55/100",
        )
        self.assertEqual(events[3]["data"]["evidence_source"], "fallback")
        self.assertIsNone(result["evidence_map"])
        mocks["evidence"].assert_called_once_with("resume text", JOB)
        self.assertEqual(events[3]["data"]["match_score"], 55)

        self.assertEqual(events[4]["status"], "retry")
        self.assertEqual(events[4]["data"]["unsupported_skills"], 1)
        self.assertEqual(events[4]["data"]["retry_count"], 1)
        self.assertIn("found 1 skill not in your resume", events[4]["message"])

        self.assertEqual(events[5]["status"], "done")
        self.assertEqual(events[5]["message"], "Resume tailored on attempt 2")
        self.assertEqual(events[6]["message"], "Cover letter ready")

    async def test_tailoring_gives_up_after_max_retries(self):
        bad = ResumeTailorResponse(improved_summary="bad", improved_skills=["Rust"])

        with ExitStack() as stack:
            mocks = patch_services(stack, match_score=40, tailor_outputs=[bad, bad, bad])

            result = await job_agent_graph.ainvoke(
                {"resume_text": "resume text", "job_url": JOB_URL}
            )

        # Same retry limit as before: 1 attempt + 1 retry, then move on.
        self.assertEqual(mocks["tailor"].call_count, 2)
        self.assertFalse(result["tailored_resume_validated"])
        self.assertEqual(result["tailor_retry_count"], 2)

        tailor_events = [e for e in result["trace"] if e["node"] == "tailor_resume"]
        self.assertEqual([e["status"] for e in tailor_events], ["retry", "done"])
        self.assertIn("keeping this version", tailor_events[-1]["message"])
        self.assertEqual(trace_nodes(result)[-1], "generate_cover_letter")

    async def test_manual_job_description_text_path(self):
        text = "We need a Python developer at Acme."

        with ExitStack() as stack:
            mocks = patch_services(stack, match_score=85)

            result = await job_agent_graph.ainvoke(
                {"resume_text": "resume text", "job_description_text": text}
            )

        mocks["extract"].assert_not_awaited()
        mocks["page_parse"].assert_not_called()
        mocks["llm_parse"].assert_called_once_with(text)

        # Manual text is passed through unchanged, and score >= 70 skips tailoring.
        self.assertEqual(result["job_description_text"], text)
        self.assertEqual(mocks["cover_letter"].call_args.args[1], text)
        mocks["tailor"].assert_not_called()
        self.assertNotIn("tailored_resume", result)

        self.assertEqual(
            trace_nodes(result),
            ["parse_resume", "parse_job", "match_resume", "generate_cover_letter"],
        )
        self.assertEqual(result["trace"][1]["data"]["source"], "text")
        self.assertEqual(
            result["trace"][2]["message"],
            "Used keyword matching (evidence check unavailable), score 85/100",
        )

    async def test_no_job_input_raises(self):
        with ExitStack() as stack:
            patch_services(stack, match_score=50)

            with self.assertRaises(ValueError):
                await job_agent_graph.ainvoke({"resume_text": "resume text"})


if __name__ == "__main__":
    unittest.main()
