"""Drug interaction and diagnosis analysis endpoints."""
from fastapi import APIRouter
from app.schemas import (
    DrugInteractionRequest, DrugInteractionResponse,
    DiagnosisRequest, DiagnosisResponse, DiagnosisSuggestion, DrugInteractionResult,
)
from app.services.drug_interaction_service import analyze_drug_interactions
from app.services.diagnosis_service import suggest_diagnoses

router = APIRouter()


@router.post("/drug-interactions", response_model=DrugInteractionResponse)
async def check_drug_interactions(request: DrugInteractionRequest):
    """Analyze potential drug-drug interactions for a patient's medication list."""
    interactions = analyze_drug_interactions(request.medications)
    return DrugInteractionResponse(
        patient_id=request.patient_id,
        interactions=interactions,
        total_interactions=len(interactions),
    )


@router.post("/diagnose", response_model=DiagnosisResponse)
async def diagnose(request: DiagnosisRequest):
    """Generate differential diagnosis suggestions based on symptoms."""
    suggestions = suggest_diagnoses(request)
    return DiagnosisResponse(patient_id=request.patient_id, suggestions=suggestions)
