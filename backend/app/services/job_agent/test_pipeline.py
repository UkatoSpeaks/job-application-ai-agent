"""
Mocked tests:
    python -m unittest app.services.job_agent.test_pipeline -v

Live run against a real job page and Groq (uses the resume in uploads/):
    python -m app.services.job_agent.test_pipeline
"""

import asyncio
import os
import unittest
from contextlib import ExitStack
from unittest.mock import AsyncMock, patch

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from app.services.resume.extractor import (
    ResumeExtractor,
)

from app.services.job_agent.pipeline import (
    JobApplicationPipeline,
)


async def main():

    print(
        "\n========================================"
    )
    print(
        "TESTING JOB APPLICATION PIPELINE"
    )
    print(
        "========================================"
    )

    # ==================================================
    # Resume
    # ==================================================

    resume_path = (
        "uploads/Anurag_Chaudhary_Resume (1).pdf"
    )

    print(
        "\n========== LOADING RESUME =========="
    )

    resume_text = (
        ResumeExtractor.extract_text(
            resume_path
        )
    )

    print(
        f"Resume characters: {len(resume_text)}"
    )

    # ==================================================
    # Job URL
    # ==================================================

    job_url = (
    "https://careers.hcltech.com/"
    "job/Senior-Developer/"
    "141469-en_US"
)

    print(
        "\n========== JOB URL =========="
    )

    print(
        job_url
    )

    # ==================================================
    # Run Pipeline
    # ==================================================

    print(
        "\n========== RUNNING PIPELINE =========="
    )

    result = (
        await JobApplicationPipeline.run(
            resume_text=resume_text,
            job_url=job_url,
        )
    )

    # ==================================================
    # Extract Results
    # ==================================================

    job = result["job"]

    agent_result = result["result"]

    # ==================================================
    # Final Job
    # ==================================================

    print(
        "\n========================================"
    )

    print(
        "FINAL JOB"
    )

    print(
        "========================================"
    )

    print(
        f"Title: {job.title}"
    )

    print(
        f"Company: {job.company}"
    )

    print(
        f"Location: {job.location}"
    )

    print(
        f"Summary: {job.summary}"
    )

    # ==================================================
    # Responsibilities
    # ==================================================

    print(
        "\nResponsibilities:"
    )

    for responsibility in (
        job.responsibilities
    ):

        print(
            f"- {responsibility}"
        )

    # ==================================================
    # Required Skills
    # ==================================================

    print(
        "\nRequired Skills:"
    )

    for skill in job.required_skills:

        print(
            f"- {skill}"
        )

    # ==================================================
    # Preferred Skills
    # ==================================================

    print(
        "\nPreferred Skills:"
    )

    for skill in job.preferred_skills:

        print(
            f"- {skill}"
        )

    # ==================================================
    # Agent Result
    # ==================================================

    print(
        "\n========================================"
    )

    print(
        "AGENT RESULT"
    )

    print(
        "========================================"
    )

    # ==================================================
    # Match Score
    # ==================================================

    print(
        "\nMatch Score:"
    )

    print(
        agent_result.get(
            "match_score"
        )
    )

    # ==================================================
    # Similarity
    # ==================================================

    print(
        "\nSimilarity:"
    )

    print(
        agent_result.get(
            "similarity"
        )
    )

    # ==================================================
    # Match
    # ==================================================

    match = agent_result.get(
        "match"
    )

    print(
        "\nMatched Skills:"
    )

    if match:

        for skill in match.matched_skills:

            print(
                f"- {skill}"
            )

    else:

        print(
            "No match result."
        )

    # ==================================================
    # Missing Skills
    # ==================================================

    print(
        "\nMissing Skills:"
    )

    if match:

        for skill in match.missing_skills:

            print(
                f"- {skill}"
            )

    else:

        print(
            "No match result."
        )

    # ==================================================
    # Tailored Resume
    # ==================================================

    print(
        "\n========================================"
    )

    print(
        "TAILORED RESUME"
    )

    print(
        "========================================"
    )

    tailored_resume = (
        agent_result.get(
            "tailored_resume"
        )
    )

    print(
        tailored_resume
    )

    # ==================================================
    # Tailored Resume Validation
    # ==================================================

    print(
        "\nTailored Resume Validated:"
    )

    print(
        agent_result.get(
            "tailored_resume_validated"
        )
    )

    # ==================================================
    # Cover Letter
    # ==================================================

    print(
        "\n========================================"
    )

    print(
        "COVER LETTER"
    )

    print(
        "========================================"
    )

    cover_letter = (
        agent_result.get(
            "cover_letter"
        )
    )

    print(
        cover_letter
    )

    # ==================================================
    # Cover Letter Validation
    # ==================================================

    print(
        "\nCover Letter Validated:"
    )

    print(
        agent_result.get(
            "cover_letter_validated"
        )
    )

    # ==================================================
    # Pipeline Complete
    # ==================================================

    print(
        "\n========================================"
    )

    print(
        "PIPELINE TEST COMPLETE"
    )

    print(
        "========================================"
    )


# ==========================================================
# Mocked tests
# ==========================================================

class JobApplicationPipelineTest(unittest.IsolatedAsyncioTestCase):

    async def test_run_returns_same_shape_with_trace(self):
        # Imported here so the live script above doesn't need test helpers.
        from app.services.job_agent import nodes
        from app.services.job_agent.test_graph import (
            JOB,
            JOB_PAGE,
            JOB_URL,
            patch_services,
        )

        with ExitStack() as stack:
            mocks = patch_services(stack, match_score=60)

            output = await JobApplicationPipeline.run(
                resume_text="resume text",
                job_url=JOB_URL,
            )

        self.assertEqual(set(output), {"job_page", "job", "result"})
        self.assertEqual(output["job_page"], JOB_PAGE)
        self.assertEqual(output["job"], JOB)

        result = output["result"]

        # Fields job_agent.py reads.
        for key in (
            "match",
            "match_score",
            "similarity",
            "resume",
            "tailored_resume",
            "cover_letter",
            "tailored_resume_validated",
            "cover_letter_validated",
        ):
            self.assertIn(key, result)

        self.assertEqual(
            result["job_description_text"],
            nodes.build_job_description_text(JOB),
        )

        # One graph run: the page is fetched and parsed once.
        mocks["extract"].assert_awaited_once_with(JOB_URL)
        mocks["page_parse"].assert_called_once()

        self.assertEqual(
            [event["node"] for event in result["trace"]],
            [
                "parse_resume",
                "extract_job_page",
                "parse_job",
                "match_resume",
                "tailor_resume",
                "generate_cover_letter",
            ],
        )

    async def test_extraction_error_propagates(self):
        # job_agent.py turns ValueError into a 400; it must still surface unchanged.
        from app.services.job_agent import nodes
        from app.services.job_agent.test_graph import patch_services

        with ExitStack() as stack:
            patch_services(stack, match_score=60)
            stack.enter_context(
                patch.object(
                    nodes.JobPageExtractor,
                    "extract",
                    new=AsyncMock(side_effect=ValueError("Job page requires authentication.")),
                )
            )

            with self.assertRaisesRegex(ValueError, "requires authentication"):
                await JobApplicationPipeline.run(
                    resume_text="resume text",
                    job_url="https://jobs.example.com/x",
                )


if __name__ == "__main__":

    asyncio.run(
        main()
    )