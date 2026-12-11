from loguru import logger

from app.services.job_agent.graph import (
    job_agent_graph,
)


class JobApplicationPipeline:

    @classmethod
    async def run(
        cls,
        resume_text: str,
        job_url: str,
    ) -> dict:
        """
        Run the job agent graph for a job URL.

        Returns {"job_page", "job", "result"}; result is the final graph
        state, including result["trace"].
        """

        logger.info("Starting job application pipeline for {}", job_url)

        result = await job_agent_graph.ainvoke(
            {
                "resume_text": resume_text,
                "job_url": job_url,
            }
        )

        logger.info(
            "Job application pipeline complete ({} trace events)",
            len(result.get("trace", [])),
        )

        return {
            "job_page": result["job_page"],

            "job": result["job_description"],

            "result": result,
        }
