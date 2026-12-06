import os

def generer_app_telephone():
    chemin_html = os.path.expanduser("~/Bureau/PiCode_Mobile.html")
    js_core = """
const COLS = ["#0f172a", "#06b6d4", "#f43f5e", "#facc15"];
const FREQS = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
function modPow(b, e, m) { let r = 1n, base = BigInt(b) % BigInt(m), exp = BigInt(e), mod = BigInt(m); while (exp > 0n) { if (exp & 1n) r = (r * base) % mod; exp >>= 1n; base = (base * base) % mod; } return Number(r); }
function bbpHex(n) {
    const sTerm = (j, d) => { let tot = 0.0; for (let k = 0; k <= d; k++) { const r = 8*k+j; tot = (tot + modPow(16, d-k, r) / r) % 1.0; } return (tot + Math.pow(16, -1) / (8*(d+1)+j)) % 1.0; };
    return Math.floor(((4*sTerm(1,n) - 2*sTerm(4,n) - sTerm(5,n) - sTerm(6,n)) % 1.0 + 1.0) % 1.0 * 16);
}
async function getFlux(mdp, taille) {
    const enc = new TextEncoder().encode(mdp || "PUBLIC");
    const h256 = new Uint8Array(await crypto.subtle.digest("SHA-256", enc));
    const pPi = (((h256.at(0)<<24)|(h256.at(1)<<16)|(h256.at(2)<<8)|h256.at(3)) >>> 0) % 12000;
    const sel = new Uint8Array(16);
    for (let k = 0; k < 16; k++) sel.set(Uint8Array.of(bbpHex(pPi+k)*16 + bbpHex(pPi+k+16)), k);
    const keyMat = await crypto.subtle.importKey("raw", enc, "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2", salt:sel, iterations:100000, hash:"SHA-512"}, keyMat, Math.max(32, taille)*8));
    return Array.from({length:taille}, (_, i) => (bits.at(i % bits.length) ^ (bbpHex(pPi + (i % 32)) * 17) ^ (i * 13)) % 256);
}
async function dec(oct, m) {
    if (oct.length < 4) return null;
    const fl = await getFlux(m, oct.length);
    const cl = oct.map((b, i) => b ^ fl.at(i));
    const ln = (cl.at(0) << 8) | cl.at(1);
    if (ln <= 0 || ln > cl.length - 3) return null;
    let s = 0; for (let i = 0; i < ln; i++) s = (s + cl.at(2 + i)) % 256;
    if (s !== cl.at(2 + ln)) return null;
    return new TextDecoder().decode(new Uint8Array(cl.slice(2, 2 + ln)));
}
async function chiffrerMobile() {
    const msg = document.getElementById('msgIn').value; if (!msg) return;
    const raw = new TextEncoder().encode(msg).slice(0, 500), ln = raw.length;
    const clair = new Uint8Array(ln + 3); clair.set(Uint8Array.of(ln >> 8, ln & 255), 0); clair.set(raw, 2);
    let s = 0; for (let i = 0; i < ln; i++) s = (s + raw.at(i)) % 256; clair.set(Uint8Array.of(s), ln + 2);
    const fl = await getFlux(document.getElementById('mdp').value, clair.length);
    const oct = Array.from(clair, (b, i) => b ^ fl.at(i));
    const bits = []; oct.forEach(b => [6,4,2,0].forEach(sh => bits.push((b>>sh)&3)));
    let side = 8; while (side*side - 4 < bits.length) side += 2;
    while (bits.length < side*side - 4) bits.push(0);
    const cv = document.getElementById('cvOut'); cv.width = side*30 + 60; cv.height = cv.width; cv.style.display = 'block';
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) {
        let idx = (r===0&&c===0)?0:(r===0&&c===side-1)?1:(r===side-1&&c===0)?2:(r===side-1&&c===side-1)?3:bits.shift();
        ctx.fillStyle = COLS.at(idx); ctx.fillRect(30 + c*30, 30 + r*30, 30, 30);
    }
    const dl = document.getElementById('dlLink'); dl.href = cv.toDataURL('image/png'); dl.style.display = 'block';
}"""
    html = f"""<!DOCTYPE html><html lang='fr'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Pi-Code Mobile PRO</title>
<style>body{{font-family:sans-serif;background:#0f172a;color:#f8fafc;text-align:center;padding:14px}}.card{{background:#1e293b;border-radius:16px;padding:16px;max-width:440px;margin:auto}}input,textarea,button,label,a{{display:block;width:92%;padding:12px;margin:8px auto;border-radius:10px;border:none;font-size:15px;box-sizing:border-box;text-decoration:none}}input,textarea{{background:#334155;color:#fff}}button.gen{{background:#facc15;color:#0f172a;font-weight:bold}}button.cam{{background:#06b6d4;color:#0f172a;font-weight:bold}}button.mic{{background:#f43f5e;color:#fff;font-weight:bold}}a{{background:#22c55e;color:#0f172a;font-weight:bold}}#camBox{{position:relative;width:260px;height:260px;margin:10px auto;display:none;border:3px solid #facc15;border-radius:12px;overflow:hidden}}video{{width:100%;height:100%;object-fit:cover}}#res{{color:#facc15;font-weight:bold;margin-top:12px;word-break:break-word}}</style></head>
<body><h2>🔐 Pi-Code Studio Mobile</h2><div class='card'><input type='password' id='mdp' placeholder='Mot de passe (vide si public)'>
<button class='cam' onclick='ouvrirCam()'>📷 Ouvrir Viseur Caméra Direct</button>
<div id='camBox'><video id='vid' autoplay playsinline></video></div>
<button class='gen' id='btnSnap' style='display:none' onclick='capturerCam()'>🎯 Scanner le Cadre</button>
<button class='mic' onclick='ecouterMic()'>🎙️ Écouter la Mélodie (Micro)</button>
<div id='res'>Prêt : aligne le carré dans le viseur jaune</div>
<hr style='border-color:#334155'>
<textarea id='msgIn' rows='2' maxlength='500' placeholder='Créer un code (texte ou lien web)'></textarea><button class='gen' onclick='chiffrerMobile()'>✨ Générer Pi-Code</button>
<canvas id='cvOut' style='display:none;margin:10px auto;max-width:100%;border-radius:8px'></canvas><a id='dlLink' download='Mon_PiCode.png' style='display:none'>💾 Enregistrer PNG</a></div>
<canvas id='cv' style='display:none'></canvas><script>{js_core}
async function ouvrirCam(){{try{{const s=await navigator.mediaDevices.getUserMedia({{video:{{facingMode:'environment'}}}});document.getElementById('vid').srcObject=s;document.getElementById('camBox').style.display='block';document.getElementById('btnSnap').style.display='block';}}catch(e){{document.getElementById('res').innerText='⚠️ Caméra bloquée en HTTP : utilise Chrome ou autorise le site.';}}}}
async function analyserCanvas(cv){{const ctx=cv.getContext('2d'),w=cv.width,h=cv.height,d=ctx.getImageData(0,0,w,h).data;const px=(r,c,s)=>{{const cx=Math.floor((c+0.5)*w/s),cy=Math.floor((r+0.5)*h/s),i=(cy*w+cx)*4;return {{r:d.at(i),g:d.at(i+1),b:d.at(i+2)}};}};for(let side=8;side<=32;side+=2){{const ref=[px(0,0,side),px(0,side-1,side),px(side-1,0,side),px(side-1,side-1,side)];const bits=[];for(let r=0;r<side;r++)for(let c=0;c<side;c++){{if((r===0&&c===0)||(r===0&&c===side-1)||(r===side-1&&c===0)||(r===side-1&&c===side-1))continue;const p=px(r,c,side);let best=0,minD=999999;for(let k=0;k<4;k++){{const dist=(ref.at(k).r-p.r)**2+(ref.at(k).g-p.g)**2+(ref.at(k).b-p.b)**2;if(dist<minD){{minD=dist;best=k;}}}}bits.push(best);}}const oct=[];for(let i=0;i+3<bits.length;i+=4)oct.push((bits.at(i)<<6)|(bits.at(i+1)<<4)|(bits.at(i+2)<<2)|bits.at(i+3));const msg=await dec(oct,document.getElementById('mdp').value);if(msg)return msg;}}return null;}}
async function capturerCam(){{const v=document.getElementById('vid'),cv=document.getElementById('cv');const sz=Math.min(v.videoWidth,v.videoHeight);cv.width=sz;cv.height=sz;cv.getContext('2d').drawImage(v,(v.videoWidth-sz)/2,(v.videoHeight-sz)/2,sz,sz,0,0,sz,sz);const msg=await analyserCanvas(cv);document.getElementById('res').innerText=msg?'✅ DÉCRYPTÉ : '+msg:'❌ Cadre mal aligné ou mauvais mot de passe';}}
async function ecouterMic(){{const res=document.getElementById('res');try{{const st=await navigator.mediaDevices.getUserMedia({{audio:true}});res.innerText='🎧 Écoute du bip (880Hz)... Lance le son sur le PC !';const ctx=new AudioContext(),src=ctx.createMediaStreamSource(st),an=ctx.createAnalyser();an.fftSize=4096;src.connect(an);const buf=new Float32Array(an.fftSize);let go=false,notes=[];const tm=setInterval(async()=>{{an.getFloatFrequencyData(buf);let mx=-100,ix=0;for(let i=10;i<300;i++)if(buf.at(i)>mx){{mx=buf.at(i);ix=i;}}const fq=ix*ctx.sampleRate/an.fftSize;if(!go&&Math.abs(fq-880)<35&&mx>-55){{go=true;res.innerText='🎵 Signal capté ! Décodage...';}}else if(go&&mx>-60){{let bn=0,md=999;FREQS.forEach((f,id)=>{{if(Math.abs(f-fq)<md){{md=Math.abs(f-fq);bn=id;}}}});if(md<25)notes.push(bn);if(notes.length>=40){{clearInterval(tm);st.getTracks().forEach(t=>t.stop());let v=0n;for(let i=0;i<40;i++)v=(v<<3n)|BigInt(notes.at(i));const oct=[];for(let i=14;i>=0;i--)oct.push(Number((v>>BigInt(i*8))&255n));const msg=await dec(oct,document.getElementById('mdp').value);res.innerText=msg?'✅ AUDIO DÉCRYPTÉ : '+msg:'❌ Bruit ambiant ou mauvais mot de passe';}}}},110);}}catch(e){{res.innerText='⚠️ Micro bloqué en HTTP sur ce navigateur.';}}}}
</script></body></html>"""
    with open(chemin_html, "w", encoding="utf-8") as f: f.write(html)
    return chemin_html
