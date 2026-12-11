import re

from loguru import logger

from app.schemas.resume import Experience
from app.services.resume.constants import MONTH_PATTERN, TECH_STACK


_DATE_TOKEN = rf"(?:\b{MONTH_PATTERN}\.?\s+\d{{4}}|\b\d{{1,2}}/\d{{4}}|\b\d{{4}})"


class ExperienceParser:
    """
    Finds entries by their date range, not by line position, so the header
    lines (company, role, location, dates) may come in any order, on one
    line ("Company | Role | Apr 2026 – Present") or on several.
    """

    DATE_RANGE = re.compile(
        rf"{_DATE_TOKEN}\s*(?:[–—-]|to)\s*"
        rf"(?:{_DATE_TOKEN}|present|current|now|ongoing)\b",
        re.IGNORECASE,
    )

    BULLET_PATTERN = re.compile(r"^[•\-–—*]\s*")

    # Splits "Company | Role", "Role – Company", "Role at Company", "Role @ Company"
    SEPARATORS = re.compile(r"\s*\|\s*|\s+[–—-]\s+|\s+@\s+|\s+at\s+|\s{2,}|\t")

    ROLE_PATTERN = re.compile(
        r"\b(?:intern(?:ship)?|engineer|developer|analyst|manager|scientist|"
        r"consultant|designer|lead|architect|assistant|researcher|specialist|"
        r"administrator|trainee|fellow|officer|director|coordinator|"
        r"programmer|technician|sde|swe)s?\b",
        re.IGNORECASE,
    )

    # shortcut: "City, Country" heuristic misses single-word cities ("Berlin"); add a city list if needed
    LOCATION_PATTERN = re.compile(
        r"^(?:remote|hybrid|on-?site|in-office|work from home|wfh)$"
        r"|^[A-Z][\w .'-]{1,30},\s*[A-Z][\w .'-]{1,30}$",
        re.IGNORECASE,
    )
    COMPANY_SUFFIX = re.compile(r"\b(?:inc|llc|ltd|corp|co|gmbh|pvt)\b\.?", re.IGNORECASE)

    MAX_HEADER_LINES = 4

    @classmethod
    def _is_continuation(cls, line: str) -> bool:
        # Wrapped tail of the previous bullet, not a company/role line
        return line[:1].islower() or (line.endswith(".") and len(line) > 40)

    @classmethod
    def _find_headers(cls, lines, is_bullet):

        date_lines = {
            i for i, line in enumerate(lines)
            if not is_bullet[i] and cls.DATE_RANGE.search(line)
        }

        headers = []
        used = set()

        for d in sorted(date_lines):

            if d in used:
                continue

            start = d
            while (
                start > 0
                and d - (start - 1) < cls.MAX_HEADER_LINES
                and not is_bullet[start - 1]
                and start - 1 not in used
                and not cls._is_continuation(lines[start - 1])
            ):
                start -= 1

            end = d
            while (
                end + 1 < len(lines)
                and end + 1 - start < cls.MAX_HEADER_LINES
                and not is_bullet[end + 1]
                and end + 1 not in date_lines
                and len(lines[end + 1]) <= 60
                and not cls._is_continuation(lines[end + 1])
            ):
                end += 1

            used.update(range(start, end + 1))
            headers.append((start, end))

        return headers

    @classmethod
    def _parse_header(cls, header_lines: list[str]) -> Experience:

        exp = Experience()
        pieces = []

        for line in header_lines:

            match = cls.DATE_RANGE.search(line)

            if match and not exp.duration:
                exp.duration = match.group(0).strip()
                line = line[:match.start()] + " | " + line[match.end():]

            for piece in cls.SEPARATORS.split(line):
                piece = piece.strip(" ,|–—-()")
                if piece:
                    pieces.append(piece)

        rest = []

        for piece in pieces:

            if (
                exp.location is None
                and cls.LOCATION_PATTERN.match(piece)
                and not cls.COMPANY_SUFFIX.search(piece)
            ):
                exp.location = piece

            elif exp.role is None and cls.ROLE_PATTERN.search(piece):
                exp.role = piece

            else:
                rest.append(piece)

        if rest:
            exp.company = rest.pop(0)

        if exp.role is None and rest:
            exp.role = rest.pop(0)

        return exp

    @classmethod
    def parse(cls, text: str) -> list[Experience]:

        if not text.strip():
            return []

        lines = [
            line.strip()
            for line in text.splitlines()
            if line.strip()
        ]

        is_bullet = [bool(cls.BULLET_PATTERN.match(line)) for line in lines]

        headers = cls._find_headers(lines, is_bullet)

        logger.debug("Experience header blocks: {}", [lines[s:e + 1] for s, e in headers])

        experiences = []

        for k, (start, end) in enumerate(headers):

            exp = cls._parse_header(lines[start:end + 1])

            body_end = headers[k + 1][0] if k + 1 < len(headers) else len(lines)

            for i in range(end + 1, body_end):

                if is_bullet[i]:
                    exp.responsibilities.append(
                        cls.BULLET_PATTERN.sub("", lines[i]).strip()
                    )

                elif exp.responsibilities:
                    # Wrapped bullet line
                    exp.responsibilities[-1] += " " + lines[i]

                else:
                    exp.responsibilities.append(lines[i])

            found = set()

            for bullet in exp.responsibilities:

                lower = bullet.lower()

                for tech in TECH_STACK:

                    if tech.lower() in lower:
                        found.add(tech)

            exp.tech_stack = sorted(found)

            experiences.append(exp)

        logger.debug("Parsed experiences: {}", [exp.model_dump() for exp in experiences])

        return experiences
