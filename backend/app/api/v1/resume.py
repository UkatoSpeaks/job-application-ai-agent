import traceback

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

    print("\n========================================")
    print("MATCH ENDPOINT CALLED")
    print("========================================")


    # ---------------------------------
    # Resume
    # ---------------------------------

    print("\nExtracting Resume...")

    extracted_text = read_pdf_text(file)

    print("Parsing Resume...")

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    # ---------------------------------
    # Job Description
    # ---------------------------------

    print("\nCalling LLM Parser...")

    try:

        job = JobDescriptionLLMParser.parse(
            job_description
        )

        print("\n========== PARSED JOB ==========")
        print(job)
        print("================================")

    except Exception:

        print("\n========== LLM EXCEPTION ==========")
        traceback.print_exc()
        print("===================================\n")
        raise

    # ---------------------------------
    # Match
    # ---------------------------------

    print("\nCalculating Match...")

    match = ResumeJobMatcher.match(
        parsed_resume,
        job,
    )

    similarity = SimilarityCalculator.percentage(
        parsed_resume,
        job,
    )

    print("\nFinished Matching.")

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

    print("\n========================================")
    print("COVER LETTER ENDPOINT CALLED")
    print("========================================")

    print(f"Tone: {tone}")


    # ---------------------------------
    # Parse Resume
    # ---------------------------------

    print("\nExtracting Resume...")

    extracted_text = read_pdf_text(file)

    print("Parsing Resume...")

    parsed_resume = ResumeParser.parse(
        extracted_text
    )

    # ---------------------------------
    # Generate Cover Letter
    # ---------------------------------

    print("\nGenerating Cover Letter...")

    cover_letter = CoverLetterGenerator.generate(
        resume=parsed_resume,
        job_description=job_description,
        tone=tone,
    )

    print("\n========== SUCCESS ==========")
    print("Cover Letter Generated")
    print("=============================\n")

    return cover_letter