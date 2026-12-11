from loguru import logger

from app.schemas.resume import ParsedResume

from app.services.resume.preprocess.text_cleaner import TextCleaner

from app.services.resume.parsers.contact_parser import ContactParser
from app.services.resume.parsers.section_parser import SectionParser
from app.services.resume.parsers.skils_parser import SkillsParser
from app.services.resume.parsers.education_parser import EducationParser
from app.services.resume.parsers.experience_parser import ExperienceParser
from app.services.resume.parsers.project_parser import ProjectParser
from app.services.resume.parsers.certification_parser import CertificationParser


class ResumeParser:

    @staticmethod
    def parse(text: str) -> ParsedResume:

        # ---------------------------------
        # Raw Text
        # ---------------------------------
        logger.debug("Resume raw text (first 300 chars): {!r}", text[:300])

        # ---------------------------------
        # Clean Text
        # ---------------------------------
        text = TextCleaner.clean(text)

        logger.debug("Resume cleaned text (first 300 chars): {!r}", text[:300])

        # ---------------------------------
        # Parse Sections
        # ---------------------------------
        sections = SectionParser.parse(text)

        for key, value in sections.items():
            logger.debug("Resume section [{}]: {!r}", key, value[:500])

        # ---------------------------------
        # Contact
        # ---------------------------------
        contact = ContactParser.parse(text)

        logger.debug("Resume contact: {}", contact)

        # ---------------------------------
        # Summary
        # ---------------------------------
        summary = sections.get("Summary", "")

        logger.debug("Resume summary: {}", summary)

        # ---------------------------------
        # Skills
        # ---------------------------------
        skills = SkillsParser.parse(
            sections.get("Technical Skills", "")
        )

        logger.debug("Resume skills: {}", skills)

        # ---------------------------------
        # Education
        # ---------------------------------
        education = EducationParser.parse(
            sections.get("Education", "")
        )

        logger.debug("Resume education: {}", education)

        # ---------------------------------
        # Experience
        # ---------------------------------
        experience = ExperienceParser.parse(
            sections.get("Experience", "")
        )

        logger.debug("Resume experience: {}", experience)

        # ---------------------------------
        # Projects
        # ---------------------------------
        project_text = sections.get("Projects", "")

        projects = ProjectParser.parse(project_text)

        logger.debug("Resume projects: {}", projects)

        # ---------------------------------
        # Certifications
        # ---------------------------------
        certifications = CertificationParser.parse(
            sections.get("Certifications", "")
        )

        logger.debug("Resume certifications: {}", certifications)

        logger.info(
            "Resume parsed: {} experience entries, {} projects",
            len(experience),
            len(projects),
        )

        return ParsedResume(
            name=contact["name"],
            email=contact["email"],
            phone=contact["phone"],
            github=contact["github"],
            linkedin=contact["linkedin"],
            portfolio=contact["portfolio"],
            summary=summary,
            skills=skills,
            education=education,
            experience=experience,
            projects=projects,
            certifications=certifications,
        )