from loguru import logger

from fastapi import (
    APIRouter,
    UploadFile,
    File,
    Form,
)

from app.schemas.resume import ResumeResponse

from app.services.resume.parser import ResumeParser
from app.services.resume.validator import ResumeValidator
from app.services.resume.scorer import ResumeScorer
from app.services.resume.analyzer import ResumeAnalyzer
from app.schemas.tailor import ResumeTailorResponse
from app.services.resume_tailor.tailor import ResumeTailor

from app.services.job_matching.llm_parser import (
    JobDescriptionLLMParser,
)
from app.services.job_matching.matcher import (
    ResumeJobMatcher,
)
from app.services.job_matching.similarity import (
    SimilarityCalculator,
)
from app.services.cover_letter.generator import (
    CoverLetterGenerator,
)



from app.utils.file_utils import read_pdf_text


router = APIRouter(
    prefix="/resume",
    tags=["Resume"],
)



# ==========================================================
# Resume Upload
# ==========================================================

@router.post(
    "/upload",
    response_model=ResumeResponse,
)
def upload_resume(
    file: UploadFile = File(...),
):


    extracted_text = read_pdf_text(file)

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    validation = ResumeValidator.validate(
        parsed_resume
    )

    score = ResumeScorer.score(
        parsed_resume,
        validation,
    )

    analysis = ResumeAnalyzer.analyze(
        parsed_resume,
        validation,
        score,
    )

    return ResumeResponse(
        filename=file.filename,
        extracted_text=extracted_text,
        parsed_resume=parsed_resume,
        validation=validation,
        score=score,
        analysis=analysis,
    )


# ==========================================================
# Resume ↔ Job Description Matching
# ==========================================================

@router.post("/match")
def match_resume(
    file: UploadFile = File(...),
    job_description: str = Form(...),
):

    logger.info("Match endpoint called")

    # ---------------------------------
    # Resume
    # ---------------------------------

    extracted_text = read_pdf_text(file)

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    # ---------------------------------
    # Job Description
    # ---------------------------------

    try:

        job = JobDescriptionLLMParser.parse(
            job_description
        )

    except Exception:

        logger.exception("Job description parsing failed")
        raise

    # ---------------------------------
    # Match
    # ---------------------------------

    match = ResumeJobMatcher.match(
        parsed_resume,
        job,
    )

    similarity = SimilarityCalculator.percentage(
        parsed_resume,
        job,
    )

    logger.info("Match complete: score {}", match.match_score)

    return {
        "resume": parsed_resume,
        "job_description": job,
        "match": match,
        "similarity": similarity,
    }


@router.post(
    "/tailor",
    response_model=ResumeTailorResponse,
)
def tailor_resume(
    file: UploadFile = File(...),
    job_description: str = Form(...),
):


    extracted_text = read_pdf_text(file)

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    return ResumeTailor.tailor(
        parsed_resume,
        job_description,
    )


# ==========================================================
# AI Cover Letter Generator
# ==========================================================

@router.post("/cover-letter")
def generate_cover_letter(
    file: UploadFile = File(...),
    job_description: str = Form(...),
    tone: str = Form("professional"),
):

    logger.info("Cover letter endpoint called (tone: {})", tone)

    # ---------------------------------
    # Parse Resume
    # ---------------------------------

    extracted_text = read_pdf_text(file)

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    # ---------------------------------
    # Generate Cover Letter
    # ---------------------------------

    cover_letter = CoverLetterGenerator.generate(
        resume=parsed_resume,
        job_description=job_description,
        tone=tone,
    )

    return cover_letter