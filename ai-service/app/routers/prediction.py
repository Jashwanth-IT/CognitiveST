"""
Prediction Router — Module 3 Cognitive Screening Inference API
==============================================================
Endpoints:
    POST /predict/fuse    — Quality-weighted multimodal fusion inference
    POST /predict/sepsis  — Existing sepsis risk endpoint (unchanged)
"""
from __future__ import annotations

from pathlib import Path
from typing import List

from fastapi import APIRouter, HTTPException, status
from loguru import logger

from app.schemas import (
    # Existing
    SepsisRequest,
    SepsisResponse,
    # Module 3
    FusionRequest,
    FusionResponse,
    ShapExplanation,
    ModalityBreakdown,
    WeightsApplied,
)
from app.services.sepsis_service import predict_sepsis_risk
from app.services.fusion_service import (
    extract_speech_features,
    predict_questionnaire,
    predict_speech,
    fuse_predictions,
    ShapContribution,
)

router = APIRouter()


# ══════════════════════════════════════════════════════════════════════════════
# Existing endpoint — preserved verbatim
# ══════════════════════════════════════════════════════════════════════════════

@router.post(
    "/sepsis",
    response_model=SepsisResponse,
    summary="Predict Sepsis Risk",
    description="Predict sepsis risk using vital signs and lab values (SOFA-inspired scoring).",
)
async def sepsis_prediction(request: SepsisRequest) -> SepsisResponse:
    """Predict sepsis risk using vital signs and lab values (SOFA-inspired scoring)."""
    return predict_sepsis_risk(request)


# ══════════════════════════════════════════════════════════════════════════════
# Module 3: Quality-Weighted Multimodal Cognitive Fusion
# ══════════════════════════════════════════════════════════════════════════════

@router.post(
    "/fuse",
    response_model=FusionResponse,
    status_code=status.HTTP_200_OK,
    summary="Cognitive Risk Fusion Inference",
    description=(
        "Runs quality-weighted late fusion across the questionnaire model (MMSE/MoCA features) "
        "and optional acoustic speech model. Returns the fused risk class, score, confidence, "
        "per-modality breakdown, and SHAP-derived clinical explanations."
    ),
)
async def fuse_cognitive_prediction(payload: FusionRequest) -> FusionResponse:
    """
    Multimodal cognitive risk prediction endpoint.

    Workflow:
        1. Run questionnaire model → QuestionnaireResult (always)
        2. If audio_file_path is provided and speech_quality > 0:
               Load file bytes → extract 17 acoustic features → SpeechResult
        3. Quality-weighted late fusion of risk scores
        4. Build and return FusionResponse with SHAP explanations
    """
    logger.info(
        "POST /predict/fuse  session_id={} audio={}",
        payload.session_id,
        bool(payload.audio_file_path),
    )

    # ── Step 1: Questionnaire Inference ──────────────────────────────────────
    form_dict = payload.questionnaire_data.model_dump()
    try:
        q_result = predict_questionnaire(form_dict)
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Questionnaire model artifact not found: {exc}",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid questionnaire input: {exc}",
        )
    except Exception as exc:
        logger.exception("Questionnaire inference failed for session {}", payload.session_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Questionnaire inference error: {exc}",
        )

    # ── Step 2: Acoustic Inference (optional) ────────────────────────────────
    s_result = None
    effective_speech_quality = float(payload.quality_scores.speech_quality)

    if payload.audio_file_path and effective_speech_quality > 0.0:
        audio_path = Path(payload.audio_file_path)
        if not audio_path.exists():
            logger.warning(
                "Audio file not found at {} — skipping acoustic modality (session {})",
                audio_path,
                payload.session_id,
            )
            effective_speech_quality = 0.0
        else:
            try:
                audio_bytes   = audio_path.read_bytes()
                audio_features = extract_speech_features(audio_bytes)
                s_result       = predict_speech(audio_features)
                logger.info(
                    "Acoustic inference complete: risk_class={} score={:.3f}",
                    s_result.risk_label,
                    s_result.risk_score,
                )
            except ValueError as exc:
                # Audio decode / feature extraction issues are non-fatal
                logger.warning(
                    "Acoustic feature extraction failed (session {}): {} — falling back to questionnaire only",
                    payload.session_id,
                    exc,
                )
                effective_speech_quality = 0.0
            except RuntimeError as exc:
                logger.warning(
                    "Acoustic model unavailable (session {}): {} — falling back to questionnaire only",
                    payload.session_id,
                    exc,
                )
                effective_speech_quality = 0.0
            except Exception as exc:
                logger.exception(
                    "Unexpected error in acoustic pipeline (session {})", payload.session_id
                )
                effective_speech_quality = 0.0

    # ── Step 3: Quality-Weighted Late Fusion ─────────────────────────────────
    try:
        fusion = fuse_predictions(
            q_result=q_result,
            s_result=s_result,
            speech_quality=effective_speech_quality,
            questionnaire_quality=float(payload.quality_scores.questionnaire_quality),
        )
    except Exception as exc:
        logger.exception("Fusion step failed for session {}", payload.session_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Fusion computation error: {exc}",
        )

    # ── Step 4: Build Response ────────────────────────────────────────────────
    shap_explanations: List[ShapExplanation] = [
        ShapExplanation(
            feature=contrib.feature,
            impact=contrib.impact,
            clinical_interpretation=contrib.clinical_interpretation,
        )
        for contrib in fusion.shap_explanations
    ]

    response = FusionResponse(
        session_id=payload.session_id,
        risk_class=fusion.risk_class,
        fused_risk_score=fusion.fused_risk_score,
        confidence=fusion.confidence,
        modality_breakdown=ModalityBreakdown(
            speech_risk=fusion.speech_risk,
            questionnaire_risk=fusion.questionnaire_risk,
        ),
        weights_applied=WeightsApplied(
            speech_weight=fusion.speech_weight,
            questionnaire_weight=fusion.questionnaire_weight,
        ),
        shap_explanations=shap_explanations,
    )

    logger.info(
        "Fusion complete session={} risk_class={} score={:.3f} confidence={:.3f}",
        payload.session_id,
        response.risk_class,
        response.fused_risk_score,
        response.confidence,
    )
    return response
