import os, subprocess
from modules import crypto, visuel, audio, mobile

DOSSIER_OUT = os.path.expanduser("~/pi_lab/mes_picodes")
os.makedirs(DOSSIER_OUT, exist_ok=True)

def popup(type_box, titre, texte):
    cmd = ("zenity", f"--{type_box}", "--title", titre, "--text", texte, "--width=480")
    return subprocess.run(cmd, capture_output=True, text=True).stdout.strip()

mobile.generer_app_telephone()

choix = subprocess.run((
    "zenity", "--list", "--radiolist",
    "--title=Station Pi-Code PRO (BBP Illimite)",
    "--text=Choisis une action :",
    "--column=Choix", "--column=Action",
    "TRUE", "1. Creer un Pi-Code (Image + Audio + Cle BBP)",
    "FALSE", "2. Lire / Decrypter une Image (.png)",
    "FALSE", "3. Lire / Decrypter un Audio (.wav)",
    "FALSE", "4. Partager l'app sur mon Telephone (Wi-Fi)",
    "--width=560", "--height=310"
), capture_output=True, text=True).stdout.strip()

if choix.startswith("1"):
    msg = popup("entry", "Etape 1 : Message", "Message secret ou code (14 caracteres max) :")
    if msg:
        mdp = popup("entry", "Etape 2 : Mot de passe", "Mot de passe (laisser vide si public) :") or "PUBLIC"
        octs, p_pi, p_or = crypto.chiffrer(msg, mdp)
        nom = "".join(c for c in msg if c.isalnum())[:12] or "code"
        base = f"{DOSSIER_OUT}/PRO_{nom}"
        visuel.creer_image(octs, f"{base}.png")
        audio.creer_audio(octs, f"{base}.wav")
        popup("info", "Pi-Code Cree !", f"Message : {msg}\nPosition BBP Pi : #{p_pi:,}\n\nImage : {base}.png\nAudio : {base}.wav")
        subprocess.Popen(("xdg-open", f"{base}.png"))
        subprocess.Popen(("aplay", f"{base}.wav"))
elif choix.startswith("2"):
    f_img = subprocess.run(("zenity", "--file-selection", "--title=Image Pi-Code (.png)", f"--filename={DOSSIER_OUT}/"), capture_output=True, text=True).stdout.strip()
    if f_img and os.path.exists(f_img):
        octs = visuel.lire_image(f_img)
        mdp = popup("entry", "Deverrouillage", "Mot de passe (laisser vide si public) :") or "PUBLIC"
        clair = crypto.dechiffrer(octs, mdp) if octs else None
        popup("info" if clair else "error", "Resultat", f"Message : {clair}" if clair else "Mot de passe incorrect ou image invalide.")
elif choix.startswith("3"):
    f_wav = subprocess.run(("zenity", "--file-selection", "--title=Audio Pi-Code (.wav)", f"--filename={DOSSIER_OUT}/"), capture_output=True, text=True).stdout.strip()
    if f_wav and os.path.exists(f_wav):
        octs = audio.lire_audio(f_wav)
        mdp = popup("entry", "Deverrouillage Audio", "Mot de passe (laisser vide si public) :") or "PUBLIC"
        clair = crypto.dechiffrer(octs, mdp) if octs else None
        popup("info" if clair else "error", "Resultat Audio", f"Message : {clair}" if clair else "Audio bruite ou mot de passe incorrect.")
elif choix.startswith("4"):
    ip = subprocess.getoutput("hostname -I | awk '{print $1}'").strip()
    srv = subprocess.Popen(("python3", "-m", "http.server", "8085", "--directory", os.path.expanduser("~/Bureau")), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    popup("info", "Partage Wi-Fi Telephone Actif", f"Ouvre ce lien sur ton telephone (meme Wi-Fi) :\n\nhttp://{ip}:8085/PiCode_Mobile.html\n\nClique sur Valider une fois termine pour couper le serveur.")
    srv.terminate()
