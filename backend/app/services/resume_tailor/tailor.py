import json

from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq
from loguru import logger
from pydantic import ValidationError

from app.core.config import settings
from app.schemas.resume import ParsedResume
from app.schemas.tailor import ResumeTailorResponse

from app.services.resume_tailor.prompt import (
    SYSTEM_PROMPT,
    USER_PROMPT,
)


class ResumeTailor:

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", SYSTEM_PROMPT),
            ("human", USER_PROMPT),
        ]
    )

    @classmethod
    def tailor(
        cls,
        resume: ParsedResume,
        job_description: str,
        validation_feedback: str = "",
    ) -> ResumeTailorResponse:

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
            resume=resume.model_dump_json(indent=2),
            job_description=job_description,
            validation_feedback=validation_feedback or "None",
        )

        logger.info("Calling Groq to tailor resume")
        logger.debug("Tailor prompt: {}", messages)

        response = llm.invoke(messages)

        logger.debug("Tailor raw response: {}", response.content)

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
                .replace("```", "")
                .strip()
            )

        try:

            data = json.loads(content)

            return ResumeTailorResponse.model_validate(
                data
            )

        except json.JSONDecodeError as e:

            logger.warning("Tailor returned invalid JSON: {}\n{}", e, content)
            raise

        except ValidationError as e:

            logger.warning(
                "Tailor output failed validation: {}\nReturned JSON: {}",
                e,
                json.dumps(data, indent=2),
            )
            raise

        except Exception as e:

            logger.error("Tailor error: {}: {}", type(e).__name__, e)
            raise