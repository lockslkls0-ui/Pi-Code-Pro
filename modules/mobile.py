import os, shutil

def generer_app_telephone():
    chemin_html = os.path.expanduser("~/Bureau/PiCode_Mobile.html")
    js_core = """
window.onerror = function(m) { document.getElementById('res').innerText = 'Erreur: ' + m; };
const COLS = Array.of("#0f172a", "#06b6d4", "#f43f5e", "#facc15");
const FREQS = Array.of(261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25);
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
    const keyMat = await crypto.subtle.importKey("raw", enc, "PBKDF2", false, Array.of("deriveBits"));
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
function afficherMsg(msg) {
    const res = document.getElementById('res');
    if (!msg) { res.innerText = '❌ Code illisible ou mot de passe incorrect'; return; }
    res.innerHTML = msg.startsWith('http') ? '✅ LIEN : <a href="' + msg + '" target="_blank">' + msg + '</a>' : '✅ DÉCRYPTÉ : ' + msg;
}
function jouerNotes(oct) {
    try {
        const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC();
        const tone = (f, t0, dur) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.28, t0); g.gain.exponentialRampToValueAtTime(0.001, t0+dur); o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0+dur); };
        tone(880, ac.currentTime, 0.24);
        let v = 0n; oct.slice(0, 15).forEach(b => v = (v << 8n) | BigInt(b));
        for (let i = 0; i < 40; i++) tone(FREQS.at(Number((v >> BigInt((39-i)*3)) & 7n)), ac.currentTime + 0.26 + i*0.11, 0.10);
    } catch(e) {}
}
async function chiffrerMobile() {
    const res = document.getElementById('res'), msg = document.getElementById('msgIn').value;
    if (!msg) { res.innerText = '⚠️ Entre un message d abord !'; return; }
    res.innerText = '⏳ Calcul Pi en cours...';
    const raw = new TextEncoder().encode(msg).slice(0, 500), ln = raw.length;
    const clair = new Uint8Array(ln + 3); clair.set(Uint8Array.of(ln >> 8, ln & 255), 0); clair.set(raw, 2);
    let s = 0; for (let i = 0; i < ln; i++) s = (s + raw.at(i)) % 256; clair.set(Uint8Array.of(s), ln + 2);
    const fl = await getFlux(document.getElementById('mdp').value, clair.length);
    const oct = Array.from(clair, (b, i) => b ^ fl.at(i));
    const bits = new Array(); oct.forEach(b => Array.of(6,4,2,0).forEach(sh => bits.push((b>>sh)&3)));
    let side = 8; while (side*side - 4 < bits.length) side += 2;
    while (bits.length < side*side - 4) bits.push(0);
    const cv = document.getElementById('cvOut'); cv.width = side*30 + 60; cv.height = cv.width; cv.style.display = 'block';
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) {
        let idx = (r===0&&c===0)?0:(r===0&&c===side-1)?1:(r===side-1&&c===0)?2:(r===side-1&&c===side-1)?3:bits.shift();
        ctx.fillStyle = COLS.at(idx); ctx.fillRect(30 + c*30, 30 + r*30, 30, 30);
    }
    const dl = document.getElementById('dlLink'); dl.href = cv.toDataURL('image/png'); dl.style.display = 'block';
    jouerNotes(oct); res.innerText = '✅ Pi-Code cree (' + side + 'x' + side + ') + Melodie jouee !';
}
async function ouvrirCam() {
    const res = document.getElementById('res');
    try { const s = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}); document.getElementById('vid').srcObject = s; document.getElementById('camBox').style.display = 'block'; document.getElementById('btnSnap').style.display = 'block'; res.innerText = '📷 Place le carré dans le cadre jaune'; } catch(e) { res.innerText = '⚠️ Caméra : ' + e.message; }
}
async function analyserCanvas(cv) {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, d = ctx.getImageData(0,0,W,H).data;
    let x0=W, y0=H, x1=0, y1=0;
    for (let y=0; y<H; y+=2) for (let x=0; x<W; x+=2) { const i=(y*W+x)*4; if (Math.min(d.at(i),d.at(i+1),d.at(i+2))<225) { if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }
    if (x1<=x0 || y1<=y0) { x0=0; y0=0; x1=W; y1=H; }
    const w=x1-x0, h=y1-y0, px=(r,c,s)=>{ const cx=Math.floor(x0+(c+0.5)*w/s), cy=Math.floor(y0+(r+0.5)*h/s), i=(cy*W+cx)*4; return {r:d.at(i),g:d.at(i+1),b:d.at(i+2)}; };
    for (let side=8; side<=32; side+=2) {
        const ref = Array.of(px(0,0,side), px(0,side-1,side), px(side-1,0,side), px(side-1,side-1,side)), bits = new Array();
        for (let r=0; r<side; r++) for (let c=0; c<side; c++) {
            if ((r===0&&c===0)||(r===0&&c===side-1)||(r===side-1&&c===0)||(r===side-1&&c===side-1)) continue;
            const p = px(r,c,side); let best=0, minD=999999;
            for (let k=0; k<4; k++) { const dist=(ref.at(k).r-p.r)**2+(ref.at(k).g-p.g)**2+(ref.at(k).b-p.b)**2; if(dist<minD){minD=dist;best=k;} }
            bits.push(best);
        }
        const oct = new Array(); for (let i=0; i+3<bits.length; i+=4) oct.push((bits.at(i)<<6)|(bits.at(i+1)<<4)|(bits.at(i+2)<<2)|bits.at(i+3));
        const msg = await dec(oct, document.getElementById('mdp').value); if (msg) return msg;
    }
    return null;
}
async function capturerCam() { const v=document.getElementById('vid'), cv=document.getElementById('cv'), sz=Math.min(v.videoWidth,v.videoHeight); cv.width=sz; cv.height=sz; cv.getContext('2d').drawImage(v,(v.videoWidth-sz)/2,(v.videoHeight-sz)/2,sz,sz,0,0,sz,sz); afficherMsg(await analyserCanvas(cv)); }
async function decoderWavBuffer(bufAudio) {
    const sr = bufAudio.sampleRate, ch = bufAudio.getChannelData(0), pSync = Math.floor(sr*0.25), pNote = Math.floor(sr*0.11), notes = new Array();
    for (let i=0; i<40; i++) {
        const deb = pSync + i*pNote + Math.floor(pNote*0.2), fin = pSync + (i+1)*pNote - Math.floor(pNote*0.2), N = fin - deb;
        if (fin >= ch.length) break;
        let bestN = 0, maxMag = -1;
        for (let fIdx=0; fIdx<8; fIdx++) {
            const w = 2 * Math.PI * FREQS.at(fIdx) / sr; let re=0, im=0;
            for (let n=0; n<N; n++) { re += ch.at(deb+n)*Math.cos(w*n); im -= ch.at(deb+n)*Math.sin(w*n); }
            const mag = re*re + im*im; if (mag > maxMag) { maxMag = mag; bestN = fIdx; }
        }
        notes.push(bestN);
    }
    if (notes.length < 40) return null;
    let v = 0n; for (let i=0; i<40; i++) v = (v << 3n) | BigInt(notes.at(i));
    const oct = new Array(); for (let i=14; i>=0; i--) oct.push(Number((v >> BigInt(i*8)) & 255n));
    return await dec(oct, document.getElementById('mdp').value);
}
async function ecouterMic() {
    const res = document.getElementById('res');
    try { const st = await navigator.mediaDevices.getUserMedia({audio:true}); res.innerText = '🎧 Écoute du bip (880Hz)...'; const AC = window.AudioContext || window.webkitAudioContext; const ctx = new AC(), src = ctx.createMediaStreamSource(st), an = ctx.createAnalyser(); an.fftSize = 4096; src.connect(an); const buf = new Float32Array(an.fftSize); let go=false, notes=new Array(); const tm = setInterval(async()=>{ an.getFloatFrequencyData(buf); let mx=-100, ix=0; for(let i=10;i<300;i++) if(buf.at(i)>mx){mx=buf.at(i);ix=i;} const fq=ix*ctx.sampleRate/an.fftSize; if(!go && Math.abs(fq-880)<35 && mx>-55){go=true; res.innerText='🎵 Signal capté !';} else if(go && mx>-60){ let bn=0, md=999; FREQS.forEach((f,id)=>{if(Math.abs(f-fq)<md){md=Math.abs(f-fq);bn=id;}}); if(md<25) notes.push(bn); if(notes.length>=40){ clearInterval(tm); st.getTracks().forEach(t=>t.stop()); let v=0n; for(let i=0;i<40;i++) v=(v<<3n)|BigInt(notes.at(i)); const oct=new Array(); for(let i=14;i>=0;i--) oct.push(Number((v>>BigInt(i*8))&255n)); afficherMsg(await dec(oct, document.getElementById('mdp').value)); } } }, 110); } catch(e) { res.innerText = '⚠️ Micro : ' + e.message; }
}"""
    html = f"""<!DOCTYPE html><html lang='fr'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Pi-Code Mobile PRO</title>
body{{font-family:sans-serif;background:#0f172a;color:#f8fafc;text-align:center;padding:14px}}.card{{background:#1e293b;border-radius:16px;padding:16px;max-width:440px;margin:auto}}input,textarea,button,label,a{{display:block;width:92%;padding:12px;margin:8px auto;border-radius:10px;border:none;font-size:15px;box-sizing:border-box;text-decoration:none}}input,textarea{{background:#334155;color:#fff}}button.gen{{background:#facc15;color:#0f172a;font-weight:bold}}button.cam,label{{background:#06b6d4;color:#0f172a;font-weight:bold}}button.mic,label.aud{{background:#f43f5e;color:#fff;font-weight:bold}}a{{background:#22c55e;color:#0f172a;font-weight:bold}}#camBox{{position:relative;width:260px;height:260px;margin:10px auto;display:none;border:3px solid #facc15;border-radius:12px;overflow:hidden}}video{{width:100%;height:100%;object-fit:cover}}#res{{color:#facc15;font-weight:bold;margin-top:12px;word-break:break-word}}
🔐 Pi-Code Studio Mobile
📷 Scanner Caméra Direct

🎯 Capturer & Décrypter
🖼️ Importer Image Pi-Code (.png)
🎵 Importer Audio Pi-Code (.wav)
🎙️ Écouter Mélodie au Micro
Prêt : choisis une action

✨ Générer Pi-Code + Son
💾 Enregistrer PNG
<script>{js_core}
document.getElementById('fileImg').onchange=function(e){{const f=e.target.files.item(0);if(!f)return;const im=new Image();im.onload=async function(){{const cv=document.getElementById('cv');cv.width=im.width;cv.height=im.height;cv.getContext('2d').drawImage(im,0,0);afficherMsg(await analyserCanvas(cv));}};im.src=URL.createObjectURL(f);}};
    document.getElementById('fileAud').onchange=async function(e){{const f=e.target.files.item(0);if(!f)return;document.getElementById('res').innerText='⏳ Décodage du fichier audio...';const AC=window.AudioContext||window.webkitAudioContext;const ctx=new AC();const buf=await ctx.decodeAudioData(await f.arrayBuffer());afficherMsg(await decoderWavBuffer(buf));}};
    </script></body></html>"""
    with open(chemin_html, "w", encoding="utf-8") as f: f.write(html)
    docs_html = os.path.expanduser("~/pi_lab/docs/index.html")
    if os.path.isdir(os.path.dirname(docs_html)): shutil.copy2(chemin_html, docs_html)
    return chemin_html
