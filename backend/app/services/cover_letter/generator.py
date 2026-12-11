import json

from loguru import logger
from pydantic import ValidationError

from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq

from app.core.config import settings

from app.schemas.resume import ParsedResume
from app.schemas.cover_letter import CoverLetterResponse

from app.services.cover_letter.prompt import (
    SYSTEM_PROMPT,
    USER_PROMPT,
)


class CoverLetterGenerator:

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", SYSTEM_PROMPT),
            ("human", USER_PROMPT),
        ]
    )

    @classmethod
    def generate(
        cls,
        resume: ParsedResume,
        job_description: str,
        tone: str = "professional",
        validation_feedback: str = "",
    ) -> CoverLetterResponse:

        logger.info("Generating cover letter (tone: {})", tone)

        if validation_feedback:
            logger.debug("Previous validation feedback:\n{}", validation_feedback)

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
            tone=tone,
            validation_feedback=validation_feedback,
        )

        try:

            logger.debug("Cover letter prompt: {}", messages)

            response = llm.invoke(messages)

            logger.debug("Cover letter raw response: {}", response.content)

            content = response.content.strip()

            # ---------------------------------
            # Remove markdown code fences
            # ---------------------------------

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

            # ---------------------------------
            # Parse JSON
            # ---------------------------------

            data = json.loads(content)

            # ---------------------------------
            # Validate Pydantic schema
            # ---------------------------------

            result = CoverLetterResponse.model_validate(
                data
            )

            return result

        except json.JSONDecodeError as e:

            logger.warning("Cover letter returned invalid JSON: {}\n{}", e, content)

            raise

        except ValidationError as e:

            logger.warning(
                "Cover letter output failed validation: {}\nReturned JSON: {}",
                e,
                json.dumps(data, indent=2) if "data" in locals() else None,
            )

            raise

        except Exception as e:

            logger.error("Cover letter LLM error: {}: {}", type(e).__name__, e)

            raise