from loguru import logger

from app.schemas.job_description import JobDescription
from app.schemas.job_page import JobPage

from app.services.job_matching.llm_parser import (
    JobDescriptionLLMParser,
)


class JobPageParser:

    @classmethod
    def parse(
        cls,
        job_page: JobPage,
    ) -> JobDescription:

        if not job_page.job_description.strip():

            raise ValueError(
                "Job page contains no description text."
            )

        logger.info(
            "Parsing job page ({} characters)",
            len(job_page.job_description),
        )

        job = JobDescriptionLLMParser.parse(
            job_page.job_description
        )

        if not (
            job.title
            or job.summary
            or job.responsibilities
            or job.required_skills
        ):
            raise ValueError(
                "No job description found on this page. "
                "The posting may be expired, require login, "
                "or load its content in a way we can't read. "
                "Try a direct link to a live job posting."
            )

        logger.info(
            "Structured job: {} | {} | {}",
            job.title,
            job.company,
            job.location,
        )

        return job