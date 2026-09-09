"""Pydantic schemas for request/response validation."""
from __future__ import annotations
from typing import List, Optional, Union
from pydantic import BaseModel, Field


# ── Quality Assessment Schemas ─────────────────────────────────────

class AudioMetrics(BaseModel):
    snr_db: float = Field(..., description="Signal-to-Noise Ratio in dB")
    silence_ratio: float = Field(..., ge=0, le=1, description="Ratio of silent frames to total frames")
    clipping_ratio: float = Field(..., ge=0, le=1, description="Ratio of clipped/saturated audio samples")


class AudioQualityResponse(BaseModel):
    quality_score: float = Field(..., ge=0, le=1, description="Normalized audio quality score")
    passed: bool = Field(..., description="True if audio meets minimum clinical quality standards")
    metrics: AudioMetrics
    message: str = Field(..., description="Actionable status or feedback message")


class QuestionnaireRequest(BaseModel):
    answers: List[Optional[Union[int, float]]] = Field(
        ...,
        description="List of answer scores. Missing/skipped items can be None or null"
    )
    total_questions: int = Field(..., gt=0, description="Total expected number of questions")


class QuestionnaireQualityResponse(BaseModel):
    quality_score: float = Field(..., ge=0, le=1, description="Normalized completeness/quality score")
    passed: bool = Field(..., description="True if questionnaire completeness is sufficient")
    completeness_pct: float = Field(..., ge=0, le=100, description="Percentage of answered questions")
    message: str = Field(..., description="Status summary message")


# ── Existing Domain Schemas ────────────────────────────────────────

class Medication(BaseModel):
    name: str
    dose: Optional[str] = None
    frequency: Optional[str] = None


class DrugInteractionRequest(BaseModel):
    patient_id: str
    medications: List[Medication] = Field(min_length=2)


class DrugInteractionResult(BaseModel):
    pair: List[str]
    severity: str
    description: str
    recommendation: str


class DrugInteractionResponse(BaseModel):
    patient_id: str
    interactions: List[DrugInteractionResult]
    total_interactions: int


class VitalSigns(BaseModel):
    heart_rate: Optional[float] = None
    blood_pressure_systolic: Optional[float] = None
    blood_pressure_diastolic: Optional[float] = None
    temperature: Optional[float] = None
    oxygen_saturation: Optional[float] = None
    respiratory_rate: Optional[float] = None
    glucose_level: Optional[float] = None


class SepsisRequest(BaseModel):
    patient_id: str
    vitals: VitalSigns
    age: Optional[int] = None
    wbc_count: Optional[float] = None
    lactate: Optional[float] = None


class SepsisResponse(BaseModel):
    patient_id: str
    sepsis_risk_score: float = Field(ge=0, le=1)
    risk_level: str
    confidence: float
    contributing_factors: List[str]
    recommendation: str


class DiagnosisRequest(BaseModel):
    patient_id: str
    symptoms: List[str]
    vitals: Optional[VitalSigns] = None
    age: Optional[int] = None
    gender: Optional[str] = None


class DiagnosisSuggestion(BaseModel):
    icd_code: str
    description: str
    probability: float
    reasoning: str


class DiagnosisResponse(BaseModel):
    patient_id: str
    suggestions: List[DiagnosisSuggestion]


class PatientSummary(BaseModel):
    patient_id: str
    summary: str
    key_concerns: List[str]
    recommended_actions: List[str]
