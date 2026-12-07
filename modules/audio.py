import wave
import numpy as np

FREQS = (700.0, 820.0, 940.0, 1060.0, 1180.0, 1620.0, 1780.0, 1940.0)

def creer_audio(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres[:15]), "big")
    notes = list((val_totale >> (3 * i)) & 7 for i in range(39, -1, -1))
    audio = bytearray()
    for f_sync in (2300.0, 2500.0):
        t = np.linspace(0, 0.25, int(sr * 0.25), False)
        onde = 0.8 * np.sin(np.pi * t / 0.25) * np.sin(2 * np.pi * f_sync * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    for n in notes:
        for f, dur in ((FREQS[n], 0.14), (1400.0, 0.08)):
            t = np.linspace(0, dur, int(sr * dur), False)
            onde = 0.75 * np.sin(np.pi * t / dur) * np.sin(2 * np.pi * f * t)
            audio.extend((onde * 32767).astype(np.int16).tobytes())
    with wave.open(chemin_wav, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(audio)
