import wave
import numpy as np

FREQS_A = (600.0, 700.0, 800.0, 900.0, 1000.0, 1100.0, 1200.0, 1300.0)
FREQS_B = (1500.0, 1600.0, 1700.0, 1800.0, 1900.0, 2000.0, 2100.0, 2200.0)

def creer_audio(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres[:15]), "big")
    notes = list((val_totale >> (3 * i)) & 7 for i in range(39, -1, -1))
    audio = bytearray()
    for f_sync in (2400.0, 2600.0):
        t = np.linspace(0, 0.25, int(sr * 0.25), False)
        onde = 0.8 * np.sin(np.pi * t / 0.25) * np.sin(2 * np.pi * f_sync * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    for idx, n in enumerate(notes):
        f = FREQS_A[n] if idx % 2 == 0 else FREQS_B[n]
        t = np.linspace(0, 0.24, int(sr * 0.24), False)
        onde = 0.75 * np.sin(np.pi * t / 0.24) * np.sin(2 * np.pi * f * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    with wave.open(chemin_wav, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(audio)
