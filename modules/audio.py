import wave
import numpy as np

FREQS = (700.0, 850.0, 1000.0, 1150.0, 1300.0, 1450.0, 1600.0, 1750.0)

def creer_audio(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres[:15]), "big")
    notes = list((val_totale >> (3 * i)) & 7 for i in range(39, -1, -1))
    audio = bytearray()
    t_s = np.linspace(0, 0.30, int(sr * 0.30), False)
    audio.extend((0.8 * np.sin(np.pi * t_s / 0.30) * np.sin(2 * np.pi * 2200.0 * t_s) * 32767).astype(np.int16).tobytes())
    for n in notes:
        t = np.linspace(0, 0.20, int(sr * 0.20), False)
        audio.extend((0.75 * np.sin(np.pi * t / 0.20) * np.sin(2 * np.pi * FREQS[n] * t) * 32767).astype(np.int16).tobytes())
    with wave.open(chemin_wav, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(audio)
