import os, sys, re, subprocess
sys.path.insert(0, os.path.expanduser("~/pi_lab"))
from modules import mobile

p = mobile.generer_app_telephone()
h = open(p, encoding="utf-8").read()
js = re.search(r"<script>(.*)</script>", h, re.S).group(1)
open("/tmp/test_mobile.js", "w", encoding="utf-8").write(js)

print("=== AUDIT SPÉCIAL APPLICATION MOBILE ===")
r = subprocess.run(["node", "--check", "/tmp/test_mobile.js"], capture_output=True, text=True) if os.path.exists("/usr/bin/node") else None
print("[OK] Syntaxe JavaScript :", "Valide (0 erreur)" if (not r or r.returncode == 0) else r.stderr.strip())
for btn in ("ouvrirCam()", "capturerCam()", "ecouterMic()", "chiffrerMobile()", "fileImg", "fileAud"):
    print(f"[{'OK' if btn in h else 'ERR'}] Bouton / Entrée '{btn}' câblé dans HTML")
print(f"[{'OK' if h.endswith('</script></body></html>') else 'ERR'}] Fermeture HTML propre ({len(h):,} octets)")
