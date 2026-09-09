"""Tests for AI Service Quality Assessment Gate endpoints."""

import io
import wave
import numpy as np
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def _generate_synthetic_wav(
    duration_sec: float = 2.0,
    sr: int = 16000,
    frequency: float = 440.0,
    noisy: bool = False,
    silent: bool = False
) -> bytes:
    """Generates synthetic WAV audio byte buffer with active speech and pause segments."""
    num_samples = int(sr * duration_sec)
    half_samples = num_samples // 2
    buffer = io.BytesIO()
    
    if silent:
        samples = np.zeros(num_samples, dtype=np.float32)
    elif noisy:
        # High background noise floor across all segments -> Low SNR (< 10 dB)
        t = np.linspace(0, duration_sec, num_samples, endpoint=False)
        signal = 0.05 * np.sin(2 * np.pi * frequency * t)
        noise = np.random.normal(0, 0.4, num_samples)
        samples = signal + noise
    else:
        # Clean speech simulation: 1.0s active voice + 1.0s quiet pause -> High SNR (> 30 dB)
        t_active = np.linspace(0, 1.0, half_samples, endpoint=False)
        active_speech = 0.8 * np.sin(2 * np.pi * frequency * t_active) + np.random.normal(0, 0.001, half_samples)
        pause_segment = np.random.normal(0, 0.001, half_samples)
        samples = np.concatenate([active_speech, pause_segment])

    # Convert to 16-bit PCM WAV
    samples_int16 = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16)
    
    with wave.open(buffer, 'wb') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sr)
        wav_file.writeframes(samples_int16.tobytes())

    return buffer.getvalue()


def test_assess_audio_quality_clean():
    clean_wav = _generate_synthetic_wav(duration_sec=2.0, noisy=False)
    response = client.post(
        "/quality/assess-audio",
        files={"file": ("test_clean.wav", clean_wav, "audio/wav")},
    )
    assert response.status_code == 200
    data = response.json()
    assert "quality_score" in data
    assert "passed" in data
    assert "metrics" in data
    assert data["passed"] is True
    assert data["metrics"]["snr_db"] > 15.0
    assert data["metrics"]["silence_ratio"] < 0.60
    assert "optimal" in data["message"].lower()


def test_assess_audio_quality_noisy():
    noisy_wav = _generate_synthetic_wav(duration_sec=2.0, noisy=True)
    response = client.post(
        "/quality/assess-audio",
        files={"file": ("test_noisy.wav", noisy_wav, "audio/wav")},
    )
    assert response.status_code == 200
    data = response.json()
    assert "quality_score" in data
    assert "passed" in data
    assert data["passed"] is False
    assert "noise" in data["message"].lower() or "re-record" in data["message"].lower()


def test_assess_audio_unsupported_format():
    response = client.post(
        "/quality/assess-audio",
        files={"file": ("test.txt", b"not audio data", "text/plain")},
    )
    assert response.status_code == 400
    assert "unsupported file format" in response.json()["detail"].lower()


def test_assess_questionnaire_complete():
    payload = {
        "answers": [5, 4, 3, 5, 2, 4, 5, 3, 4, 5],
        "total_questions": 10
    }
    response = client.post("/quality/assess-questionnaire", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["quality_score"] == 1.0
    assert data["passed"] is True
    assert data["completeness_pct"] == 100.0
    assert "complete" in data["message"].lower()


def test_assess_questionnaire_incomplete():
    payload = {
        "answers": [5, None, 3, None, 2, 4, None, 3, 4, 5],
        "total_questions": 10
    }
    response = client.post("/quality/assess-questionnaire", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["passed"] is False
    assert data["completeness_pct"] == 70.0
    assert data["quality_score"] == 0.7
    assert "missing" in data["message"].lower() or "incomplete" in data["message"].lower()
