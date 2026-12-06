import sys, os, hashlib, wave
import numpy as np
from PIL import Image

PALETTE = np.vstack((
    np.array([15, 23, 42], dtype=np.uint8),    # Bleu nuit
    np.array([6, 182, 212], dtype=np.uint8),    # Cyan
    np.array([244, 63, 94], dtype=np.uint8),    # Rose corail
    np.array([250, 204, 21], dtype=np.uint8)    # Or
))

def creer_audio(seq, fichier_wav):
    sr = 44100
    duree = 0.09
    freqs = [220.00, 261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99]
    audio = bytearray()
    for c in seq:
        t = np.linspace(0, duree, int(sr * duree), False)
        env = np.sin(np.pi * t / duree)
        onde = 0.4 * env * (np.sin(2 * np.pi * freqs[c] * t) + 0.3 * np.sin(4 * np.pi * freqs[c] * t))
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    with wave.open(fichier_wav, 'w') as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(audio)

def generer_picode(texte_secret):
    os.makedirs("mes_picodes", exist_ok=True)
    # 1. Transforme ton mot en une adresse unique dans Pi et le Nombre d'Or
    empreinte = hashlib.sha256(texte_secret.encode('utf-8')).hexdigest()
    pos_pi = int(empreinte[:8], 16) % 900_000
    pos_or = int(empreinte[8:16], 16) % 900_000

    with open("pi_1m.txt", "r") as f:
        pi_data = f.read().strip()
    with open("phi_1m.txt", "r") as f:
        or_data = f.read().strip()

    # 2. Extrait 18 chiffres de Pi + 18 chiffres du Nombre d'Or = 36 chiffres uniques
    bloc_pi = [int(c) for c in pi_data[pos_pi : pos_pi + 18]]
    bloc_or = [int(c) for c in or_data[pos_or : pos_or + 18]]
    melange = np.array(bloc_pi + bloc_or, dtype=np.uint8)

    # 3. Crée le blason symétrique (miroir gauche/droite pour un rendu logo professionnel)
    demi_grille = (melange[:18] % 4).reshape(6, 3)
    grille_sym = np.hstack((demi_grille, demi_grille[:, ::-1]))
    
    nom_propre = "".join(c for c in texte_secret if c.isalnum())[:15] or "code"
    base = f"mes_picodes/PICODE_{nom_propre}"

    img = Image.fromarray(PALETTE[grille_sym]).resize((512, 512), Image.NEAREST)
    img.save(f"{base}.png")
    creer_audio(melange, f"{base}.wav")

    # 4. Crée un mot de passe robuste basé sur ces positions
    lettres = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$"
    mdp = "".join(lettres[(melange[i]*7 + melange[i+1]) % len(lettres)] for i in range(0, 32, 2))

    print(f"\n=== PI-CODE GENERE POUR : '{texte_secret}' ===")
    print(f"1. Adresse Pi : #{pos_pi:,} | Adresse Nombre d'Or : #{pos_or:,}")
    print(f"2. Mot de passe ultra-securise : {mdp}")
    print(f"3. Blason image : ~/pi_lab/{base}.png")
    print(f"4. Signature audio : ~/pi_lab/{base}.wav")

if __name__ == "__main__":
    mot = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else "Noumea2026"
    generer_picode(mot)
