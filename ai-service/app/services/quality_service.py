"""Quality Assessment Service — Audio Signal Analysis & Questionnaire Validation.

Provides algorithms for:
1. Audio signal quality evaluation (SNR, silence ratio, clipping detection).
2. Questionnaire completeness and validity assessment.
"""
import io
from typing import Dict, Any, List, Optional, Union
import numpy as np
from loguru import logger

try:
    import librosa
    import soundfile as sf
    HAS_AUDIO_LIBS = True
except ImportError:
    HAS_AUDIO_LIBS = False
    logger.warning("librosa/soundfile not installed. Falling back to scipy.io.wavfile.")

from scipy.io import wavfile


def analyze_audio_quality(file_bytes: bytes, filename: str = "audio.wav") -> Dict[str, Any]:
    """Analyzes audio signal for SNR (dB), silence ratio, and clipping/saturation ratio.

    Args:
        file_bytes: Raw byte contents of the uploaded audio file (.wav or .mp3)
        filename: Original file name for logging / format hint

    Returns:
        Dict containing quality_score, passed flag, metrics, and actionable message.
    """
    y, sr = _load_audio_data(file_bytes, filename)
    if y is None or len(y) == 0:
        return {
            "quality_score": 0.1,
            "passed": False,
            "metrics": {
                "snr_db": 0.0,
                "silence_ratio": 1.0,
                "clipping_ratio": 0.0
            },
            "message": "Failed to decode audio file. Please provide a valid .wav or .mp3 file."
        }

    # Ensure mono float array normalized to [-1.0, 1.0]
    if y.ndim > 1:
        y = np.mean(y, axis=1)

    max_val = np.max(np.abs(y))
    if max_val > 0:
        y = y / max_val  # Normalize peak to 1.0

    num_samples = len(y)

    # 1. Clipping / Saturation Ratio (samples >= 0.985 of peak amplitude)
    clipped_samples = np.sum(np.abs(y) >= 0.985)
    clipping_ratio = round(float(clipped_samples / num_samples), 4)

    # 2. Frame-level RMS & Silence Ratio
    frame_length = min(2048, max(256, num_samples // 20))
    hop_length = max(128, frame_length // 2)
    
    # Calculate frame RMS energies
    frames = np.array([
        y[i: i + frame_length]
        for i in range(0, num_samples - frame_length + 1, hop_length)
    ])
    if len(frames) == 0:
        frames = np.array([y])

    frame_rms = np.sqrt(np.mean(frames ** 2, axis=1))
    max_rms = np.max(frame_rms) if len(frame_rms) > 0 else 1e-6
    
    # Silence threshold defined as frames below 5% of max RMS or absolute 0.005
    silence_thresh = max(0.005, 0.05 * max_rms)
    silent_frames = np.sum(frame_rms < silence_thresh)
    silence_ratio = round(float(silent_frames / len(frame_rms)), 4)

    # 3. Signal-to-Noise Ratio (SNR) in dB
    frame_powers = frame_rms ** 2
    p_signal = float(np.percentile(frame_powers, 90))
    p_noise_est = float(np.percentile(frame_powers, 10))

    # Noise floor must be non-zero (minimum 1e-6 relative to peak)
    p_noise = max(1e-6, p_noise_est)
    p_signal = max(p_noise * 1.001, p_signal)
    
    snr_db = round(float(10.0 * np.log10(p_signal / p_noise)), 2)

    # Quality Gate Decision Rules:
    # Rule: If SNR > 15 dB AND Silence Ratio < 0.60 -> passed = True
    passed = (snr_db > 15.0) and (silence_ratio < 0.60)

    if passed:
        quality_score = min(1.0, max(0.1, round(snr_db / 30.0, 2)))
        message = "Audio quality optimal for feature extraction."
    else:
        quality_score = max(0.1, round(snr_db / 30.0, 2))
        if snr_db <= 15.0:
            message = f"Background noise too high (SNR {snr_db:.1f}dB). Please re-record."
        elif silence_ratio >= 0.60:
            message = f"Excessive silence detected ({silence_ratio * 100:.1f}% silent). Please speak clearly."
        elif clipping_ratio >= 0.05:
            message = f"Audio clipping detected ({clipping_ratio * 100:.1f}%). Please reduce recording volume."
        else:
            message = "Audio quality insufficient for clinical analysis. Please re-record."

    return {
        "quality_score": quality_score,
        "passed": passed,
        "metrics": {
            "snr_db": snr_db,
            "silence_ratio": silence_ratio,
            "clipping_ratio": clipping_ratio,
        },
        "message": message,
    }


def analyze_questionnaire_quality(answers: List[Optional[Union[int, float]]], total_questions: int) -> Dict[str, Any]:
    """Analyzes questionnaire completeness and item responses.

    Args:
        answers: List of question scores/answers (None for missing)
        total_questions: Total expected questions

    Returns:
        Dict containing quality_score, passed flag, completeness_pct, and message.
    """
    if not answers or total_questions <= 0:
        return {
            "quality_score": 0.0,
            "passed": False,
            "completeness_pct": 0.0,
            "message": "Invalid or empty questionnaire responses provided."
        }

    valid_answers = [a for a in answers if a is not None]
    valid_count = len(valid_answers)

    completeness_pct = round((valid_count / total_questions) * 100.0, 1)
    passed = (valid_count == total_questions)

    quality_score = round(valid_count / total_questions, 2)

    if passed:
        message = "Questionnaire complete."
    else:
        missing = total_questions - valid_count
        message = f"Incomplete questionnaire ({missing} missing question(s))."

    return {
        "quality_score": quality_score,
        "passed": passed,
        "completeness_pct": completeness_pct,
        "message": message,
    }


def _load_audio_data(file_bytes: bytes, filename: str):
    """Internal helper to load raw bytes into numpy audio signal array."""
    buffer = io.BytesIO(file_bytes)

    if HAS_AUDIO_LIBS:
        try:
            buffer.seek(0)
            data, sr = sf.read(buffer)
            return data.astype(np.float32), sr
        except Exception:
            pass

        try:
            buffer.seek(0)
            data, sr = librosa.load(buffer, sr=None)
            return data.astype(np.float32), sr
        except Exception:
            pass

    # Fallback to scipy.io.wavfile
    try:
        buffer.seek(0)
        sr, data = wavfile.read(buffer)
        return data.astype(np.float32), sr
    except Exception as e:
        logger.error(f"Failed to parse audio file {filename}: {e}")
        return None, None
