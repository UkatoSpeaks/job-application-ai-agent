"""
Build the demo resume (a fictional candidate) used by the "Use sample resume" button.

Run from backend/:
    python -m scripts.make_sample_resume

Writes ../frontend/public/samples/alex-morgan-resume.pdf with the same PDF
generator the app uses for exports, then checks our own parser reads it.
"""

from pathlib import Path

from app.services.pdf.jake_resume import JakeResumePDFGenerator
from app.services.resume.extractor import ResumeExtractor
from app.services.resume.parser import ResumeParser


OUTPUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples" / "alex-morgan-resume.pdf"

# Fictional person and companies; example.com contact details.
SAMPLE_RESUME = {
    "contact_info": {
        "name": "Alex Morgan",
        "email": "alex.morgan@example.com",
        "phone": "+1 555-010-0199",
        "location": "Remote",
        "github": "github.com/alexmorgan-example",
    },
    "summary": (
        "Software engineer with 3 years of experience building Python backends "
        "and LLM features, from retrieval pipelines to evaluation tooling."
    ),
    "skills": [
        "Python", "TypeScript", "SQL",
        "FastAPI", "LangChain", "LangGraph", "React", "Next.js",
        "PostgreSQL", "Redis", "Docker", "AWS", "Git",
    ],
    "work_experience": [
        {
            "job_title": "Software Engineer",
            "company": "Tidewell Labs",
            "location": "Remote",
            "start_date": "Jan 2024",
            "end_date": "Present",
            "responsibilities": [
                "Built a retrieval-augmented support assistant in Python and FastAPI serving 4,000 daily queries.",
                "Added an evaluation suite for prompt changes, cutting answer regressions by 35%.",
                "Moved batch jobs to Docker on AWS ECS, reducing infrastructure cost by 20%.",
            ],
        },
        {
            "job_title": "Backend Engineer Intern",
            "company": "Orbitfold Software",
            "location": "Austin, TX",
            "start_date": "Jun 2022",
            "end_date": "Dec 2023",
            "responsibilities": [
                "Designed PostgreSQL schemas and REST endpoints for an internal analytics tool.",
                "Added Redis caching to the reporting API, bringing p95 latency from 900 ms to 180 ms.",
            ],
        },
    ],
    # "Title – subtitle" plus a "tech, tech | link" bullet: the layout ProjectParser reads.
    "projects": [
        {
            "title": "DocQuery – PDF question answering",
            "description": [
                "Python, LangChain, PostgreSQL | github.com/alexmorgan-example/docquery",
                "Question answering over PDF manuals with hybrid keyword and vector search.",
                "Cited source passages in every answer to reduce hallucinations.",
            ],
        },
        {
            "title": "ShipLog – LLM changelog generator",
            "description": [
                "TypeScript, Next.js, React | github.com/alexmorgan-example/shiplog",
                "Summarises merged pull requests into release notes with an LLM.",
            ],
        },
    ],
    "education": [
        {
            "institution": "Westbrook State University",
            "degree": "B.S. Computer Science",
            "graduation_year": "2023",
        },
    ],
}


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(JakeResumePDFGenerator.generate(SAMPLE_RESUME))

    parsed = ResumeParser.parse(ResumeExtractor.extract_text(str(OUTPUT)))
    assert parsed.name == "Alex Morgan", parsed.name
    assert len(parsed.experience) == 2, parsed.experience
    assert [p.title for p in parsed.projects] == ["DocQuery", "ShipLog"], parsed.projects
    assert "LangChain" in parsed.projects[0].tech_stack, parsed.projects[0]
    assert parsed.skills, parsed.skills

    print(f"Wrote {OUTPUT}")
    print(f"Parsed: {len(parsed.experience)} jobs, {len(parsed.projects)} projects, skills {parsed.skills}")


if __name__ == "__main__":
    main()
