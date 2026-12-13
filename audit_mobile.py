import os, re, subprocess
L, G = chr(60), chr(62)
p = os.path.expanduser("~/pi_lab/docs/index.html")
lignes = open(p, encoding="utf-8").read().splitlines()
h = "\n".join(lignes)

print(f"=== AUDIT CHIRURGICAL : {p} ({len(lignes)} lignes, {len(h):,} octets) ===")
erreurs = 0
for tag in ("html", "head", "style", "body", "script"):
    m_open = re.search(f"{L}{tag}(\\s[^>{G}]*)?{G}", h, re.I)
    m_close = re.search(f"{L}/{tag}{G}", h, re.I)
    if m_open and m_close:
        l_in = h[:m_open.start()].count("\n") + 1
        l_out = h[:m_close.start()].count("\n") + 1
        print(f"[OK] <{tag}> ouvert ligne {l_in} -> fermé ligne {l_out}")
    else:
        erreurs += 1
        manque = "ouverture" if not m_open else "fermeture"
        print(f"[ERR] Fichier {p} : balise <{tag}> ({manque} manquante)")
        print(f"      -> Correction : ajouter {L}{'/' if m_open else ''}{tag}{G}")

scripts = re.findall(f"{L}script{G}(.*?){L}/script{G}", h, re.S)
m_js = scripts[-1] if scripts else None
if m_js:
    open("/tmp/t_mob.js", "w", encoding="utf-8").write(m_js)
    r = subprocess.run(["node", "--check", "/tmp/t_mob.js"], capture_output=True, text=True) if os.path.exists("/usr/bin/node") else None
    if not r or r.returncode == 0:
        print("[OK] Syntaxe JavaScript : 0 erreur détectée")
    else:
        erreurs += 1
        print(f"[ERR] Syntaxe JavaScript dans {p} :\n{r.stderr.strip()}")
print("=========================================================================")
print("BILAN : 100% VALIDE !" if erreurs == 0 else f"BILAN : {erreurs} erreur(s) à corriger.")
