"""
Experience section detection and parsing across common resume layouts.

Run from backend/:
    python -m unittest app.services.resume.test_experience_parsing -v
"""

import unittest

from app.services.resume.parser import ResumeParser
from app.services.resume.parsers.section_parser import SectionParser


HEADER = "Jane Doe\njane@example.com | github.com/jane\n"

SKILLS = "Technical Skills\nLanguages: Python, SQL\n"


def parse(body: str):
    return ResumeParser.parse(HEADER + body + SKILLS)


class ExperienceHeadingTests(unittest.TestCase):

    def test_internship_heading_company_date_role_location(self):
        resume = parse(
            "Internship\n"
            "Tsole Technologies\n"
            "Apr 2026 – Aug 2026\n"
            "AI Engineer Intern\n"
            "Remote\n"
            "• Built multi-agent workflows with LangGraph and FastAPI,\n"
            "cutting latency by 42%.\n"
            "• Deployed RAG pipelines on ChromaDB.\n"
        )
        self.assertEqual(len(resume.experience), 1)
        exp = resume.experience[0]
        self.assertEqual(exp.company, "Tsole Technologies")
        self.assertEqual(exp.role, "AI Engineer Intern")
        self.assertEqual(exp.location, "Remote")
        self.assertEqual(exp.duration, "Apr 2026 – Aug 2026")
        self.assertEqual(len(exp.responsibilities), 2)
        self.assertTrue(exp.responsibilities[0].endswith("cutting latency by 42%."))

    def test_work_history_heading_with_icon_one_line_entries(self):
        resume = parse(
            "💼 WORK HISTORY:\n"
            "Acme Corp | Backend Developer | Jan 2023 - Present\n"
            "- Wrote Python services.\n"
            "Globex | Data Analyst | 2021 - 2022\n"
            "- Built SQL dashboards.\n"
        )
        self.assertEqual(
            [e.company for e in resume.experience], ["Acme Corp", "Globex"]
        )
        self.assertEqual(
            [e.role for e in resume.experience], ["Backend Developer", "Data Analyst"]
        )

    def test_internship_experience_role_at_company_dates_next_line(self):
        resume = parse(
            "Internship Experience\n"
            "Software Engineering Intern at Initech\n"
            "June 2024 to August 2024\n"
            "• Shipped a React feature.\n"
        )
        self.assertEqual(len(resume.experience), 1)
        self.assertEqual(resume.experience[0].company, "Initech")
        self.assertEqual(resume.experience[0].role, "Software Engineering Intern")

    def test_relevant_experience_company_location_role_date(self):
        resume = parse(
            "Relevant Experience\n"
            "Hooli\n"
            "Bengaluru, India\n"
            "ML Engineer\n"
            "Mar 2022 – Dec 2023\n"
            "• Trained PyTorch models.\n"
            "Pied Piper\n"
            "Remote\n"
            "Research Assistant\n"
            "Jan 2021 – Feb 2022\n"
            "• Wrote papers.\n"
        )
        self.assertEqual(
            [e.company for e in resume.experience], ["Hooli", "Pied Piper"]
        )
        self.assertEqual(resume.experience[0].location, "Bengaluru, India")

    def test_experience_and_internships_heading(self):
        resume = parse(
            "Experience and Internships\n"
            "Umbrella Labs — Backend Intern\n"
            "May 2025 – Jul 2025\n"
            "• Wrote Go services.\n"
        )
        self.assertEqual([e.company for e in resume.experience], ["Umbrella Labs"])


class HeadingNormalizationTests(unittest.TestCase):

    def test_variants_map_to_experience(self):
        for heading in [
            "EXPERIENCE",
            "Experience:",
            "  Work   Experience  ",
            "★ Internships ★",
            "W O R K  H I S T O R Y",
            "Experience & Internships",
        ]:
            with self.subTest(heading=heading):
                self.assertEqual(
                    SectionParser.NORMALIZED_HEADINGS.get(
                        SectionParser.normalize_heading(heading)
                    ),
                    "Experience",
                )

    def test_sentences_are_not_headings(self):
        sections = SectionParser.parse(
            "Summary\n"
            "Experience with Python and Docker.\n"
            "Internship experience at two startups.\n"
        )
        self.assertNotIn("Experience", sections)
        self.assertIn("Experience with Python", sections["Summary"])


if __name__ == "__main__":
    unittest.main()
