"""Rule-based differential diagnosis suggestion service."""
from __future__ import annotations
from typing import List
from app.schemas import DiagnosisRequest, DiagnosisSuggestion

# Symptom → (ICD-10, description, base_prob, reasoning)
_SYMPTOM_MAP: dict[str, list[tuple[str, str, float, str]]] = {
    "chest pain": [
        ("I21.9", "Acute Myocardial Infarction", 0.45, "Chest pain is the hallmark of AMI; ECG and troponins required."),
        ("I20.9", "Unstable Angina", 0.35, "Ischemic chest pain without complete occlusion."),
        ("J18.9", "Pneumonia", 0.10, "Pleuritic chest pain can accompany pneumonia."),
    ],
    "shortness of breath": [
        ("J18.9", "Pneumonia", 0.40, "SOB with fever suggests pulmonary infection."),
        ("I50.9", "Heart Failure", 0.35, "Bilateral crackles and SOB indicate cardiac failure."),
        ("J45.909", "Asthma", 0.25, "Expiratory wheeze with SOB consistent with asthma."),
    ],
    "fever": [
        ("A41.9", "Sepsis", 0.30, "Fever with systemic signs warrants sepsis workup."),
        ("J18.9", "Pneumonia", 0.35, "Fever with productive cough suggests pneumonia."),
        ("N39.0", "Urinary Tract Infection", 0.25, "Fever with dysuria suggests UTI."),
    ],
    "headache": [
        ("G43.909", "Migraine", 0.50, "Unilateral throbbing pain with photophobia suggests migraine."),
        ("G44.309", "Tension Headache", 0.30, "Bilateral pressure-type headache."),
        ("G00.9", "Bacterial Meningitis", 0.15, "Severe headache with neck stiffness is a red flag."),
    ],
}


def suggest_diagnoses(request: DiagnosisRequest) -> List[DiagnosisSuggestion]:
    """Generate differential diagnosis suggestions based on reported symptoms."""
    scores: dict[str, dict] = {}

    for symptom in request.symptoms:
        symptom_lower = symptom.lower()
        for key, candidates in _SYMPTOM_MAP.items():
            if key in symptom_lower:
                for icd, desc, prob, reasoning in candidates:
                    if icd not in scores:
                        scores[icd] = {"description": desc, "prob": 0.0, "reasoning": reasoning}
                    scores[icd]["prob"] = min(scores[icd]["prob"] + prob, 1.0)

    suggestions = sorted(
        [
            DiagnosisSuggestion(
                icd_code=icd,
                description=v["description"],
                probability=round(v["prob"], 2),
                reasoning=v["reasoning"],
            )
            for icd, v in scores.items()
        ],
        key=lambda x: x.probability,
        reverse=True,
    )
    return suggestions[:5]
