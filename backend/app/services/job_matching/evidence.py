"""
Evidence map: for each job requirement, the LLM says whether the resume meets it
and cites resume line numbers. Citations are checked here, and the quotes shown
to the user are copied from the resume text, never from the LLM output.
"""

import json

from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq
from loguru import logger

from app.core.config import settings
from app.schemas.evidence import (
    EvidenceCounts,
    EvidenceItem,
    EvidenceLine,
    EvidenceMap,
)
from app.schemas.job_description import JobDescription


MAX_REQUIREMENTS = 25
MAX_QUOTE_CHARS = 200
MAX_REASON_CHARS = 300

PRIORITY_WEIGHT = {"required": 2, "preferred": 1}
VERDICT_VALUE = {"met": 1.0, "partial": 0.5, "missing": 0.0}


SYSTEM_PROMPT = """You check a candidate's resume against a job's requirements.

You get the resume as numbered lines (L1, L2, ...) and the requirements as numbered items (R1, R2, ...).
For every requirement, decide one verdict:
- "met": the resume clearly shows the candidate has this.
- "partial": the resume shows related or adjacent experience, but not this exactly.
- "missing": nothing in the resume supports it.

Rules:
- "met" or "partial" must cite at least one line id in "line_ids".
- Cite only lines that directly support the claim. Do not cite headings or unrelated lines.
- Related or adjacent experience counts as "partial", not "met".
- When a requirement lists alternatives ("or", "such as", "e.g.", a list in parentheses), it is "met" if the resume clearly shows any one of them. Name that one in the reason.
- Judge the substance, not exact wording. For example, "LLM agent" is shown by agent workflows built with LangGraph or LangChain.
- "missing" has an empty "line_ids" list.
- "reason" is one short sentence.
- Never invent experience. Judge only what the numbered lines say.
- Return one result for every requirement, in order.

Return only JSON, no markdown, in this shape:
{{"results": [{{"requirement_id": 1, "verdict": "met", "line_ids": [3, 7], "reason": "..."}}]}}"""


USER_PROMPT = """Resume lines:
{resume_lines}

Requirements:
{requirements}"""


# ==========================================================
# Inputs
# ==========================================================

def build_requirements(job: JobDescription) -> list[tuple[str, str]]:
    """[(requirement, priority)]: required first, deduped (case-insensitive), capped."""

    candidates = (
        [(item, "required") for item in job.required_skills + job.qualifications]
        + [(item, "preferred") for item in job.preferred_skills]
    )

    seen = set()
    requirements = []

    for text, priority in candidates:
        text = " ".join((text or "").split())
        key = text.casefold()

        if not text or key in seen:
            continue

        seen.add(key)
        requirements.append((text, priority))

    return requirements[:MAX_REQUIREMENTS]


def number_resume_lines(resume_text: str) -> list[str]:
    """Non-empty resume lines; line N is lines[N - 1]."""
    return [line.strip() for line in resume_text.splitlines() if line.strip()]


# ==========================================================
# Verification + score
# ==========================================================

def verify(
    requirements: list[tuple[str, str]],
    lines: list[str],
    llm_results: list[dict],
) -> EvidenceMap:
    """Check the LLM's citations against the real resume lines and score the result."""

    by_id = {}

    for result in llm_results:
        if not isinstance(result, dict):
            continue
        try:
            requirement_id = int(result.get("requirement_id"))
        except (TypeError, ValueError):
            continue
        by_id.setdefault(requirement_id, result)

    items = []

    for index, (requirement, priority) in enumerate(requirements, start=1):

        result = by_id.get(index)

        if result is None:
            items.append(EvidenceItem(
                requirement=requirement,
                priority=priority,
                verdict="missing",
                reason="Not assessed by the evidence check.",
                verified=False,
            ))
            continue

        verdict = result.get("verdict")
        if verdict not in VERDICT_VALUE:
            verdict = "missing"

        line_ids = []
        for raw_id in result.get("line_ids") or []:
            try:
                line_id = int(raw_id)
            except (TypeError, ValueError):
                continue
            if 1 <= line_id <= len(lines) and line_id not in line_ids:
                line_ids.append(line_id)

        verified = True

        if verdict == "missing":
            line_ids = []
        elif not line_ids:
            # Claimed met/partial without a real citation.
            verdict = "missing"
            verified = False

        items.append(EvidenceItem(
            requirement=requirement,
            priority=priority,
            verdict=verdict,
            evidence=[
                EvidenceLine(line=line_id, text=quote(lines[line_id - 1]))
                for line_id in line_ids
            ],
            reason=str(result.get("reason") or "").strip()[:MAX_REASON_CHARS],
            verified=verified,
        ))

    return EvidenceMap(
        items=items,
        score=score(items),
        counts=EvidenceCounts(
            met=sum(item.verdict == "met" for item in items),
            partial=sum(item.verdict == "partial" for item in items),
            missing=sum(item.verdict == "missing" for item in items),
        ),
        source="llm",
    )


def score(items: list[EvidenceItem]) -> int:
    total = sum(PRIORITY_WEIGHT[item.priority] for item in items)
    if not total:
        return 0
    earned = sum(
        PRIORITY_WEIGHT[item.priority] * VERDICT_VALUE[item.verdict]
        for item in items
    )
    return round(100 * earned / total)


def quote(line: str) -> str:
    line = line.strip()
    if len(line) <= MAX_QUOTE_CHARS:
        return line
    return line[:MAX_QUOTE_CHARS].rstrip() + "…"


# ==========================================================
# LLM call
# ==========================================================

class EvidenceMatcher:

    prompt = ChatPromptTemplate.from_messages(
        [
            ("system", SYSTEM_PROMPT),
            ("human", USER_PROMPT),
        ]
    )

    @classmethod
    def check(
        cls,
        resume_text: str,
        job: JobDescription,
    ) -> EvidenceMap | None:
        """Blocking. Returns None when the job has no requirements; raises on LLM errors."""

        requirements = build_requirements(job)

        if not requirements:
            return None

        if not settings.GROQ_API_KEY:
            raise ValueError("Missing Groq API Key.")

        lines = number_resume_lines(resume_text)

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
            resume_lines="\n".join(
                f"L{number}: {line}" for number, line in enumerate(lines, start=1)
            ),
            requirements="\n".join(
                f"R{number}: {text}" for number, (text, _) in enumerate(requirements, start=1)
            ),
        )

        logger.info(
            "Calling Groq to check {} requirements against {} resume lines",
            len(requirements),
            len(lines),
        )
        logger.debug("Evidence prompt: {}", messages)

        response = llm.invoke(messages)

        logger.debug("Evidence raw response: {}", response.content)

        content = response.content.strip()
        if content.startswith("```"):
            content = content.removeprefix("```json").strip("`").strip()

        data = json.loads(content)

        results = data.get("results") if isinstance(data, dict) else data
        if not isinstance(results, list):
            raise ValueError("Evidence response has no results list.")

        return verify(requirements, lines, results)
