import os, hashlib, wave, subprocess
import numpy as np
from PIL import Image

PALETTE = np.vstack((
    np.array([15, 23, 42], dtype=np.uint8),
    np.array([6, 182, 212], dtype=np.uint8),
    np.array([244, 63, 94], dtype=np.uint8),
    np.array([250, 204, 21], dtype=np.uint8)
))
FREQS = (261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25)
DOSSIER_OUT = os.path.expanduser("~/pi_lab/mes_picodes")
os.makedirs(DOSSIER_OUT, exist_ok=True)

def popup(type_box, titre, texte):
    cmd = ["zenity", f"--{type_box}", "--title", titre, "--text", texte, "--width=480"]
    return subprocess.run(cmd, capture_output=True, text=True).stdout.strip()

def obtenir_flux_cle(mot_de_passe):
    h = hashlib.sha256(mot_de_passe.encode("utf-8")).hexdigest()
    pos_pi = int(h[:8], 16) % 9000
    pos_or = int(h[8:16], 16) % 9000
    with open(os.path.expanduser("~/pi_lab/pi_1m.txt"), "r") as f:
        pi_d = f.read(10000)
    with open(os.path.expanduser("~/pi_lab/phi_1m.txt"), "r") as f:
        or_d = f.read(10000)
    flux = list()
    for i in range(15):
        p = int(pi_d[pos_pi + i*2 : pos_pi + i*2 + 2])
        o = int(or_d[pos_or + i*2 : pos_or + i*2 + 2])
        flux.append((p * 17 + o * 31) % 256)
    return flux, pos_pi, pos_or

def chiffrer_message(message, mot_de_passe):
    msg_bytes = message.encode("utf-8")[:14].ljust(14, b"\x00")
    checksum = sum(msg_bytes) % 256
    clair = list(msg_bytes) + [checksum]
    flux, pos_pi, pos_or = obtenir_flux_cle(mot_de_passe)
    chiffre = [clair[i] ^ flux[i] for i in range(15)]
    return chiffre, pos_pi, pos_or

def dechiffrer_message(octets_chiffres, mot_de_passe):
    flux, _, _ = obtenir_flux_cle(mot_de_passe)
    clair = [octets_chiffres[i] ^ flux[i] for i in range(15)]
    if sum(clair[:14]) % 256 != clair[14]:
        return None
    return bytes(clair[:14]).rstrip(b"\x00").decode("utf-8", errors="ignore")

def generer_image_pro(octets_chiffres, chemin_png):
    bits = list()
    for b in octets_chiffres:
        for shift in (6, 4, 2, 0):
            bits.append((b >> shift) & 3)
    grille = np.zeros((8, 8), dtype=np.uint8)
    grille[0, 0] = 0; grille[0, 7] = 1; grille[7, 0] = 2; grille[7, 7] = 3
    idx = 0
    for r in range(8):
        for c in range(8):
            if (r, c) not in ((0,0), (0,7), (7,0), (7,7)):
                grille[r, c] = bits[idx]
                idx += 1
    img_core = Image.fromarray(PALETTE[grille]).resize((640, 640), Image.NEAREST)
    img_final = Image.new("RGB", (760, 760), (255, 255, 255))
    img_final.paste(img_core, (60, 60))
    img_final.save(chemin_png)

def generer_audio_pro(octets_chiffres, chemin_wav):
    sr = 44100
    val_totale = int.from_bytes(bytes(octets_chiffres), "big")
    notes = [(val_totale >> (3 * i)) & 7 for i in range(39, -1, -1)]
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

def lire_image_pro(chemin_png):
    img = Image.open(chemin_png).convert("RGB")
    arr = np.array(img, dtype=np.int16)
    non_blanc = np.where(np.min(arr, axis=2) < 235)
    if len(non_blanc[0]) == 0:
        return None
    y0, y1 = np.min(non_blanc[0]), np.max(non_blanc[0]) + 1
    x0, x1 = np.min(non_blanc[1]), np.max(non_blanc[1]) + 1
    crop = arr[y0:y1, x0:x1]
    h, w, _ = crop.shape
    ref = np.zeros((4, 3), dtype=np.int16)
    coins = ((0,0,0), (0,7,1), (7,0,2), (7,7,3))
    for r, c, code in coins:
        ref[code] = crop[int((r+0.5)*h/8), int((c+0.5)*w/8)]
    bits = list()
    for r in range(8):
        for c in range(8):
            if (r, c) not in ((0,0), (0,7), (7,0), (7,7)):
                px = crop[int((r+0.5)*h/8), int((c+0.5)*w/8)]
                bits.append(int(np.argmin(np.sum((ref - px)**2, axis=1))))
    octets = list()
    for i in range(0, 60, 4):
        octets.append((bits[i]<<6) | (bits[i+1]<<4) | (bits[i+2]<<2) | bits[i+3])
    return octets

def generer_app_mobile():
    with open(os.path.expanduser("~/pi_lab/pi_1m.txt"), "r") as f: pi_10k = f.read(10000)
    with open(os.path.expanduser("~/pi_lab/phi_1m.txt"), "r") as f: or_10k = f.read(10000)
    html = f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pi-Code Mobile Scanner</title>
<style>
body{{font-family:sans-serif;background:#0f172a;color:#f8fafc;margin:0;padding:20px;text-align:center}}
.card{{background:#1e293b;border-radius:16px;padding:20px;margin:15px auto;max-width:450px;box-shadow:0 4px 15px rgba(0,0,0,0.4)}}
input,button{{width:90%;padding:14px;margin:8px 0;border-radius:10px;border:none;font-size:16px}}
input{{background:#334155;color:#fff}}
button{{background:#06b6d4;color:#0f172a;font-weight:bold;cursor:pointer}}
button.audio{{background:#f43f5e;color:#fff}}
#res{{font-size:18px;font-weight:bold;color:#facc15;margin-top:15px;word-break:break-word}}
canvas{{display:none}}
</style></head><body>
<h2>Pi-Code Mobile</h2>
<p style="color:#94a3b8">Lecteur Camera & Audio (Pi + Nombre d'Or)</p>
<div class="card">
<input type="password" id="mdp" placeholder="Mot de passe secret (laisser vide si public)">
<label style="display:block;background:#06b6d4;color:#0f172a;padding:14px;border-radius:10px;font-weight:bold;margin:10px auto;width:84%;cursor:pointer">
Scanner avec la Camera / Photo
<input type="file" accept="image/*" capture="environment" id="cam" style="display:none">
</label>
<button class="audio" id="btnMic">Ecouter la Melodie (Micro)</button>
<div id="res">En attente de scan...</div>
</div>
<canvas id="cv"></canvas>
<script>
const PI_D = "{pi_10k}";
const OR_D = "{or_10k}";
const FREQS = new Array(261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25);

async function getFlux(mdp) {{
    const enc = new TextEncoder().encode(mdp || "PUBLIC");
    const hashBuf = await crypto.subtle.digest("SHA-256", enc);
    const hex = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2,"0")).join("");
    const posPi = parseInt(hex.slice(0,8), 16) % 9000;
    const posOr = parseInt(hex.slice(8,16), 16) % 9000;
    const flux = new Array();
    for(let i=0; i<15; i++) {{
        const p = parseInt(PI_D.slice(posPi+i*2, posPi+i*2+2));
        const o = parseInt(OR_D.slice(posOr+i*2, posOr+i*2+2));
        flux.push((p*17 + o*31) % 256);
    }}
    return flux;
}}

async function dechiffrer(octets, mdp) {{
    const flux = await getFlux(mdp);
    const clair = octets.map((b, i) => b ^ flux[i]);
    let somme = 0;
    for(let i=0; i<14; i++) somme = (somme + clair[i]) % 256;
    if(somme !== clair[14]) return null;
    return new TextDecoder().decode(new Uint8Array(clair.slice(0,14))).replace(/\\0/g, "");
}}

document.getElementById("cam").onchange = function(e) {{
    const file = e.target.files[0];
    if(!file) return;
    const img = new Image();
    img.onload = async function() {{
        const cv = document.getElementById("cv");
        cv.width = img.width; cv.height = img.height;
        const ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let x0=cv.width, y0=cv.height, x1=0, y1=0;
        for(let y=0; y<cv.height; y+=2) {{
            for(let x=0; x<cv.width; x+=2) {{
                const i = (y*cv.width + x)*4;
                if(Math.min(d[i], d[i+1], d[i+2]) < 210) {{
                    if(x<x0) x0=x; if(x>x1) x1=x;
                    if(y<y0) y0=y; if(y>y1) y1=y;
                }}
            }}
        }}
        const w = x1 - x0, h = y1 - y0;
        const px = (r, c) => {{
            const cx = Math.floor(x0 + (c+0.5)*w/8);
            const cy = Math.floor(y0 + (r+0.5)*h/8);
            const i = (cy*cv.width + cx)*4;
            return {{r:d[i], g:d[i+1], b:d[i+2]}};
        }};
        const ref = new Array(px(0,0), px(0,7), px(7,0), px(7,7));
        const bits = new Array();
        for(let r=0; r<8; r++) {{
            for(let c=0; c<8; c++) {{
                if((r===0&&c===0)||(r===0&&c===7)||(r===7&&c===0)||(r===7&&c===7)) continue;
                const p = px(r, c);
                let best = 0, minD = 999999;
                for(let k=0; k<4; k++) {{
                    const dist = (ref[k].r-p.r)**2 + (ref[k].g-p.g)**2 + (ref[k].b-p.b)**2;
                    if(dist < minD) {{ minD = dist; best = k; }}
                }}
                bits.push(best);
            }}
        }}
        const octets = new Array();
        for(let i=0; i<60; i+=4) octets.push((bits[i]<<6)|(bits[i+1]<<4)|(bits[i+2]<<2)|bits[i+3]);
        const msg = await dechiffrer(octets, document.getElementById("mdp").value);
        document.getElementById("res").innerText = msg ? "MESSAGE DECRYPTE : " + msg : "Mot de passe incorrect ou cadre mal centre";
    }};
    img.src = URL.createObjectURL(file);
}};

document.getElementById("btnMic").onclick = async function() {{
    const resDiv = document.getElementById("res");
    resDiv.innerText = "Ecoute du bip de depart (880 Hz)... Lance le son sur ton PC !";
    const stream = await navigator.mediaDevices.getUserMedia({{audio: true}});
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let started = false;
    let notes = new Array();
const timer = setInterval(async () => {{
analyser.getFloatFrequencyData(buf);
let maxVal = -100, maxIdx = 0;
for(let i=10; i<300; i++) {{ if(buf[i] > maxVal) {{ maxVal = buf[i]; maxIdx = i; }} }}
const freq = maxIdx * ctx.sampleRate / analyser.fftSize;
if(!started && Math.abs(freq - 880) < 35 && maxVal > -55) {{
started = true;
resDiv.innerText = "Signal capte ! Decodage de la melodie en cours...";
}} else if(started && maxVal > -60) {{
let bestN = 0, minDiff = 999;
FREQS.forEach((f, idx) => {{ if(Math.abs(f - freq) < minDiff) {{ minDiff = Math.abs(f - freq); bestN = idx; }} }});
if(minDiff < 25) notes.push(bestN);
if(notes.length >= 40) {{
clearInterval(timer); stream.getTracks().forEach(t => t.stop());
let val = 0n;
for(let i=0; i<40; i++) val = (val << 3n) | BigInt(notes[i]);
const octets = new Array();
for(let i=14; i>=0; i--) octets.push(Number((val >> BigInt(i*8)) & 255n));
const msg = await dechiffrer(octets, document.getElementById("mdp").value);
resDiv.innerText = msg ? "AUDIO DECRYPTE : " + msg : "Signal bruite ou mot de passe incorrect";
}}
}}
}}, 110);
}};
"""
chemin_html = os.path.expanduser("~/Bureau/PiCode_Mobile.html")
with open(chemin_html, "w") as f:
f.write(html)
return chemin_html
if name == "main":
generer_app_mobile()
choix = subprocess.run([
"zenity", "--list", "--radiolist",
"--title=Station Pi-Code PRO (Chiffrement Pi & Nombre d'Or)",
"--text=Que veux-tu faire ?",
"--column=Choix", "--column=Action",
"TRUE", "1. Creer un Pi-Code PRO (Message secret + Image + Audio)",
"FALSE", "2. Lire / Decrypter une image Pi-Code sur ce PC",
"FALSE", "3. Ouvrir l'application Camera/Micro dans le navigateur",
"--width=580", "--height=290"
], capture_output=True, text=True).stdout.strip()
if choix.startswith("1"):
msg = popup("entry", "Etape 1 : Ton Message", "Entre le message secret ou le code a cacher (14 caracteres max) :")
if msg:
mdp = popup("entry", "Etape 2 : Protection", "Entre un mot de passe (ou laisse vide pour un Pi-Code public) :") or "PUBLIC"
octets, p_pi, p_or = chiffrer_message(msg, mdp)
nom = "".join(c for c in msg if c.isalnum())[:12] or "secret"
base = f"{DOSSIER_OUT}/PRO_{nom}"
generer_image_pro(octets, f"{base}.png")
generer_audio_pro(octets, f"{base}.wav")
popup("info", "Pi-Code PRO Cree !",
f"Message cache : {msg}\nProtection : {'Mot de passe prive' if mdp!='PUBLIC' else 'Public'}\n"
f"Cles mathematiques : Pi #{p_pi:,} & Nombre d'Or #{p_or:,}\n\n"
f"Image : {base}.png\nAudio : {base}.wav")
subprocess.Popen(["xdg-open", f"{base}.png"])
subprocess.Popen(["aplay", f"{base}.wav"])
elif choix.startswith("2"):
f_img = subprocess.run(["zenity", "--file-selection", "--title=Choisis un Pi-Code PRO (.png)", f"--filename={DOSSIER_OUT}/"], capture_output=True, text=True).stdout.strip()
if f_img and os.path.exists(f_img):
octets = lire_image_pro(f_img)
if not octets:
popup("error", "Erreur", "Impossible de detecter le cadre du Pi-Code.")
else:
mdp = popup("entry", "Deverrouillage", "Entre le mot de passe (laisse vide si code public) :") or "PUBLIC"
clair = dechiffrer_message(octets, mdp)
if clair is not None:
popup("info", "MESSAGE DECRYPTE !", f"Contenu cache dans le Pi-Code :\n\n  {clair}")
else:
popup("error", "Echec", "Mot de passe incorrect !")
elif choix.startswith("3"):
subprocess.Popen(["xdg-open", os.path.expanduser("~/Bureau/PiCode_Mobile.html")])
