import os, sys, ast, wave
sys.path.insert(0, os.path.expanduser("~/pi_lab"))
from modules import crypto, visuel, audio, mobile

BASE = os.path.expanduser("~/pi_lab")
print("================ SUPER-AUDIT INTEGRAL STATION PI-CODE ================")

for nom, fn, deb in (("Pi", "pi_1m.txt", "1415926535"), ("Nombre d'Or", "phi_1m.txt", "6180339887")):
    p = f"{BASE}/{fn}"
    c = open(p).read().strip() if os.path.exists(p) else ""
    print(f"[{'OK' if len(c)>=100000 and c.startswith(deb) else 'ERR'}] Calculateur {nom} : {len(c):,} decimales")

for rel in ("main.py", "modules/crypto.py", "modules/visuel.py", "modules/audio.py", "modules/mobile.py"):
    p = f"{BASE}/{rel}"
    txt = open(p).read()
    tree = ast.parse(txt)
    fns = list(n.name for n in ast.walk(tree) if isinstance(n, ast.FunctionDef))
    print(f"[OK] {rel:<20} | {len(txt.splitlines()):>2} L | Fonctions: {', '.join(fns) or 'Main'}")

octs, p_pi, p_or = crypto.chiffrer("Noumea2026", "MonSecret")
img_p, wav_p = f"{BASE}/mes_picodes/AUDIT.png", f"{BASE}/mes_picodes/AUDIT.wav"
visuel.creer_image(octs, img_p)
lus = visuel.lire_image(img_p)
audio.creer_audio(octs, wav_p)
html_p = mobile.generer_app_telephone()
desk_ok = os.path.exists(os.path.expanduser("~/Bureau/PiCode_Station.desktop"))

print(f"[{'OK' if octs == lus else 'ERR'}] Integrite Visuelle (15/15 octets identiques)")
print(f"[{'OK' if crypto.dechiffrer(lus, 'MonSecret') == 'Noumea2026' else 'ERR'}] Decryptage apres image : '{crypto.dechiffrer(lus, 'MonSecret')}'")
print(f"[{'OK' if crypto.dechiffrer(lus, 'Faux') is None else 'ERR'}] Blocage mauvais mot de passe")
print(f"[{'OK' if os.path.exists(wav_p) and wave.open(wav_p).getnframes() > 1000 else 'ERR'}] Audio WAV ({os.path.getsize(wav_p):,} octets)")
print(f"[{'OK' if os.path.exists(html_p) and '</html>' in open(html_p).read() else 'ERR'}] App Mobile HTML ({os.path.getsize(html_p):,} octets)")
print(f"[{'OK' if desk_ok else 'ERR'}] Bouton Bureau PiCode_Station.desktop")
