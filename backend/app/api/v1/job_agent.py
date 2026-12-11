import asyncio
import json
from typing import Optional
from urllib.parse import urlparse

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from loguru import logger
from sqlalchemy.orm import Session

from app.db.session import SessionLocal, get_db
from app.models.user import User
from app.models.job_analysis import JobAnalysis
from app.api.v1.auth import get_current_user, get_current_user_optional

from app.services.job_agent.pipeline import (
    JobApplicationPipeline,
)

from app.services.browser.url_safety import UnsafeURLError, check_url
from app.utils.file_utils import read_pdf_text


router = APIRouter(
    prefix="/job-agent",
    tags=["Job Agent"],
)


def serialize_resume(resume):
    """Expose the parsed resume in the shape consumed by the web client."""
    skills = resume.skills
    if isinstance(skills, dict):
        skills = [skill for values in skills.values() for skill in values]

    return {
        "contact_info": {
            "name": resume.name or "",
            "email": resume.email or "",
            "phone": resume.phone or "",
            "linkedin": resume.linkedin or "",
            "github": resume.github or "",
            "portfolio": getattr(resume, "portfolio", None) or "",
        },
        "summary": resume.summary or "",
        "skills": skills or [],
        "work_experience": [
            {
                "job_title": item.role or "",
                "company": item.company or "",
                "location": item.location or "",
                "start_date": item.duration or "",
                "end_date": "",
                "responsibilities": item.responsibilities or [],
            }
            for item in resume.experience
        ],
        "education": [
            {
                "degree": item.degree or "",
                "institution": item.institution or "",
                "location": getattr(item, "location", None) or "",
                "graduation_year": item.duration or "",
            }
            for item in resume.education
        ],
        "projects": [
            {
                "title": item.title or "",
                "description": " ".join(item.description) if isinstance(item.description, list) else (item.description or ""),
                "technologies": item.tech_stack or [],
                "links": getattr(item, "links", []) or [],
            }
            for item in resume.projects
        ],
        "certifications": [
            item.title for item in resume.certifications if item.title
        ],
    }


def serialize_tailored_resume(resume, tailored_resume):
    """Apply grounded tailoring suggestions without changing candidate identity data."""
    client_resume = serialize_resume(resume)
    if tailored_resume:
        if getattr(tailored_resume, "improved_summary", None):
            client_resume["summary"] = tailored_resume.improved_summary
        if getattr(tailored_resume, "improved_skills", None) and len(tailored_resume.improved_skills) > 0:
            client_resume["skills"] = tailored_resume.improved_skills

        # Work experience improvements
        improvements_by_company = {
            (item.company or "").strip().lower(): item.improvements
            for item in (getattr(tailored_resume, "experience_improvements", []) or [])
        }
        for idx, experience in enumerate(client_resume.get("work_experience", [])):
            comp_key = (experience.get("company") or "").strip().lower()
            improvements = improvements_by_company.get(comp_key)
            exp_improvements = getattr(tailored_resume, "experience_improvements", []) or []
            if not improvements and idx < len(exp_improvements):
                improvements = exp_improvements[idx].improvements
            if improvements:
                experience["responsibilities"] = improvements

        # Project improvements
        improvements_by_project = {
            (item.title or "").strip().lower(): item.improvements
            for item in (getattr(tailored_resume, "project_improvements", []) or [])
        }
        for idx, project in enumerate(client_resume.get("projects", [])):
            proj_key = (project.get("title") or "").strip().lower()
            improvements = improvements_by_project.get(proj_key)
            proj_improvements = getattr(tailored_resume, "project_improvements", []) or []
            if not improvements and idx < len(proj_improvements):
                improvements = proj_improvements[idx].improvements
            if improvements and len(improvements) > 0:
                project["description"] = " ".join(improvements)

    return client_resume


async def normalize_job_url(job_url: str) -> str:
    """Strip, unwrap an accidental Markdown link and validate (incl. the SSRF check); raises a 400 HTTPException."""
    job_url = job_url.strip()

    logger.info("Job agent request: {!r}", job_url)

    # Handle accidental Markdown URL
    if (
        job_url.startswith("[")
        and "](" in job_url
    ):

        job_url = (
            job_url
            .split("](", 1)[1]
            .rstrip(")")
        )

    logger.debug("Job URL normalized: {!r}", job_url)

    parsed_url = urlparse(job_url)

    if parsed_url.scheme not in {
        "http",
        "https",
    }:

        raise HTTPException(
            status_code=400,
            detail=(
                "Invalid job URL. "
                "Please provide a complete "
                "http/https URL."
            ),
        )

    if not parsed_url.netloc:

        raise HTTPException(
            status_code=400,
            detail="Invalid job URL.",
        )

    try:
        await check_url(job_url)
    except UnsafeURLError as e:
        logger.warning("Job URL rejected: {!r}: {}", job_url, e)
        raise HTTPException(status_code=400, detail=str(e))

    return job_url


def build_response(result: dict) -> dict:
    """Build the /analyze response body from JobApplicationPipeline's result."""
    job = result["job"]

    agent_result = result["result"]

    match = agent_result.get(
        "match"
    )

    parsed_resume = agent_result.get("resume")
    tailored_resume = agent_result.get("tailored_resume")

    match_response = {

        "score": agent_result.get(
            "match_score"
        ),

        "similarity": agent_result.get(
            "similarity"
        ),

        "matched_skills": (
            match.matched_skills
            if match
            else []
        ),

        "missing_skills": (
            match.missing_skills
            if match
            else []
        ),

        "matched_keywords": (
            match.matched_keywords
            if match
            else []
        ),

        "missing_keywords": (
            match.missing_keywords
            if match
            else []
        ),

        "recommendations": (
            match.recommendations
            if match
            else []
        ),
    }

    response = {

        "success": True,

        "job": {

            "title": job.title,

            "company": job.company,

            "location": job.location,

            "summary": job.summary,

            "responsibilities": (
                job.responsibilities
            ),

            "required_skills": (
                job.required_skills
            ),

            "preferred_skills": (
                job.preferred_skills
            ),

            "qualifications": (
                job.qualifications
            ),
        },

        "match": match_response,

        # Requirement-by-requirement verdicts with resume quotes; None on fallback.
        "evidence_map": agent_result.get("evidence_map"),

        "original_resume": (
            serialize_resume(parsed_resume)
            if parsed_resume
            else None
        ),

        "tailored_resume": (
            serialize_tailored_resume(
                parsed_resume,
                tailored_resume,
            )
            if parsed_resume and tailored_resume
            else None
        ),

        "cover_letter": (
            agent_result.get(
                "cover_letter"
            )
        ),

        "validation": {

            "tailored_resume": (
                agent_result.get(
                    "tailored_resume_validated"
                )
            ),

            "cover_letter": (
                agent_result.get(
                    "cover_letter_validated"
                )
            ),
        },

        # Per-node trace events (done / retry), in run order.
        "trace": agent_result.get("trace", []),
    }

    logger.info(
        "Job agent success: {} at {} (match {}, similarity {})",
        job.title,
        job.company,
        agent_result.get("match_score"),
        agent_result.get("similarity"),
    )

    return response


def save_history(
    db: Session,
    current_user: Optional[User],
    job_url: str,
    result: dict,
    response: dict,
) -> None:
    """Save the analysis for a signed-in user and set response["id"]; no-op for guests."""
    if not current_user:
        return

    job = result["job"]
    agent_result = result["result"]
    match = agent_result.get("match")

    m_score = agent_result.get("match_score") or 0.0
    s_score = agent_result.get("similarity") or 0.0
    matched_cnt = len(match.matched_skills) if match and hasattr(match, "matched_skills") and match.matched_skills else 0
    missing_cnt = len(match.missing_skills) if match and hasattr(match, "missing_skills") and match.missing_skills else 0

    analysis_record = JobAnalysis(
        user_id=current_user.id,
        job_title=job.title or "Target Position",
        company=job.company or "Target Company",
        location=job.location or "",
        job_url=job_url,
        match_score=float(m_score),
        similarity_score=float(s_score),
        matched_skills_count=matched_cnt,
        missing_skills_count=missing_cnt,
        # Response holds Pydantic models (e.g. cover_letter); the JSON column needs plain data.
        result_data=jsonable_encoder(response),
    )
    db.add(analysis_record)
    db.commit()
    db.refresh(analysis_record)
    response["id"] = str(analysis_record.id)


def to_http_error(e: Exception) -> HTTPException:
    """Map a pipeline failure to the HTTP error /analyze returns (ValueError → 400, else 500)."""
    if isinstance(e, HTTPException):
        return e

    if isinstance(e, ValueError):
        logger.warning("Job agent validation error: {}: {}", type(e).__name__, e)
        return HTTPException(
            status_code=400,
            detail=str(e),
        )

    logger.opt(exception=e).error("Job agent error: {}: {}", type(e).__name__, e)
    return HTTPException(
        status_code=500,
        detail=f"{type(e).__name__}: {str(e)}",
    )


@router.post("/analyze")
async def analyze_job(
    resume: UploadFile = File(...),
    job_url: str = Form(...),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    job_url = await normalize_job_url(job_url)

    # Validate + extract resume (temp file, deleted after)
    resume_text = read_pdf_text(resume)

    try:

        logger.info("Resume characters: {}", len(resume_text))

        result = (
            await JobApplicationPipeline.run(
                resume_text=resume_text,
                job_url=job_url,
            )
        )

        response = build_response(result)

        save_history(db, current_user, job_url, result, response)

        return response

    except Exception as e:
        raise to_http_error(e)


# Ping interval, so proxies (e.g. Render) don't close an idle connection.
STREAM_PING_SECONDS = 15


def sse(event: str, data) -> str:
    return f"event: {event}\ndata: {json.dumps(jsonable_encoder(data))}\n\n"


@router.post("/analyze/stream")
async def analyze_job_stream(
    resume: UploadFile = File(...),
    job_url: str = Form(...),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """
    Same as /analyze, but streams progress as Server-Sent Events:
    "trace" per node event, then one "result" (the /analyze body) or "error".
    Validation errors are a plain 400 JSON response, before any stream.
    """
    job_url = await normalize_job_url(job_url)

    resume_text = read_pdf_text(resume)

    logger.info("Resume characters: {}", len(resume_text))

    async def run(queue: asyncio.Queue):
        try:
            async for kind, payload in JobApplicationPipeline.stream(
                resume_text=resume_text,
                job_url=job_url,
            ):
                if kind == "trace":
                    await queue.put(sse("trace", payload))
                    continue

                response = build_response(payload)

                # Own session: a get_db session may already be closed once the stream runs.
                with SessionLocal() as db:
                    save_history(db, current_user, job_url, payload, response)

                await queue.put(sse("result", response))

        except asyncio.CancelledError:
            raise

        except Exception as e:
            error = to_http_error(e)
            await queue.put(sse("error", {"message": error.detail, "status": error.status_code}))

        finally:
            await queue.put(None)

    async def events():
        queue: asyncio.Queue = asyncio.Queue()
        task = asyncio.create_task(run(queue))
        finished = False

        try:
            while True:
                try:
                    message = await asyncio.wait_for(queue.get(), STREAM_PING_SECONDS)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
                    continue

                if message is None:
                    finished = True
                    break

                yield message

        finally:
            if not finished:
                logger.info("Client disconnected; cancelling job agent run for {}", job_url)
                task.cancel()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/history")
def get_analysis_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    analyses = (
        db.query(JobAnalysis)
        .filter(JobAnalysis.user_id == current_user.id)
        .order_by(JobAnalysis.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(a.id),
            "jobTitle": a.job_title,
            "company": a.company,
            "location": a.location or "Location not specified",
            "matchScore": int(round(a.match_score * 100 if a.match_score <= 1 else a.match_score)),
            "dateAnalyzed": a.created_at.strftime("%b %d, %Y") if a.created_at else "",
            "status": "Analyzed",
            "matchedSkillsCount": a.matched_skills_count,
            "missingSkillsCount": a.missing_skills_count,
            "result_data": a.result_data,
        }
        for a in analyses
    ]


@router.get("/latest")
def get_latest_analysis(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    analysis = (
        db.query(JobAnalysis)
        .filter(JobAnalysis.user_id == current_user.id)
        .order_by(JobAnalysis.created_at.desc())
        .first()
    )
    if not analysis:
        return None
    return analysis.result_data


@router.get("/analysis/{analysis_id}")
def get_analysis_by_id(
    analysis_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    analysis = (
        db.query(JobAnalysis)
        .filter(JobAnalysis.id == analysis_id, JobAnalysis.user_id == current_user.id)
        .first()
    )
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return analysis.result_data
