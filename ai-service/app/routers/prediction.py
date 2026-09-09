"""Predictive analytics endpoints (sepsis risk, deterioration, etc.)."""
from fastapi import APIRouter
from app.schemas import SepsisRequest, SepsisResponse
from app.services.sepsis_service import predict_sepsis_risk

router = APIRouter()


@router.post("/sepsis", response_model=SepsisResponse)
async def sepsis_prediction(request: SepsisRequest):
    """Predict sepsis risk using vital signs and lab values (SOFA-inspired scoring)."""
    return predict_sepsis_risk(request)
