"""Patient clinical summary generation service."""
from __future__ import annotations
from app.schemas import PatientSummary


def generate_patient_summary(patient_id: str, patient_data: dict) -> PatientSummary:
    """Generate a structured clinical summary from patient data."""
    demographics = patient_data.get("demographics", {})
    name = demographics.get("name", "Unknown")
    diagnoses = patient_data.get("diagnoses", [])
    medications = patient_data.get("medications", [])
    allergies = patient_data.get("allergies", [])
    vitals = patient_data.get("vitals", [])

    diag_str = ", ".join([d.get("description", "") for d in diagnoses]) or "No active diagnoses"
    med_count = len([m for m in medications if m.get("active", True)])
    allergy_str = ", ".join([a.get("substance", "") for a in allergies]) or "NKDA"

    summary = (
        f"{name} is a patient with the following active diagnoses: {diag_str}. "
        f"Currently on {med_count} active medication(s). "
        f"Documented allergies: {allergy_str}."
    )

    key_concerns: list[str] = []
    if allergies:
        key_concerns.append(f"Known allergies: {allergy_str}")
    if med_count > 5:
        key_concerns.append("Polypharmacy — review for interactions")
    if vitals:
        last_vital = vitals[-1]
        if last_vital.get("oxygenSaturation", 100) < 92:
            key_concerns.append("Low SpO₂ on last recording")
        if last_vital.get("heartRate", 80) > 100:
            key_concerns.append("Tachycardia on last recording")

    recommended_actions = [
        "Review current medication list for interactions",
        "Confirm allergy documentation is up to date",
    ]
    if not key_concerns:
        recommended_actions.append("Patient appears clinically stable — routine monitoring")

    return PatientSummary(
        patient_id=patient_id,
        summary=summary,
        key_concerns=key_concerns,
        recommended_actions=recommended_actions,
    )
