import numpy as np
from PIL import Image
import wave, os, time
from numpy.lib.stride_tricks import sliding_window_view

os.makedirs("decouvertes", exist_ok=True)

def generer_son(sequence_chiffres, nom_fichier):
    sample_rate = 44100
    duree_note = 0.08
    frequences = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00]
    audio_data = bytearray()
    for chiffre in sequence_chiffres:
        freq = frequences[chiffre]
        n_samples = int(sample_rate * duree_note)
        t = np.linspace(0, duree_note, n_samples, False)
        enveloppe = np.sin(np.pi * t / duree_note)
        onde = 0.5 * enveloppe * np.sin(2 * np.pi * freq * t)
        samples_16bit = (onde * 32767).astype(np.int16)
        audio_data.extend(samples_16bit.tobytes())

    with wave.open(nom_fichier, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(audio_data)

print("1. Chargement des décimales...")
t0 = time.time()
with open("pi_10m.txt", "r") as f:
    raw = "".join(c for c in f.read() if c.isdigit())[1:]

digits = np.frombuffer(raw.encode('ascii'), dtype=np.uint8) - 48
print(f"-> {len(digits):,} décimales prêtes en {time.time() - t0:.2f}s.")

bits = digits % 2
grids_8x8 = sliding_window_view(bits, 64).reshape(-1, 8, 8)

print("2. Recherche de symétries miroirs (gauche/droite)...")
t1 = time.time()
sym_lr = np.where(np.all(grids_8x8 == grids_8x8[:, :, ::-1], axis=(1, 2)))[0]
print(f"-> Scan terminé en {time.time() - t1:.2f}s ! {len(sym_lr)} motifs trouvés.")

saved = 0
for idx in sym_lr:
    grid = grids_8x8[idx]
    density = np.mean(grid)
    if 0.30 <= density <= 0.70:
        seq = digits[idx:idx+64]
        base_name = f"decouvertes/pos_{idx:08d}"
        img = Image.fromarray((grid * 255).astype(np.uint8)).resize((256, 256), Image.NEAREST)
        img.save(f"{base_name}.png")
        generer_son(seq, f"{base_name}.wav")
        print(f"[DÉCOUVERTE] Position {idx:,} | Image + Audio créés ({base_name})")
        saved += 1
        if saved >= 15:
            break

print(f"\nTerminé ! {saved} découvertes enregistrées dans ~/pi_lab/decouvertes/")
