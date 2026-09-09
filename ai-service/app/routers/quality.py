"""Quality Assessment API Router — Audio Signal and Questionnaire Quality Gates."""

from fastapi import APIRouter, File, UploadFile, HTTPException, status
from app.schemas import (
    AudioQualityResponse,
    QuestionnaireRequest,
    QuestionnaireQualityResponse,
)
from app.services.quality_service import (
    analyze_audio_quality,
    analyze_questionnaire_quality,
)

router = APIRouter()


@router.post(
    "/assess-audio",
    response_model=AudioQualityResponse,
    status_code=status.HTTP_200_OK,
    summary="Assess Audio Signal Quality",
    description="Analyzes uploaded .wav or .mp3 audio for SNR, silence ratio, and sample clipping.",
)
async def assess_audio_quality(file: UploadFile = File(...)):
    if not file.filename.lower().endswith((".wav", ".mp3")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Please upload a .wav or .mp3 audio file.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Empty file uploaded.",
        )

    result = analyze_audio_quality(file_bytes, filename=file.filename)
    return AudioQualityResponse(**result)


@router.post(
    "/assess-questionnaire",
    response_model=QuestionnaireQualityResponse,
    status_code=status.HTTP_200_OK,
    summary="Assess Questionnaire Completeness Quality",
    description="Evaluates questionnaire answer completeness and checks for non-responses.",
)
async def assess_questionnaire_quality(payload: QuestionnaireRequest):
    result = analyze_questionnaire_quality(
        answers=payload.answers, total_questions=payload.total_questions
    )
    return QuestionnaireQualityResponse(**result)
