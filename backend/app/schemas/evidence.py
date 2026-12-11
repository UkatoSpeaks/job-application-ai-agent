from typing import Literal

from pydantic import BaseModel, Field


Verdict = Literal["met", "partial", "missing"]


class EvidenceLine(BaseModel):

    # 1-based resume line number (L1, L2, ...)
    line: int

    # Copied from the resume text, never from LLM output.
    text: str


class EvidenceItem(BaseModel):

    requirement: str

    priority: Literal["required", "preferred"]

    verdict: Verdict

    evidence: list[EvidenceLine] = Field(default_factory=list)

    reason: str = ""

    # False when the LLM skipped this requirement or cited no real line.
    verified: bool = True


class EvidenceCounts(BaseModel):

    met: int = 0
    partial: int = 0
    missing: int = 0


class EvidenceMap(BaseModel):

    items: list[EvidenceItem] = Field(default_factory=list)

    score: int = 0

    counts: EvidenceCounts = Field(default_factory=EvidenceCounts)

    source: Literal["llm", "fallback"] = "llm"
