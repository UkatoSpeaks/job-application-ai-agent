import os
import tempfile

from fastapi import UploadFile, HTTPException

from app.services.resume.extractor import ResumeExtractor

ALLOWED_EXTENSIONS={".pdf"}

def validate_pdf(file: UploadFile):
    if not file.filename:
        raise HTTPException(
            status_code=400,
            detail="No filename provided."
        )

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are allowed"
        )


def read_pdf_text(file: UploadFile) -> str:
    """Validate an uploaded PDF and return its text.

    Saved under a random temp name (never the client's filename, which could
    contain "../" or collide with another user's upload) and deleted after.
    """
    validate_pdf(file)

    contents = file.file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded resume is empty.")

    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
        tmp.write(contents)

    try:
        text = ResumeExtractor.extract_text(tmp.name)
    except Exception as e:
        raise HTTPException(status_code=400, detail="Could not read this PDF.") from e
    finally:
        os.unlink(tmp.name)

    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract text from resume.")

    return text
