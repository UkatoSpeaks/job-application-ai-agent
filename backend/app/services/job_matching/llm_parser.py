import json

from loguru import logger
from pydantic import ValidationError

from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq

from app.core.config import settings
from app.schemas.job_description import JobDescription

from app.services.job_matching.prompt import (
    SYSTEM_PROMPT,
    USER_PROMPT,
)


class JobDescriptionLLMParser:

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", SYSTEM_PROMPT),
            ("human", USER_PROMPT),
        ]
    )

    @classmethod
    def parse(
        cls,
        job_description: str,
    ) -> JobDescription:

        logger.debug(
            "Job LLM parser: model={}, api_key_set={}",
            settings.MODEL_NAME,
            bool(settings.GROQ_API_KEY),
        )

        if not settings.GROQ_API_KEY:
            raise ValueError(
                "Missing Groq API Key."
            )

        llm = ChatGroq(
            api_key=settings.GROQ_API_KEY,
            model=settings.MODEL_NAME,
            temperature=0,
            reasoning_effort="low",
            max_tokens=8192,
            # Free tier is 8k tokens/min; the SDK waits Groq's retry-after between attempts.
            max_retries=6,
        )

        messages = cls.prompt.format_messages(
            job_description=job_description
        )

        try:

            logger.info("Calling Groq to parse job description")

            response = llm.invoke(messages)

            logger.debug("Groq raw response: {}", response)

            content = response.content.strip()

            if content.startswith("```json"):
                content = (
                    content.replace("```json", "")
                    .replace("```", "")
                    .strip()
                )

            elif content.startswith("```"):
                content = (
                    content.replace("```", "")
                    .strip()
                )

            data = json.loads(content)

            job = JobDescription.model_validate(
                data
            )

            logger.debug("Parsed job description: {}", job)

            return job

        except json.JSONDecodeError as e:

            logger.warning("Job parser returned invalid JSON: {}\n{}", e, content)
            raise

        except ValidationError as e:

            logger.warning("Job parser output failed validation: {}", e)
            raise

        except Exception as e:

            logger.error("Job parser LLM error: {}: {}", type(e).__name__, e)
            raise