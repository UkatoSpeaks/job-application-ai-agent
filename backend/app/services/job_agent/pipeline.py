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

    @classmethod
    async def stream(
        cls,
        resume_text: str,
        job_url: str,
    ):
        """
        Run the graph like run(), yielding ("trace", event) for each live
        trace event, then ("result", same dict run() returns).
        """

        logger.info("Starting streamed job application pipeline for {}", job_url)

        final_state = None

        async for mode, chunk in job_agent_graph.astream(
            {
                "resume_text": resume_text,
                "job_url": job_url,
            },
            stream_mode=["custom", "values"],
        ):
            if mode == "custom":
                yield "trace", chunk
            else:
                final_state = chunk

        logger.info(
            "Streamed job application pipeline complete ({} trace events)",
            len(final_state.get("trace", [])),
        )

        yield "result", {
            "job_page": final_state["job_page"],

            "job": final_state["job_description"],

            "result": final_state,
        }
