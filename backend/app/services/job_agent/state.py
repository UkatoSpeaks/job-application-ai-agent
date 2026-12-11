import operator
from typing import Annotated, TypedDict

from app.schemas.resume import ParsedResume
from app.schemas.job_description import JobDescription
from app.schemas.job_page import JobPage
from app.schemas.match import ResumeJobMatch
from app.schemas.evidence import EvidenceMap
from app.schemas.tailor import ResumeTailorResponse
from app.schemas.cover_letter import CoverLetterResponse


class JobAgentState(TypedDict, total=False):

    # ---------------------------------
    # Input
    # ---------------------------------

    resume_text: str

    # Manual job description
    job_description_text: str

    # Job URL for Playwright
    job_url: str

    # ---------------------------------
    # Browser
    # ---------------------------------

    job_page: JobPage

    # ---------------------------------
    # Parsed Data
    # ---------------------------------

    resume: ParsedResume

    job_description: JobDescription

    # ---------------------------------
    # Matching
    # ---------------------------------

    match: ResumeJobMatch

    match_score: int

    similarity: int

    # None when the evidence check failed or the job listed no requirements
    evidence_map: EvidenceMap | None

    # ---------------------------------
    # AI Outputs
    # ---------------------------------

    tailored_resume: ResumeTailorResponse

    cover_letter: CoverLetterResponse

    # ---------------------------------
    # Validation
    # ---------------------------------

    tailored_resume_validated: bool

    cover_letter_validated: bool

    # ---------------------------------
    # Retry Control
    # ---------------------------------

    tailor_retry_count: int

    cover_letter_retry_count: int

    # ---------------------------------
    # Validation Errors
    # ---------------------------------

    tailoring_validation_errors: list[str]

    cover_letter_validation_errors: list[str]

    # ---------------------------------
    # Trace
    #
    # One event per node run, appended in order:
    # {"node", "status", "message", "duration_ms", "data"}
    # ---------------------------------

    trace: Annotated[list[dict], operator.add]
