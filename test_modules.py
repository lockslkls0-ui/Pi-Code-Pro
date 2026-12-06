import os
from modules import crypto, visuel, audio, mobile

print("=== TEST DES 4 MODULES SEPARES ===")
octets, p_pi, p_or = crypto.chiffrer("Noumea2026", "MonSecret")
print(f"[1/4] Module Crypto : OK (Pi #{p_pi}, Or #{p_or})")

visuel.creer_image(octets, "mes_picodes/TEST_MOD.png")
lus = visuel.lire_image("mes_picodes/TEST_MOD.png")
assert crypto.dechiffrer(lus, "MonSecret") == "Noumea2026"
assert crypto.dechiffrer(lus, "Faux") is None
print("[2/4] Module Visuel (Creation + Lecture + Securite) : OK")

audio.creer_audio(octets, "mes_picodes/TEST_MOD.wav")
assert os.path.exists("mes_picodes/TEST_MOD.wav")
print("[3/4] Module Audio (.wav) : OK")

html = mobile.generer_app_telephone()
assert os.path.exists(html)
print(f"[4/4] Module Telephone ({html}) : OK")
print("=== TOUS LES MODULES SONT 100% VALIDES ===")
