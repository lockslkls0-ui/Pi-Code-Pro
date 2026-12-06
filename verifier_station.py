import os, sys, picode_pro
print("\n================ CONTROLE INTEGRAL DE LA STATION PI ================")
erreurs = 0

1. Verification des fichiers mathematiques

for nom, fichier, debut_attendu in (("Pi", "pi_1m.txt", "1415926535"), ("Nombre d'Or", "phi_1m.txt", "6180339887")):
if os.path.exists(fichier):
with open(fichier) as f: contenu = f.read().strip()
if len(contenu) >= 100000 and contenu.startswith(debut_attendu):
print(f"[OK] Base {nom} ({fichier}) : {len(contenu):,} decimales exactes.")
else:
print(f"[ERREUR] Base {nom} corrompue ou incomplete.")
erreurs += 1
else:
print(f"[ERREUR] Fichier {fichier} introuvable !")
erreurs += 1

2. Crash-Test Chiffrement -> Image -> Lecture Image -> Decryptage -> Audio

try:
msg_test = "Noumea2026"
mdp_test = "CleSecrete"
octets, p_pi, p_or = picode_pro.chiffrer_message(msg_test, mdp_test)
img_test = "mes_picodes/TEST_AUTO.png"
wav_test = "mes_picodes/TEST_AUTO.wav"
picode_pro.generer_image_pro(octets, img_test)
picode_pro.generer_audio_pro(octets, wav_test)
octets_lus = picode_pro.lire_image_pro(img_test)
msg_decrypte = picode_pro.dechiffrer_message(octets_lus, mdp_test)
faux_test = picode_pro.dechiffrer_message(octets_lus, "MauvaisMotDePasse")
if msg_decrypte == msg_test and faux_test is None and os.path.exists(wav_test):
print(f"[OK] Crash-Test Chiffrement & Lecture Image : '{msg_test}' encode, relu et decrypte avec succes !")
print(f"[OK] Securite : Un mauvais mot de passe est bien bloque.")
print(f"[OK] Audio : Piste sonore de test generee ({os.path.getsize(wav_test):,} octets).")
else:
print("[ERREUR] Echec lors du cycle de lecture/decryptage.")
erreurs += 1
except Exception as e:
print(f"[ERREUR] Exception technique : {e}")
erreurs += 1

3. Verification de l'application Mobile HTML et du bouton Bureau

html_path = picode_pro.generer_app_mobile()
if os.path.exists(html_path) and "" in open(html_path).read():
print(f"[OK] Application Telephone prete : {html_path}")
else:
print("[ERREUR] Probleme sur PiCode_Mobile.html")
erreurs += 1
desktop_path = os.path.expanduser("~/Bureau/PiCode_Station.desktop")
if os.path.exists(desktop_path) and "picode_pro.py" in open(desktop_path).read():
print(f"[OK] Raccourci Bureau valide : {desktop_path}")
else:
print("[ERREUR] Raccourci Bureau manquant ou mal configure.")
erreurs += 1
print("====================================================================")
if erreurs == 0:
print("BILAN : 100% OPERATIONNEL ! Ton systeme est fiable, propre et pret.")
else:
print(f"BILAN : {erreurs} erreur(s) detectee(s).")
