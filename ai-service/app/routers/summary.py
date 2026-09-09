"""Patient summary generation endpoints."""
import httpx
from fastapi import APIRouter, HTTPException
from app.config import settings
from app.schemas import PatientSummary
from app.services.summary_service import generate_patient_summary

router = APIRouter()


@router.get("/{patient_id}", response_model=PatientSummary)
async def summarize_patient(patient_id: str):
    """Generate a clinical summary for a patient by fetching their data from the backend."""
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(f"{settings.BACKEND_URL}/api/patients/{patient_id}")
        if resp.status_code == 404:
            raise HTTPException(status_code=404, detail="Patient not found")
        resp.raise_for_status()
        patient_data = resp.json().get("patient", {})

    return generate_patient_summary(patient_id, patient_data)
