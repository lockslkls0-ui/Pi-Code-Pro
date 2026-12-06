import wave
import numpy as np

FREQS = (261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25)

def creer_audio(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres[:15]), "big")
    notes = list((val_totale >> (3 * i)) & 7 for i in range(39, -1, -1))
    audio = bytearray()
    for f_sync in (880.0, 1046.5):
        t = np.linspace(0, 0.18, int(sr * 0.18), False)
        onde = 0.7 * np.sin(np.pi * t / 0.18) * np.sin(2 * np.pi * f_sync * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
        audio.extend(np.zeros(int(sr * 0.05), dtype=np.int16).tobytes())
    for n in notes:
        t = np.linspace(0, 0.13, int(sr * 0.13), False)
        onde = 0.65 * np.sin(np.pi * t / 0.13) * np.sin(2 * np.pi * FREQS[n] * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
        audio.extend(np.zeros(int(sr * 0.04), dtype=np.int16).tobytes())
    with wave.open(chemin_wav, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(audio)
