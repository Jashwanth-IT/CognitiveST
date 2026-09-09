"""SOFA-inspired sepsis risk scoring service."""
from __future__ import annotations
from app.schemas import SepsisRequest, SepsisResponse


def predict_sepsis_risk(request: SepsisRequest) -> SepsisResponse:
    """Calculate a sepsis risk score based on clinical parameters."""
    score = 0.0
    factors: list[str] = []
    vitals = request.vitals

    # Temperature criterion
    if vitals.temperature is not None:
        if vitals.temperature > 38.3 or vitals.temperature < 36.0:
            score += 0.15
            factors.append(f"Abnormal temperature ({vitals.temperature}°C)")

    # Heart rate
    if vitals.heart_rate is not None and vitals.heart_rate > 90:
        score += 0.15
        factors.append(f"Tachycardia (HR {vitals.heart_rate} bpm)")

    # Respiratory rate
    if vitals.respiratory_rate is not None and vitals.respiratory_rate > 20:
        score += 0.15
        factors.append(f"Tachypnea (RR {vitals.respiratory_rate}/min)")

    # SpO2
    if vitals.oxygen_saturation is not None and vitals.oxygen_saturation < 92:
        score += 0.2
        factors.append(f"Hypoxemia (SpO₂ {vitals.oxygen_saturation}%)")

    # Hypotension
    if vitals.blood_pressure_systolic is not None and vitals.blood_pressure_systolic < 90:
        score += 0.2
        factors.append(f"Hypotension (SBP {vitals.blood_pressure_systolic} mmHg)")

    # Lab values
    if request.wbc_count is not None and (request.wbc_count > 12 or request.wbc_count < 4):
        score += 0.1
        factors.append(f"Abnormal WBC ({request.wbc_count} × 10⁹/L)")

    if request.lactate is not None and request.lactate > 2.0:
        score += 0.2
        factors.append(f"Elevated lactate ({request.lactate} mmol/L)")

    score = min(score, 1.0)

    if score >= 0.7:
        risk_level, recommendation = "critical", "Initiate sepsis bundle immediately. Alert senior clinician."
    elif score >= 0.4:
        risk_level, recommendation = "high", "Close monitoring required. Consider blood cultures and IV fluids."
    elif score >= 0.2:
        risk_level, recommendation = "medium", "Increased monitoring frequency. Reassess in 2 hours."
    else:
        risk_level, recommendation = "low", "Routine monitoring. Reassess if condition changes."

    return SepsisResponse(
        patient_id=request.patient_id,
        sepsis_risk_score=round(score, 3),
        risk_level=risk_level,
        confidence=0.78,
        contributing_factors=factors,
        recommendation=recommendation,
    )
