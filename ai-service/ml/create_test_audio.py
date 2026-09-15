import numpy as np
import scipy.io.wavfile as wav
import os

os.makedirs("test_samples", exist_ok=True)
sr = 16000  # 16kHz standard
duration = 5.0  # 5 seconds
t = np.linspace(0, duration, int(sr * duration), endpoint=False)

# 1. Clean Speech Sample (Pass Gate: High SNR, Clear Tone + Pauses)
speech_signal = 0.6 * np.sin(2 * np.pi * 220 * t) * (np.sin(2 * np.pi * 1.5 * t) > 0)
clean_audio = (speech_signal * 32767).astype(np.int16)
wav.write("test_samples/sample_clean_pass.wav", sr, clean_audio)

# 2. Noisy Sample (Fail Gate: Heavy Static, Low SNR < 10 dB)
noise = 0.8 * np.random.normal(0, 1, len(t))
noisy_audio = (noise * 32767).clip(-32768, 32767).astype(np.int16)
wav.write("test_samples/sample_noisy_fail.wav", sr, noisy_audio)

# 3. Silent Sample (Fail Gate: Silence Ratio > 80%)
silent_audio = np.zeros(int(sr * duration), dtype=np.int16)
wav.write("test_samples/sample_silent_fail.wav", sr, silent_audio)

print("Generated in ai-service/test_samples/:")
print("  - sample_clean_pass.wav (Will pass Quality Gate)")
print("  - sample_noisy_fail.wav (Will trigger Noise Rejection)")
print("  - sample_silent_fail.wav (Will trigger Silence Rejection)")