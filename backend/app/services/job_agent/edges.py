from loguru import logger

from app.services.job_agent.state import JobAgentState


# Retries allowed after a failed grounding check, for both the
# tailored resume and the cover letter.
MAX_RETRIES = 2


# ==========================================================
# After Resume Parsing
# ==========================================================

def route_after_resume(
    state: JobAgentState,
) -> str:
    """
    Decide how the job description should
    enter the agent.
    """

    if state.get("job_url"):
        logger.debug("Route: extract_job_page (job URL)")
        return "extract_job_page"

    if state.get("job_description_text"):
        logger.debug("Route: parse_job (manual job description)")
        return "parse_job"

    raise ValueError(
        "No job input provided. "
        "Provide either job_url or "
        "job_description_text."
    )


# ==========================================================
# After Resume-JD Match
# ==========================================================

def route_after_match(state: JobAgentState) -> str:
    """
    Decide what should happen after resume-job matching.

    Match score < 70:
        Tailor the resume first.

    Match score >= 70:
        Skip tailoring and generate the cover letter.
    """

    match_score = state.get("match_score", 0)

    if match_score < 70:
        logger.debug("Route: tailor_resume (score {})", match_score)
        return "tailor_resume"

    logger.debug("Route: generate_cover_letter (score {})", match_score)
    return "generate_cover_letter"


# ==========================================================
# After Resume Tailoring
# ==========================================================

def route_after_tailoring(
    state: JobAgentState,
) -> str:
    """
    Decide whether to retry resume tailoring or continue
    to cover-letter generation.
    """

    validated = state.get(
        "tailored_resume_validated",
        False,
    )

    retry_count = state.get(
        "tailor_retry_count",
        0,
    )

    if validated:
        logger.debug("Route: generate_cover_letter (tailoring validated)")
        return "generate_cover_letter"

    if retry_count < MAX_RETRIES:
        logger.debug("Route: retry_tailor_resume (retry {})", retry_count)
        return "retry_tailor_resume"

    logger.warning("Maximum tailor retries reached. Continuing to cover letter.")
    return "generate_cover_letter"


# ==========================================================
# After Cover Letter Generation
# ==========================================================

def route_after_cover_letter(
    state: JobAgentState,
) -> str:
    """
    Decide whether to retry cover-letter generation or
    finish the graph.
    """

    validated = state.get(
        "cover_letter_validated",
        False,
    )

    retry_count = state.get(
        "cover_letter_retry_count",
        0,
    )

    if validated:
        logger.debug("Route: END (cover letter validated)")
        return "end"

    if retry_count < MAX_RETRIES:
        logger.debug("Route: retry_cover_letter (retry {})", retry_count)
        return "retry_cover_letter"

    logger.warning("Maximum cover-letter retries reached. Finishing.")
    return "end"
