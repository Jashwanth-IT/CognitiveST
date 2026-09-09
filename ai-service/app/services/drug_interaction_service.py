"""Rule-based drug interaction detection service."""
from __future__ import annotations
from typing import List
from app.schemas import Medication, DrugInteractionResult

# Known interaction pairs (drug_a, drug_b): (severity, description, recommendation)
_INTERACTIONS: dict[frozenset, tuple[str, str, str]] = {
    frozenset({"warfarin", "aspirin"}): (
        "high",
        "Concurrent use significantly increases bleeding risk.",
        "Monitor INR closely; consider alternative antiplatelet therapy.",
    ),
    frozenset({"ssri", "tramadol"}): (
        "critical",
        "Risk of serotonin syndrome.",
        "Avoid combination; use alternative analgesic.",
    ),
    frozenset({"metformin", "contrast media"}): (
        "medium",
        "Contrast agents can impair renal function, increasing metformin accumulation.",
        "Hold metformin 48 hours before/after contrast administration.",
    ),
    frozenset({"ace inhibitor", "potassium"}): (
        "medium",
        "ACE inhibitors reduce potassium excretion; supplemental potassium may cause hyperkalemia.",
        "Monitor serum potassium levels regularly.",
    ),
}


def analyze_drug_interactions(medications: List[Medication]) -> List[DrugInteractionResult]:
    """Check all medication pairs for known interactions."""
    results: List[DrugInteractionResult] = []
    names = [m.name.lower() for m in medications]

    for i, drug_a in enumerate(names):
        for drug_b in names[i + 1:]:
            key = frozenset({drug_a, drug_b})
            # Partial match: check if any known key is a subset
            for known_key, (severity, desc, rec) in _INTERACTIONS.items():
                if known_key.issubset({drug_a, drug_b}) or known_key == key:
                    results.append(
                        DrugInteractionResult(
                            pair=[drug_a, drug_b],
                            severity=severity,
                            description=desc,
                            recommendation=rec,
                        )
                    )
    return results
