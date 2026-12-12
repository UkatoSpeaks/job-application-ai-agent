"""
Evidence map tests with the LLM mocked.

Run from backend/:
    python -m unittest app.services.job_matching.test_evidence -v
"""

import json
import os
import unittest
from unittest.mock import MagicMock, patch

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from app.schemas.job_description import JobDescription
from app.schemas.match import ResumeJobMatch
from app.schemas.resume import ParsedResume

from app.services.job_agent import nodes
from app.services.job_matching import evidence
from app.services.job_matching.evidence import (
    EvidenceMatcher,
    build_requirements,
    number_resume_lines,
    verify,
)


RESUME_TEXT = """Test Candidate

Built a FastAPI service in Python serving 2k requests/min.
   Wrote SQL reports in PostgreSQL.
Led a team of 3 interns.
"""

LINES = number_resume_lines(RESUME_TEXT)

JOB = JobDescription(
    title="Backend Engineer",
    required_skills=["Python", "Rust"],
    qualifications=["Team leadership"],
    preferred_skills=["PostgreSQL"],
)


def fake_llm(content: str):
    """Patch ChatGroq so invoke() returns `content`."""
    llm = MagicMock()
    llm.invoke.return_value = MagicMock(content=content)
    return patch.object(evidence, "ChatGroq", return_value=llm)


class RequirementsTest(unittest.TestCase):

    def test_dedupe_order_and_cap(self):
        job = JobDescription(
            required_skills=["  Python ", "python", "", "Rust\n lang"],
            qualifications=["PYTHON", "BS degree"],
            preferred_skills=["rust lang", "Docker"] + [f"Tool {n}" for n in range(30)],
        )

        requirements = build_requirements(job)

        self.assertEqual(len(requirements), 25)
        self.assertEqual(
            requirements[:4],
            [
                ("Python", "required"),
                ("Rust lang", "required"),
                ("BS degree", "required"),
                ("Docker", "preferred"),
            ],
        )
        self.assertTrue(all(p == "preferred" for _, p in requirements[3:]))

    def test_resume_lines_skip_blanks(self):
        self.assertEqual(LINES[0], "Test Candidate")
        self.assertEqual(LINES[2], "Wrote SQL reports in PostgreSQL.")
        self.assertEqual(len(LINES), 4)


class VerifyTest(unittest.TestCase):

    def test_citations_are_checked(self):
        requirements = [("Python", "required"), ("Rust", "required"), ("Go", "preferred")]

        result = verify(requirements, LINES, [
            # One real line, one that doesn't exist, one duplicate.
            {"requirement_id": 1, "verdict": "met", "line_ids": [2, 99, 2], "reason": "Uses Python."},
            # Only invalid ids → missing, unverified.
            {"requirement_id": 2, "verdict": "met", "line_ids": [0, 42, "x"], "reason": "Knows Rust."},
            # requirement 3 skipped.
        ])

        python, rust, go = result.items

        self.assertEqual(python.verdict, "met")
        self.assertTrue(python.verified)
        self.assertEqual([e.line for e in python.evidence], [2])

        self.assertEqual(rust.verdict, "missing")
        self.assertFalse(rust.verified)
        self.assertEqual(rust.evidence, [])

        self.assertEqual(go.verdict, "missing")
        self.assertFalse(go.verified)

        self.assertEqual(result.counts.model_dump(), {"met": 1, "partial": 0, "missing": 2})

    def test_quotes_come_from_the_resume_not_the_llm(self):
        long_line = "A" * 300

        result = verify(
            [("Python", "required"), ("Leadership", "required")],
            LINES + [long_line],
            [
                {
                    "requirement_id": 1,
                    "verdict": "met",
                    "line_ids": [2],
                    "text": "Invented: 10 years of Python at Google",
                    "evidence": [{"line": 2, "text": "Invented quote"}],
                    "reason": "Python service.",
                },
                {"requirement_id": 2, "verdict": "partial", "line_ids": [5], "reason": "x"},
            ],
        )

        self.assertEqual(
            result.items[0].evidence[0].text,
            "Built a FastAPI service in Python serving 2k requests/min.",
        )
        self.assertEqual(result.items[1].evidence[0].text, "A" * 200 + "…")

    def test_score_weights_required_over_preferred(self):
        result = verify(
            [
                ("Python", "required"),     # met      2 * 1.0
                ("SQL", "required"),        # partial  2 * 0.5
                ("Rust", "required"),       # missing  2 * 0
                ("Docker", "preferred"),    # met      1 * 1.0
                ("K8s", "preferred"),       # partial  1 * 0.5
            ],
            LINES,
            [
                {"requirement_id": 1, "verdict": "met", "line_ids": [2]},
                {"requirement_id": 2, "verdict": "partial", "line_ids": [3]},
                {"requirement_id": 3, "verdict": "missing", "line_ids": [4]},
                {"requirement_id": 4, "verdict": "met", "line_ids": [2]},
                {"requirement_id": 5, "verdict": "partial", "line_ids": [2]},
            ],
        )

        # (2 + 1 + 0 + 1 + 0.5) / 8 = 56.25
        self.assertEqual(result.score, 56)
        # "missing" never carries evidence, even if the LLM cited lines.
        self.assertEqual(result.items[2].evidence, [])


class SystemPromptTest(unittest.TestCase):

    def test_prompt_has_matching_rules(self):
        prompt = evidence.SYSTEM_PROMPT
        for rule in (
            "any one of them",          # alternatives: one is enough
            "Name that one in the reason",
            "substance, not exact wording",
            "LangGraph",
            "must cite at least one line id",   # existing rules kept
            'counts as "partial"',
            "Never invent experience",
        ):
            self.assertIn(rule, prompt)


class EvidenceMatcherTest(unittest.TestCase):

    def test_no_requirements_returns_none_without_calling_llm(self):
        with fake_llm("{}") as chat:
            self.assertIsNone(EvidenceMatcher.check(RESUME_TEXT, JobDescription(title="x")))
        chat.assert_not_called()

    def test_parses_fenced_json(self):
        content = "```json\n" + json.dumps({"results": [
            {"requirement_id": 1, "verdict": "met", "line_ids": [2], "reason": "Python."},
        ]}) + "\n```"

        with patch.object(evidence.settings, "GROQ_API_KEY", "key"), fake_llm(content):
            result = EvidenceMatcher.check(RESUME_TEXT, JOB)

        self.assertEqual(len(result.items), 4)
        self.assertEqual(result.items[0].verdict, "met")
        self.assertEqual(result.counts.missing, 3)


class MatchResumeNodeTest(unittest.IsolatedAsyncioTestCase):

    STATE = {
        "resume_text": RESUME_TEXT,
        "resume": ParsedResume(name="Test Candidate"),
        "job_description": JOB,
    }

    KEYWORD_MATCH = ResumeJobMatch(
        match_score=40,
        matched_skills=["python"],
        missing_skills=["rust", "postgresql"],
        matched_keywords=["fastapi"],
        missing_keywords=["rust"],
        recommendations=["Add Rust."],
    )

    def patches(self, **evidence_kwargs):
        return (
            patch.object(nodes.ResumeJobMatcher, "match", return_value=self.KEYWORD_MATCH),
            patch.object(nodes.SimilarityCalculator, "percentage", return_value=33),
            patch.object(nodes.EvidenceMatcher, "check", **evidence_kwargs),
        )

    async def test_uses_evidence_map(self):
        evidence_map = verify(
            build_requirements(JOB),
            LINES,
            [
                {"requirement_id": 1, "verdict": "met", "line_ids": [2]},
                {"requirement_id": 2, "verdict": "missing", "line_ids": []},
                {"requirement_id": 3, "verdict": "partial", "line_ids": [4]},
                {"requirement_id": 4, "verdict": "met", "line_ids": [3]},
            ],
        )

        a, b, c = self.patches(return_value=evidence_map)
        with a, b, c:
            result = await nodes.match_resume_node(self.STATE)

        match = result["match"]
        self.assertEqual(result["match_score"], evidence_map.score)
        self.assertEqual(match.match_score, evidence_map.score)
        # Everything except the score still comes from the keyword matcher.
        self.assertEqual(
            match.model_dump(exclude={"match_score"}),
            self.KEYWORD_MATCH.model_dump(exclude={"match_score"}),
        )
        self.assertEqual(match.matched_skills, ["python"])
        self.assertEqual(match.missing_skills, ["rust", "postgresql"])
        self.assertEqual(result["similarity"], 33)
        self.assertIs(result["evidence_map"], evidence_map)

        event = result["trace"][0]
        self.assertEqual(
            event["message"],
            f"Checked 4 requirements: 2 met, 1 partial, 1 missing (score {evidence_map.score}/100)",
        )
        self.assertEqual(event["data"]["evidence_source"], "llm")
        # Counts in the trace keep their keyword-matcher meaning.
        self.assertEqual(event["data"]["matched_skills_count"], 1)
        self.assertEqual(event["data"]["missing_skills_count"], 2)
        self.assertEqual(event["data"]["evidence_counts"], {"met": 2, "partial": 1, "missing": 1})

    async def test_llm_failure_falls_back_to_keyword_match(self):
        a, b, c = self.patches(side_effect=RuntimeError("rate limited"))
        with a, b, c:
            result = await nodes.match_resume_node(self.STATE)

        self.assertIs(result["match"], self.KEYWORD_MATCH)
        self.assertEqual(result["match_score"], 40)
        self.assertIsNone(result["evidence_map"])

        event = result["trace"][0]
        self.assertEqual(event["status"], "done")
        self.assertEqual(
            event["message"],
            "Used keyword matching (evidence check unavailable), score 40/100",
        )
        self.assertEqual(event["data"]["evidence_source"], "fallback")


if __name__ == "__main__":
    unittest.main()
