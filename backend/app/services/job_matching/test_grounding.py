"""Run: python -m app.services.job_matching.test_grounding"""

from app.services.job_matching.grounding import GroundingValidator as G

found = G.extract_technical_keywords(
    "I am writing to express my interest and go beyond the role."
)
assert "express" not in found and "go" not in found, found

found = G.extract_technical_keywords(
    "Built APIs with Express.js, services in Go and UIs in ReactJS."
)
assert {"express", "go", "react"} <= found, found

assert "python" in G.extract_technical_keywords("I use python daily.")

print("grounding keyword checks passed")
