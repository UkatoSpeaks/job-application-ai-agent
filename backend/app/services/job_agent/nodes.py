import asyncio

from loguru import logger

from app.services.job_agent.state import JobAgentState

from app.services.job_agent.edges import MAX_RETRIES

from app.services.job_agent.tracing import trace_node

from app.services.browser.job_page import (
    JobPageExtractor,
)

from app.services.browser.job_page_parser import (
    JobPageParser,
)

from app.services.job_matching.llm_parser import (
    JobDescriptionLLMParser,
)

from app.services.resume.parser import (
    ResumeParser,
)

from app.services.job_matching.matcher import (
    ResumeJobMatcher,
)

from app.services.job_matching.similarity import (
    SimilarityCalculator,
)

from app.services.job_matching.evidence import (
    EvidenceMatcher,
)

from app.services.resume_tailor.tailor import (
    ResumeTailor,
)

from app.services.cover_letter.generator import (
    CoverLetterGenerator,
)

from app.services.job_matching.grounding import (
    GroundingValidator,
)


# ==========================================================
# Parse Resume
# ==========================================================

def parse_resume_node(
    state: JobAgentState,
) -> dict:

    # Rule-based and fast; LangGraph runs sync nodes in a worker thread.
    with trace_node("parse_resume") as event:

        resume = ResumeParser.parse(
            state["resume_text"]
        )

        event["message"] = (
            f"Read your resume ({plural(len(resume.experience), 'job')}, "
            f"{plural(len(resume.projects), 'project')})"
        )
        event["data"] = {
            "experience_count": len(resume.experience),
            "project_count": len(resume.projects),
        }

    return {
        "resume": resume,
        "trace": [event],
    }


# ==========================================================
# Extract Job Page
# ==========================================================

async def extract_job_page_node(
    state: JobAgentState,
) -> dict:

    with trace_node("extract_job_page") as event:

        job_url = state.get("job_url")

        if not job_url:
            raise ValueError(
                "job_url is required for "
                "browser-based job extraction."
            )

        job_page = await JobPageExtractor.extract(
            job_url
        )

        characters = len(job_page.job_description)

        event["message"] = (
            f"Read job page ({characters:,} characters)"
        )
        event["data"] = {
            "url": job_page.url,
            "characters": characters,
        }

    return {
        "job_page": job_page,
        "trace": [event],
    }


# ==========================================================
# Parse Job Description
# ==========================================================

async def parse_job_node(
    state: JobAgentState,
) -> dict:

    with trace_node("parse_job") as event:

        job_page = state.get("job_page")

        if job_page:

            # Job URL flow: structured page parser (also rejects empty / expired postings).
            job_description = await asyncio.to_thread(
                JobPageParser.parse,
                job_page,
            )

            # Tailoring and the cover letter read this text; use the
            # cleaned structured version, not the raw page dump.
            job_description_text = build_job_description_text(
                job_description
            )

        else:

            # Manual text flow.
            job_description_text = state.get(
                "job_description_text"
            )

            if not job_description_text:
                raise ValueError(
                    "No job description available."
                )

            job_description = await asyncio.to_thread(
                JobDescriptionLLMParser.parse,
                job_description_text,
            )

        title = job_description.title or "Untitled role"

        event["message"] = (
            f"Parsed job: {title} at {job_description.company}"
            if job_description.company
            else f"Parsed job: {title}"
        )
        event["data"] = {
            "title": job_description.title,
            "company": job_description.company,
            "location": job_description.location,
            "source": "url" if job_page else "text",
        }

    return {
        "job_description": job_description,
        "job_description_text": job_description_text,
        "trace": [event],
    }


# ==========================================================
# Match Resume With Job
# ==========================================================

async def match_resume_node(
    state: JobAgentState,
) -> dict:

    with trace_node("match_resume") as event:

        match = ResumeJobMatcher.match(
            state["resume"],
            state["job_description"],
        )

        similarity = (
            SimilarityCalculator.percentage(
                state["resume"],
                state["job_description"],
            )
        )

        # The run must never fail because of the evidence map.
        try:
            evidence_map = await asyncio.to_thread(
                EvidenceMatcher.check,
                state["resume_text"],
                state["job_description"],
            )
        except Exception as e:
            logger.warning(
                "Evidence check failed, using keyword matching: {}: {}",
                type(e).__name__,
                e,
            )
            evidence_map = None

        if evidence_map:

            # Only the score changes: matched/missing skills stay short skill names
            # (the tailored resume and cover letter views read them as such).
            match = match.model_copy(update={"match_score": evidence_map.score})

        match_score = match.match_score

        logger.debug("Matched skills: {}", match.matched_skills)
        logger.debug("Missing skills: {}", match.missing_skills)

        if evidence_map:
            counts = evidence_map.counts
            event["message"] = (
                f"Checked {plural(len(evidence_map.items), 'requirement')}: "
                f"{counts.met} met, {counts.partial} partial, {counts.missing} missing "
                f"(score {match_score}/100)"
            )
        else:
            event["message"] = (
                "Used keyword matching (evidence check unavailable), "
                f"score {match_score}/100"
            )

        event["data"] = {
            "match_score": match_score,
            "similarity": similarity,
            "matched_skills_count": len(match.matched_skills),
            "missing_skills_count": len(match.missing_skills),
            "evidence_source": "llm" if evidence_map else "fallback",
            "evidence_counts": (
                evidence_map.counts.model_dump() if evidence_map else None
            ),
        }

    return {
        "match": match,
        "match_score": match_score,
        "similarity": similarity,
        "evidence_map": evidence_map,
        "trace": [event],
    }


# ==========================================================
# Tailor Resume
# ==========================================================

async def tailor_resume_node(
    state: JobAgentState,
) -> dict:

    with trace_node("tailor_resume") as event:

        retry_count = state.get(
            "tailor_retry_count",
            0,
        )

        attempt = retry_count + 1

        # ------------------------------------------
        # Generate (blocking LLM call, off the event loop)
        # ------------------------------------------

        tailored_resume = await asyncio.to_thread(
            ResumeTailor.tailor,
            state["resume"],
            state["job_description_text"],
            validation_feedback="\n".join(
                state.get("tailoring_validation_errors") or []
            ),
        )

        # ------------------------------------------
        # Validate
        # ------------------------------------------

        validated_resume = (
            GroundingValidator.validate_tailored_resume(
                state["resume"],
                tailored_resume,
            )
        )

        validation_errors = []

        # ------------------------------------------
        # Resume skills
        #
        # Use GroundingValidator.get_resume_skills()
        # so skills from:
        #
        # 1. Resume skills
        # 2. Experience tech stack
        # 3. Project tech stack
        #
        # are all recognized.
        # ------------------------------------------

        original_skills = (
            GroundingValidator.get_resume_skills(
                state["resume"]
            )
        )

        invalid_skills = [
            skill
            for skill in validated_resume.improved_skills
            if GroundingValidator.normalize(
                skill
            ) not in original_skills
        ]

        if invalid_skills:

            validation_errors.append(
                "Unsupported skills: "
                + ", ".join(invalid_skills)
            )

        # ------------------------------------------
        # Project validation
        # ------------------------------------------

        project_titles = (
            GroundingValidator.get_project_titles(
                state["resume"]
            )
        )

        invalid_projects = [
            project.title
            for project
            in validated_resume.project_improvements
            if GroundingValidator.normalize(
                project.title
            ) not in project_titles
        ]

        if invalid_projects:

            validation_errors.append(
                "Unsupported projects: "
                + ", ".join(invalid_projects)
            )

        # ------------------------------------------
        # Company validation
        # ------------------------------------------

        company_names = (
            GroundingValidator.get_companies(
                state["resume"]
            )
        )

        invalid_companies = [
            experience.company
            for experience
            in validated_resume.experience_improvements
            if GroundingValidator.normalize(
                experience.company
            ) not in company_names
        ]

        if invalid_companies:

            validation_errors.append(
                "Unsupported companies: "
                + ", ".join(invalid_companies)
            )

        # ------------------------------------------
        # Validation result
        # ------------------------------------------

        validated = not validation_errors

        for error in validation_errors:
            logger.warning("Tailored resume grounding error: {}", error)

        next_retry_count = retry_count

        if not validated:

            next_retry_count += 1

        # ------------------------------------------
        # Trace
        # ------------------------------------------

        if validated:

            event["message"] = (
                "Resume tailored"
                if attempt == 1
                else f"Resume tailored on attempt {attempt}"
            )

        else:

            found = ", ".join(
                plural(count, singular, many)
                for count, singular, many in (
                    (len(invalid_skills), "skill", "skills"),
                    (len(invalid_projects), "project", "projects"),
                    (len(invalid_companies), "company", "companies"),
                )
                if count
            )

            # Same condition as route_after_tailoring.
            if next_retry_count < MAX_RETRIES:
                event["status"] = "retry"
                event["message"] = (
                    f"Tailoring attempt {attempt}: found {found} "
                    "not in your resume, trying again"
                )
            else:
                event["message"] = (
                    f"Tailoring attempt {attempt}: found {found} "
                    "not in your resume, keeping this version"
                )

        event["data"] = {
            "attempt": attempt,
            "validated": validated,
            "retry_count": next_retry_count,
            "validation_error_count": len(validation_errors),
            "unsupported_skills": len(invalid_skills),
            "unsupported_projects": len(invalid_projects),
            "unsupported_companies": len(invalid_companies),
        }

    return {
        "tailored_resume": validated_resume,

        "tailored_resume_validated": (
            validated
        ),

        "tailor_retry_count": (
            next_retry_count
        ),

        "tailoring_validation_errors": (
            validation_errors
        ),

        "trace": [event],
    }


# ==========================================================
# Generate Cover Letter
# ==========================================================

async def generate_cover_letter_node(
    state: JobAgentState,
) -> dict:

    with trace_node("generate_cover_letter") as event:

        retry_count = state.get(
            "cover_letter_retry_count",
            0,
        )

        attempt = retry_count + 1

        # ------------------------------------------
        # Generate (blocking LLM call, off the event loop)
        # ------------------------------------------

        cover_letter = await asyncio.to_thread(
            CoverLetterGenerator.generate,
            state["resume"],
            state["job_description_text"],
            validation_feedback="\n".join(
                state.get("cover_letter_validation_errors") or []
            ),
        )

        # ------------------------------------------
        # Validate
        # ------------------------------------------

        (
            validated_cover_letter,
            validation_errors,
        ) = GroundingValidator.validate_cover_letter(
            state["resume"],
            cover_letter,
        )

        validated = not validation_errors

        for error in validation_errors:
            logger.warning("Cover letter grounding error: {}", error)

        next_retry_count = retry_count

        if not validated:

            next_retry_count += 1

        # ------------------------------------------
        # Trace
        # ------------------------------------------

        if validated:

            event["message"] = "Cover letter ready"

        # Same condition as route_after_cover_letter.
        elif next_retry_count < MAX_RETRIES:

            event["status"] = "retry"
            event["message"] = (
                f"Cover letter attempt {attempt}: "
                f"{plural(len(validation_errors), 'claim')} not backed by "
                "your resume, trying again"
            )

        else:

            event["message"] = (
                f"Cover letter ready ({plural(len(validation_errors), 'claim')} "
                "could not be fully checked)"
            )

        event["data"] = {
            "attempt": attempt,
            "validated": validated,
            "retry_count": next_retry_count,
            "validation_error_count": len(validation_errors),
        }

    return {
        "cover_letter": validated_cover_letter,

        "cover_letter_validated": (
            validated
        ),

        "cover_letter_retry_count": (
            next_retry_count
        ),

        "cover_letter_validation_errors": (
            validation_errors
        ),

        "trace": [event],
    }


# ==========================================================
# Convert Structured Job → Text
# ==========================================================

def build_job_description_text(
    job,
) -> str:
    """Render a parsed JobDescription as the text given to the tailor and cover-letter prompts."""

    sections = []

    if job.title:
        sections.append(f"Job Title: {job.title}")

    if job.company:
        sections.append(f"Company: {job.company}")

    if job.location:
        sections.append(f"Location: {job.location}")

    if job.summary:
        sections.append(f"Summary:\n{job.summary}")

    for heading, items in (
        ("Responsibilities", job.responsibilities),
        ("Required Skills", job.required_skills),
        ("Preferred Skills", job.preferred_skills),
        ("Qualifications", job.qualifications),
    ):
        if items:
            sections.append(
                f"{heading}:\n"
                + "\n".join(f"- {item}" for item in items)
            )

    return "\n\n".join(sections)


def plural(count: int, singular: str, many: str | None = None) -> str:
    """plural(1, "skill") -> "1 skill"; plural(2, "skill") -> "2 skills"."""
    return f"{count} {singular if count == 1 else (many or singular + 's')}"
