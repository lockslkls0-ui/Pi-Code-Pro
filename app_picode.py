import os, hashlib, wave, subprocess
import numpy as np
from PIL import Image

PALETTE = np.vstack((
    np.array([15, 23, 42], dtype=np.uint8),    # 0 = Bleu nuit
    np.array([6, 182, 212], dtype=np.uint8),    # 1 = Cyan
    np.array([244, 63, 94], dtype=np.uint8),    # 2 = Rose corail
    np.array([250, 204, 21], dtype=np.uint8)    # 3 = Or
))

DOSSIER_OUT = os.path.expanduser("~/pi_lab/mes_picodes")
os.makedirs(DOSSIER_OUT, exist_ok=True)

def popup(type_box, titre, texte):
    cmd = ["zenity", f"--{type_box}", "--title", titre, "--text", texte, "--width=480"]
    res = subprocess.run(cmd, capture_output=True, text=True)
    return res.stdout.strip()

def creer_audio(seq, fichier_wav):
    sr = 44100
    duree = 0.08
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

def calculer_donnees_picode(mot_secret):
    empreinte = hashlib.sha256(mot_secret.encode('utf-8')).hexdigest()
    pos_pi = int(empreinte[:8], 16) % 900_000
    pos_or = int(empreinte[8:16], 16) % 900_000

    with open(os.path.expanduser("~/pi_lab/pi_1m.txt"), "r") as f:
        pi_data = f.read().strip()
    with open(os.path.expanduser("~/pi_lab/phi_1m.txt"), "r") as f:
        or_data = f.read().strip()

    bloc_pi = [int(c) for c in pi_data[pos_pi : pos_pi + 18]]
    bloc_or = [int(c) for c in or_data[pos_or : pos_or + 18]]
    melange = np.array(bloc_pi + bloc_or, dtype=np.uint8)

    demi_grille = (melange[:18] % 4).reshape(6, 3)
    grille_sym = np.hstack((demi_grille, demi_grille[:, ::-1]))

    lettres = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$"
    mdp = "".join(lettres[(melange[i]*7 + melange[i+1]) % len(lettres)] for i in range(0, 32, 2))
    return pos_pi, pos_or, melange, grille_sym, mdp

def lire_image_picode(chemin_img):
    # Lecture au centre exact de chacune des 36 cases (aucune erreur de bordure possible)
    img = Image.open(chemin_img).convert("RGB")
    w, h = img.size
    pixels = np.array(img, dtype=np.int16)
    grille_lue = np.zeros((6, 6), dtype=np.uint8)
    for y in range(6):
        for x in range(6):
            cy = int((y + 0.5) * h / 6)
            cx = int((x + 0.5) * w / 6)
            dists = np.sum((PALETTE.astype(np.int16) - pixels[cy, cx])**2, axis=1)
            grille_lue[y, x] = np.argmin(dists)
    return grille_lue

choix = subprocess.run([
    "zenity", "--list", "--radiolist",
    "--title=Station Pi-Code (Pi & Nombre d'Or)",
    "--text=Que veux-tu faire ?",
    "--column=Choix", "--column=Action",
    "TRUE", "1. Creer un Pi-Code (Blason + Musique + Mot de passe)",
    "FALSE", "2. Lire / Verifier une image Pi-Code (.png)",
    "FALSE", "3. Ouvrir le dossier ou sont ranges mes Pi-Codes",
    "--width=560", "--height=290"
], capture_output=True, text=True).stdout.strip()

if choix.startswith("1"):
    mot = popup("entry", "Creation de Pi-Code", "Entre ton mot secret (attention aux majuscules/espaces) :")
    if mot:
        pos_pi, pos_or, melange, grille_sym, mdp = calculer_donnees_picode(mot)
        nom_propre = "".join(c for c in mot if c.isalnum())[:15] or "code"
        base = f"{DOSSIER_OUT}/PICODE_{nom_propre}"

        # Taille 600x600 (multiple exact de 6 -> chaque carreau fait pile 100x100 pixels)
        Image.fromarray(PALETTE[grille_sym]).resize((600, 600), Image.NEAREST).save(f"{base}.png")
        creer_audio(melange, f"{base}.wav")

        msg = (f"PI-CODE CREE ET SAUVEGARDE !\n\n"
               f"Mot cle exact : {mot}\n"
               f"Mot de passe : {mdp}\n"
               f"Positions : Pi #{pos_pi:,} | Nombre d'Or #{pos_or:,}\n\n"
               f"Enregistre dans :\n{base}.png")
        popup("info", "Pi-Code Pret", msg)
        subprocess.Popen(["xdg-open", f"{base}.png"])
        subprocess.Popen(["aplay", f"{base}.wav"])

elif choix.startswith("2"):
    res_file = subprocess.run([
        "zenity", "--file-selection",
        "--title=Choisis l'image Pi-Code (.png) a lire",
        f"--filename={DOSSIER_OUT}/"
    ], capture_output=True, text=True)
    chemin_img = res_file.stdout.strip()
    if chemin_img and os.path.exists(chemin_img):
        grille_image = lire_image_picode(chemin_img)
        mot_test = popup("entry", "Lecture du Pi-Code", "Entre le mot secret pour deverrouiller cette image :")
        if mot_test:
            pos_pi, pos_or, _, grille_attendue, mdp = calculer_donnees_picode(mot_test)
            if np.array_equal(grille_image, grille_attendue):
                popup("info", "LECTURE REUSSIE !",
                      f"Blason authentifie pour '{mot_test}' !\n\n"
                      f"Mot de passe recupere : {mdp}\n"
                      f"Positions : Pi #{pos_pi:,} | Nombre d'Or #{pos_or:,}")
            else:
                popup("error", "MOT SECRET INCORRECT",
                      "Les couleurs de cette image ne correspondent pas a ce mot secret.\n"
                      "(Verifie les majuscules ou espaces).")

elif choix.startswith("3"):
    subprocess.Popen(["xdg-open", DOSSIER_OUT])
