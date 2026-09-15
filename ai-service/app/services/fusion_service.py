"""
Fusion Service — Module 3 Inference, SHAP Explanation & Quality-Weighted Late Fusion
=======================================================================================
Loads trained artifacts at process startup (lazy singleton) and exposes three
composable functions:

    extract_speech_features(audio_bytes)          -> np.ndarray  (17-dim)
    predict_questionnaire(form_data)              -> QuestionnaireResult
    predict_speech(audio_features)               -> SpeechResult
    fuse_predictions(q_result, s_result, weights) -> FusionResult

Feature contract (MUST match train_baseline.py):
    Questionnaire: [orientation_score, registration_score, attention_score,
                    recall_score, language_score, age]              # 6 features
    Acoustic:      [mfcc_mean_1..13, zero_crossing_rate,
                    spectral_centroid, pause_ratio, jitter]          # 17 features
"""
from __future__ import annotations

import io
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from loguru import logger

# ── Optional imports with graceful degradation ────────────────────────────────
try:
    import joblib
    _HAS_JOBLIB = True
except ImportError:
    _HAS_JOBLIB = False

try:
    import librosa
    _HAS_LIBROSA = True
except ImportError:
    _HAS_LIBROSA = False
    logger.warning("librosa not available — acoustic feature extraction will use fallback.")

try:
    import shap
    _HAS_SHAP = True
except ImportError:
    _HAS_SHAP = False
    logger.warning("shap not installed — SHAP explanations will be unavailable.")


# ── Paths ─────────────────────────────────────────────────────────────────────
_SERVICE_ROOT = Path(__file__).resolve().parents[2]      # ai-service/
_MODELS_DIR   = _SERVICE_ROOT / "saved_models"

_QMODEL_PATH     = _MODELS_DIR / "questionnaire_model.pkl"
_EXPLAINER_PATH  = _MODELS_DIR / "questionnaire_explainer.pkl"
_SMODEL_PATH     = _MODELS_DIR / "speech_model.pkl"

# ── Feature metadata ──────────────────────────────────────────────────────────
QUESTIONNAIRE_FEATURES = [
    "orientation_score",
    "registration_score",
    "attention_score",
    "recall_score",
    "language_score",
    "age",
]

ACOUSTIC_FEATURES = (
    [f"mfcc_mean_{i+1}" for i in range(13)]
    + ["zero_crossing_rate", "spectral_centroid", "pause_ratio", "jitter"]
)

RISK_LABELS = {0: "Normal", 1: "MCI Suspect", 2: "High Risk"}

# ── Fusion thresholds ──────────────────────────────────────────────────────────
_THRESHOLD_NORMAL  = 0.35   # fused_score < 0.35  -> Normal
_THRESHOLD_HIGH    = 0.70   # fused_score >= 0.70 -> High Risk

# ── Clinical feature interpretation templates ─────────────────────────────────
_CLINICAL_TEMPLATES: Dict[str, Dict[str, str]] = {
    "orientation_score": {
        "positive": "Score below normative baseline — reduced temporal/spatial orientation",
        "negative": "Score within normal range — orientation intact",
    },
    "registration_score": {
        "positive": "Reduced immediate recall capacity observed",
        "negative": "Registration within expected clinical bounds",
    },
    "attention_score": {
        "positive": "Attention and calculation deficits detected",
        "negative": "Attention performance at normative level",
    },
    "recall_score": {
        "positive": "Delayed recall impairment — key MCI indicator",
        "negative": "Delayed recall within normative range",
    },
    "language_score": {
        "positive": "Language and visuospatial performance below threshold",
        "negative": "Language function within clinical norms",
    },
    "age": {
        "positive": "Age is an independent risk amplifier for cognitive decline",
        "negative": "Age within lower-risk demographic range",
    },
    "pause_ratio": {
        "positive": "Elevated hesitation markers detected in speech",
        "negative": "Fluent speech rhythm with minimal pausing",
    },
    "jitter": {
        "positive": "Elevated vocal jitter indicates potential dysarthric markers",
        "negative": "Voice quality within normal variability range",
    },
    "zero_crossing_rate": {
        "positive": "Reduced high-frequency energy — potential vocal quality change",
        "negative": "High-frequency speech energy within normal range",
    },
    "spectral_centroid": {
        "positive": "Low spectral centroid — shifted formant structure observed",
        "negative": "Spectral balance within normative range",
    },
}


def _clinical_text(feature: str, impact: float) -> str:
    """Return a clinical interpretation string for a SHAP feature contribution."""
    tmpl = _CLINICAL_TEMPLATES.get(feature)
    if tmpl is None:
        direction = "above" if impact > 0 else "below"
        return f"Feature '{feature}' pushes risk score {direction} the baseline"
    return tmpl["positive"] if impact > 0 else tmpl["negative"]


# ══════════════════════════════════════════════════════════════════════════════
# Model Registry — thread-safe lazy singleton
# ══════════════════════════════════════════════════════════════════════════════

@dataclass
class _ModelRegistry:
    questionnaire_model: Any = field(default=None)
    questionnaire_explainer: Any = field(default=None)
    speech_model: Any = field(default=None)
    _loaded: bool = field(default=False)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def load(self) -> None:
        """Load all three artifacts once.  Thread-safe double-checked locking."""
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            if not _HAS_JOBLIB:
                raise RuntimeError(
                    "joblib is required to load ML models. "
                    "Install it with: pip install joblib"
                )
            logger.info("Loading ML model artifacts from {}", _MODELS_DIR)

            self.questionnaire_model = self._load_one(_QMODEL_PATH, "questionnaire_model")
            self.questionnaire_explainer = self._load_one(_EXPLAINER_PATH, "questionnaire_explainer", required=False)
            self.speech_model = self._load_one(_SMODEL_PATH, "speech_model")

            self._loaded = True
            logger.info("All ML artifacts loaded successfully.")

    @staticmethod
    def _load_one(path: Path, name: str, required: bool = True) -> Any:
        if not path.exists():
            msg = f"Model artifact not found: {path}"
            if required:
                raise FileNotFoundError(msg)
            logger.warning(msg)
            return None
        try:
            obj = joblib.load(path)
            logger.info("  [OK] {} — {}", name, type(obj).__name__)
            return obj
        except Exception as exc:
            if required:
                raise RuntimeError(f"Failed to load {name}: {exc}") from exc
            logger.warning("Failed to load optional artifact {}: {}", name, exc)
            return None


_registry = _ModelRegistry()


def get_registry() -> _ModelRegistry:
    """Return the initialised model registry (loads on first call)."""
    _registry.load()
    return _registry


# ══════════════════════════════════════════════════════════════════════════════
# Result Dataclasses
# ══════════════════════════════════════════════════════════════════════════════

@dataclass
class ShapContribution:
    feature: str
    impact: float          # positive = increases risk, negative = reduces risk
    value: float           # actual feature value from the input
    clinical_interpretation: str


@dataclass
class QuestionnaireResult:
    risk_class: int
    risk_label: str
    probabilities: List[float]        # [P(Normal), P(MCI), P(High Risk)]
    risk_score: float                 # weighted composite P(MCI)*0.5 + P(High Risk)*1.0
    shap_contributions: List[ShapContribution]


@dataclass
class SpeechResult:
    risk_class: int
    risk_label: str
    probabilities: List[float]
    risk_score: float


@dataclass
class FusionResult:
    fused_risk_score: float
    risk_class: str
    confidence: float
    speech_risk: float
    questionnaire_risk: float
    speech_weight: float
    questionnaire_weight: float
    shap_explanations: List[ShapContribution]


# ══════════════════════════════════════════════════════════════════════════════
# 1. Speech Feature Extraction
# ══════════════════════════════════════════════════════════════════════════════

def extract_speech_features(audio_bytes: bytes) -> np.ndarray:
    """
    Extract the 17-feature acoustic vector used during training:
        [mfcc_mean_1..13, zero_crossing_rate, spectral_centroid, pause_ratio, jitter]

    Args:
        audio_bytes: Raw audio file bytes (.wav or .mp3)

    Returns:
        np.ndarray of shape (17,) — ready to feed into speech_model.pkl

    Raises:
        ValueError: If audio cannot be decoded or is too short
    """
    if not _HAS_LIBROSA:
        raise RuntimeError(
            "librosa is required for acoustic feature extraction. "
            "Install with: pip install librosa"
        )

    buffer = io.BytesIO(audio_bytes)
    try:
        y, sr = librosa.load(buffer, sr=None, mono=True)
    except Exception as exc:
        raise ValueError(f"Cannot decode audio: {exc}") from exc

    if len(y) < sr * 0.5:
        raise ValueError("Audio clip is too short (< 0.5 s) for reliable feature extraction.")

    y = y.astype(np.float32)

    # ── MFCCs (13 coefficient means) ─────────────────────────────────────────
    mfccs = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13)          # (13, T)
    mfcc_means = np.mean(mfccs, axis=1)                           # (13,)

    # ── Zero Crossing Rate ────────────────────────────────────────────────────
    zcr = float(np.mean(librosa.feature.zero_crossing_rate(y=y)))

    # ── Spectral Centroid (normalised to [0, 1] via nyquist) ─────────────────
    centroid_hz  = np.mean(librosa.feature.spectral_centroid(y=y, sr=sr))
    nyquist      = sr / 2.0
    spectral_centroid = float(np.clip(centroid_hz / nyquist, 0.0, 1.0))

    # ── Pause Ratio (fraction of silent frames) ───────────────────────────────
    frame_len    = 2048
    hop_len      = 512
    rms_frames   = librosa.feature.rms(y=y, frame_length=frame_len, hop_length=hop_len)[0]
    silence_thr  = max(0.005, 0.05 * float(np.max(rms_frames))) if len(rms_frames) else 0.005
    pause_ratio  = float(np.mean(rms_frames < silence_thr))

    # ── Jitter (mean absolute cycle-to-cycle F0 variation %) ─────────────────
    f0, voiced_flag, _ = librosa.pyin(
        y, fmin=librosa.note_to_hz("C2"), fmax=librosa.note_to_hz("C7"), sr=sr
    )
    voiced_f0 = f0[voiced_flag] if (f0 is not None and voiced_flag is not None) else np.array([])
    if len(voiced_f0) > 1:
        diffs  = np.abs(np.diff(voiced_f0))
        jitter = float(np.mean(diffs / (np.mean(voiced_f0) + 1e-9)) * 100.0)
    else:
        jitter = 0.0

    feature_vec = np.concatenate([mfcc_means, [zcr, spectral_centroid, pause_ratio, jitter]])
    return feature_vec.astype(np.float32)


# ══════════════════════════════════════════════════════════════════════════════
# 2. Questionnaire Prediction + SHAP
# ══════════════════════════════════════════════════════════════════════════════

def predict_questionnaire(form_data: Dict[str, float], top_n: int = 6) -> QuestionnaireResult:
    """
    Run the questionnaire RandomForestClassifier and compute SHAP explanations.

    Args:
        form_data: Dict with keys matching QUESTIONNAIRE_FEATURES
        top_n:     Number of SHAP contributions to return (sorted by |impact|)

    Returns:
        QuestionnaireResult
    """
    reg = get_registry()
    model = reg.questionnaire_model

    # Build feature vector in training order
    try:
        feature_values = [float(form_data[f]) for f in QUESTIONNAIRE_FEATURES]
    except KeyError as exc:
        raise ValueError(f"Missing questionnaire feature: {exc}") from exc

    X = np.array(feature_values, dtype=np.float32).reshape(1, -1)

    # Probabilities
    proba = model.predict_proba(X)[0]                             # (3,)
    risk_class = int(np.argmax(proba))
    risk_label = RISK_LABELS[risk_class]

    # Composite risk score: normalised to [0, 1]
    #   MCI contributes 0.5 weight, High Risk contributes 1.0 weight
    risk_score = float(np.clip(proba[1] * 0.5 + proba[2] * 1.0, 0.0, 1.0))

    # ── SHAP explanations ─────────────────────────────────────────────────────
    shap_contributions: List[ShapContribution] = []

    if reg.questionnaire_explainer is not None and _HAS_SHAP:
        try:
            raw_shap = reg.questionnaire_explainer.shap_values(X)
            # shap_values shape varies by shap version and model type:
            #   list of (n_samples, n_features)      — older shap / multi-class list
            #   ndarray (n_samples, n_features, n_classes) — newer shap multi-output
            #   ndarray (n_samples, n_features)            — binary / single output
            if isinstance(raw_shap, list):
                # List[ndarray(n_samples, n_features)] — one entry per class
                shap_array = np.array(raw_shap[risk_class])[0]   # (n_features,)
            elif isinstance(raw_shap, np.ndarray):
                if raw_shap.ndim == 3:
                    # (n_samples, n_features, n_classes)
                    shap_array = raw_shap[0, :, risk_class]       # (n_features,)
                else:
                    # (n_samples, n_features)
                    shap_array = raw_shap[0]                       # (n_features,)
            else:
                raise TypeError(f"Unexpected shap_values type: {type(raw_shap)}")

            # Sort by absolute impact, take top_n
            sorted_idx = np.argsort(np.abs(shap_array))[::-1][:top_n]
            for idx in sorted_idx:
                impact = float(shap_array[idx])
                feat   = QUESTIONNAIRE_FEATURES[idx]
                shap_contributions.append(ShapContribution(
                    feature=feat,
                    impact=round(impact, 4),
                    value=round(feature_values[idx], 2),
                    clinical_interpretation=_clinical_text(feat, impact),
                ))
        except Exception as exc:
            logger.warning("SHAP computation failed: {}", exc)

    return QuestionnaireResult(
        risk_class=risk_class,
        risk_label=risk_label,
        probabilities=[round(float(p), 4) for p in proba],
        risk_score=round(risk_score, 4),
        shap_contributions=shap_contributions,
    )


# ══════════════════════════════════════════════════════════════════════════════
# 3. Speech Prediction
# ══════════════════════════════════════════════════════════════════════════════

def predict_speech(audio_features: np.ndarray) -> SpeechResult:
    """
    Run the acoustic risk Pipeline (StandardScaler + GBC) on a 17-dim feature vector.

    Args:
        audio_features: np.ndarray of shape (17,)

    Returns:
        SpeechResult
    """
    reg = get_registry()
    model = reg.speech_model

    if audio_features.ndim == 1:
        X = audio_features.reshape(1, -1).astype(np.float32)
    else:
        X = audio_features.astype(np.float32)

    if X.shape[1] != len(ACOUSTIC_FEATURES):
        raise ValueError(
            f"Expected {len(ACOUSTIC_FEATURES)} acoustic features, got {X.shape[1]}"
        )

    proba      = model.predict_proba(X)[0]
    risk_class = int(np.argmax(proba))
    risk_label = RISK_LABELS[risk_class]
    risk_score = float(np.clip(proba[1] * 0.5 + proba[2] * 1.0, 0.0, 1.0))

    return SpeechResult(
        risk_class=risk_class,
        risk_label=risk_label,
        probabilities=[round(float(p), 4) for p in proba],
        risk_score=round(risk_score, 4),
    )


# ══════════════════════════════════════════════════════════════════════════════
# 4. Quality-Weighted Late Fusion
# ══════════════════════════════════════════════════════════════════════════════

def fuse_predictions(
    q_result: QuestionnaireResult,
    s_result: Optional[SpeechResult],
    speech_quality: float,
    questionnaire_quality: float,
) -> FusionResult:
    """
    Combine questionnaire and speech risk scores using quality-weighted late fusion.

        fused_score = (q_speech * speech_score + q_form * form_score)
                      / (q_speech + q_form)

    If no speech result is provided (audio unavailable), falls back to
    questionnaire-only scoring with quality weighting.

    Risk label mapping:
        fused_score < 0.35  -> "Normal"
        0.35 <= score < 0.70 -> "MCI Suspect"
        score >= 0.70        -> "High Risk"

    Args:
        q_result:              QuestionnaireResult from predict_questionnaire()
        s_result:              SpeechResult or None
        speech_quality:        Float [0, 1] — from Stage 1 audio quality gate
        questionnaire_quality: Float [0, 1] — from Stage 1 questionnaire quality gate

    Returns:
        FusionResult
    """
    q_weight = float(np.clip(questionnaire_quality, 0.0, 1.0))
    s_weight = float(np.clip(speech_quality, 0.0, 1.0))

    form_score   = q_result.risk_score
    speech_score = s_result.risk_score if s_result is not None else 0.0

    if s_result is not None and s_weight > 0.0:
        total_weight = s_weight + q_weight
        if total_weight < 1e-9:
            fused_score = form_score
        else:
            fused_score = (s_weight * speech_score + q_weight * form_score) / total_weight
    else:
        # Audio unavailable — use questionnaire only
        fused_score = form_score
        s_weight = 0.0

    fused_score = float(np.clip(fused_score, 0.0, 1.0))

    # Risk label
    if fused_score < _THRESHOLD_NORMAL:
        risk_class = "Normal"
    elif fused_score < _THRESHOLD_HIGH:
        risk_class = "MCI Suspect"
    else:
        risk_class = "High Risk"

    # Confidence: highest class probability from questionnaire (primary explainable model)
    confidence = float(max(q_result.probabilities))
    if s_result is not None:
        # Blend confidences weighted by modality quality
        s_conf     = float(max(s_result.probabilities))
        total_w    = s_weight + q_weight
        confidence = (s_weight * s_conf + q_weight * confidence) / max(total_w, 1e-9)

    return FusionResult(
        fused_risk_score=round(fused_score, 4),
        risk_class=risk_class,
        confidence=round(float(np.clip(confidence, 0.0, 1.0)), 4),
        speech_risk=round(speech_score, 4),
        questionnaire_risk=round(form_score, 4),
        speech_weight=round(s_weight, 4),
        questionnaire_weight=round(q_weight, 4),
        shap_explanations=q_result.shap_contributions,
    )
