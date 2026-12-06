import wave
import numpy as np

FREQS = (261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25)

def creer_audio(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres), "big")
    notes = list((val_totale >> (3 * i)) & 7 for i in range(39, -1, -1))
    audio = bytearray()
    t_sync = np.linspace(0, 0.25, int(sr * 0.25), False)
    onde_sync = 0.6 * np.sin(np.pi * t_sync / 0.25) * np.sin(2 * np.pi * 880.0 * t_sync)
    audio.extend((onde_sync * 32767).astype(np.int16).tobytes())
    for n in notes:
        t = np.linspace(0, 0.11, int(sr * 0.11), False)
        env = np.sin(np.pi * t / 0.11)
        onde = 0.5 * env * np.sin(2 * np.pi * FREQS[n] * t)
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    with wave.open(chemin_wav, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(audio)

def lire_audio(chemin_wav):
    with wave.open(chemin_wav, "r") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float64)
    pas_sync = int(sr * 0.25)
    pas_note = int(sr * 0.11)
    notes = list()
    for i in range(40):
        deb = pas_sync + i * pas_note + int(pas_note * 0.15)
        fin = pas_sync + (i + 1) * pas_note - int(pas_note * 0.15)
        seg = samples.take(range(deb, min(fin, samples.size)))
        if seg.size < 100: break
        fft = np.abs(np.fft.rfft(seg))
        freqs_fft = np.fft.rfftfreq(seg.size, 1.0 / sr)
        freq_dom = float(freqs_fft.item(int(np.argmax(fft))))
        best_n = min(range(8), key=lambda k: abs(FREQS[k] - freq_dom))
        notes.append(best_n)
    if len(notes) < 40: return None
    val = 0
    for n in notes: val = (val << 3) | n
    return list((val >> (i * 8)) & 255 for i in range(14, -1, -1))
