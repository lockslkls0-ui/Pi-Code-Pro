const SCEAUX_CERTIFIES = [
    {id:'lockss', nom:'LOCKSS PRO #00', type:'lockss', img:'sceaux/lockss_pro.png'},
    {id:'v01', nom:'Vainqueur Or #01', type:'winner', img:'sceaux/v01.png'},
    {id:'v02', nom:'Vainqueur Or #02', type:'winner', img:'sceaux/v02.png'},
    {id:'v03', nom:'Vainqueur Or #03', type:'winner', img:'sceaux/v03.png'},
    {id:'v04', nom:'Vainqueur Or #04', type:'winner', img:'sceaux/v04.png'},
    {id:'v05', nom:'Vainqueur Or #05', type:'winner', img:'sceaux/v05.png'},
    {id:'ed06', nom:'Edition Limitee #06', type:'limited', img:'sceaux/ed06.png'},
    {id:'ed07', nom:'Edition Limitee #07', type:'limited', img:'sceaux/ed07.png'},
    {id:'ed08', nom:'Edition Limitee #08', type:'limited', img:'sceaux/ed08.png'},
    {id:'ed09', nom:'Edition Limitee #09', type:'limited', img:'sceaux/ed09.png'},
    {id:'ed10', nom:'Edition Limitee #10', type:'limited', img:'sceaux/ed10.png'},
    {id:'ed11', nom:'Edition Limitee #11', type:'limited', img:'sceaux/ed11.png'},
    {id:'ed12', nom:'Edition Limitee #12', type:'limited', img:'sceaux/ed12.png'},
    {id:'ed13', nom:'Edition Limitee #13', type:'limited', img:'sceaux/ed13.png'},
    {id:'ed14', nom:'Edition Limitee #14', type:'limited', img:'sceaux/ed14.png'},
    {id:'ed15', nom:'Edition Limitee #15', type:'limited', img:'sceaux/ed15.png'}
];
async function getMonPubId() {
    let pid = localStorage.getItem('picode_pub_id');
    if (!pid) { pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2,'0')).join('').toUpperCase(); localStorage.setItem('picode_pub_id', pid); }
    return pid;
}
async function calcCertifCode(edId) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(LOCKSS_SEAL + '*CERT*' + edId));
    return 'LOCKSS-' + edId.toUpperCase() + '-' + Array.from(new Uint8Array(buf)).slice(0,4).map(b => b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
async function genererCodeVente() {
    const code = await calcCertifCode(document.getElementById('selEdAdmin').value);
    document.getElementById('outCodeVente').innerText = 'Code certificat : ' + code;
}
async function activerCodeCertif() {
    const val = document.getElementById('codeCertifIn').value.trim().toUpperCase();
    for (const it of SCEAUX_CERTIFIES.filter(x => x.type === 'limited')) {
        if (val === await calcCertifCode(it.id)) {
            const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
            if (!ow.includes(it.id)) ow.push(it.id);
            localStorage.setItem('picode_editions', JSON.stringify(ow)); localStorage.setItem('picode_avatar', it.id);
            alert('Sceau Edition Limitee active : ' + it.nom); majPasseport(); ouvrirProfil(); return;
        }
    }
    alert('Code certificat invalide.');
}
window._livePeers = {}; window._targetPeer = null;
async function exporterCarteContact() {
    const p = (localStorage.getItem('picode_pseudo') || 'Anonyme').trim();
    const st = JSON.parse(localStorage.getItem('picode_stats') || '{"gen":0,"lvl":[]}');
    const card = { type:'PICODE_CONTACT', user:p, pubId:await getMonPubId(), lvl:st.lvl.length, omega:st.lvl.includes(5), avatar:localStorage.getItem('picode_avatar')||'' };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(card)], {type:'application/json'}));
    a.download = 'Contact_' + p + '.picode'; document.body.appendChild(a); a.click(); document.body.removeChild(a);
}
function importerCarteContact(ev) {
    const f = ev.target.files.item(0); if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
        try {
            const c = JSON.parse(rd.result); if (c.type !== 'PICODE_CONTACT' || !c.pubId) throw new Error();
            const bk = JSON.parse(localStorage.getItem('picode_contacts') || '{}'); bk[c.pubId] = c;
            localStorage.setItem('picode_contacts', JSON.stringify(bk)); rendreListeJoueurs();
            alert('Contact ajoute sous sa banniere : ' + c.user);
        } catch(e) { alert('Carte contact invalide.'); }
    };
    rd.readAsText(f); ev.target.value = '';
}
function selectionnerCible(pubId, user) {
    window._targetPeer = { pubId, user };
    document.getElementById('cibleBox').style.display = 'flex';
    document.getElementById('cibleNom').innerText = '🎯 Cible : ' + user + ' (#' + pubId.slice(0,6) + ')';
}
function effacerCible() {
    window._targetPeer = null; document.getElementById('cibleBox').style.display = 'none';
    const b = document.getElementById('btnSendLive'); if (b) b.style.display = 'none';
}
function rendreListeJoueurs() {
    const box = document.getElementById('listeJoueurs'); if (!box) return;
    const bk = JSON.parse(localStorage.getItem('picode_contacts') || '{}'), now = Date.now(), mg = Object.assign({}, bk);
    Object.keys(window._livePeers).forEach(k => { if (now - window._livePeers[k].ts < 45000) mg[k] = Object.assign({}, window._livePeers[k], {online:true}); });
    const ks = Object.keys(mg);
    if (!ks.length) { box.innerHTML = '<span style="color:#94a3b8">Aucun joueur (importer un contact ou activer Radar Live).</span>'; return; }
    box.innerHTML = ks.map(k => {
        const u = mg[k], bg = u.omega ? '🏆 OMEGA' : 'Defis ' + (u.lvl||0) + '/5', dt = u.online ? '🟢' : '⚪';
        return `<div onclick="selectionnerCible('${u.pubId}','${u.user.replace(/'/g,'')}')" style="background:#1e293b;border:1px solid ${u.omega?'#facc15':'#334155'};border-radius:8px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;cursor:pointer"><span>${dt} <b>${u.user}</b> <small style="color:#94a3b8">#${u.pubId.slice(0,6)}</small></span><span style="background:#0f172a;color:#38bdf8;padding:2px 6px;border-radius:6px;font-size:10px;font-weight:bold">${bg} 🎯</span></div>`;
    }).join('');
}
window._inboxList = [];
function getCanalRadar() {
    const raw = (document.getElementById('salonPriveIn')?.value || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return raw ? 'picode_pro/salon_' + raw : 'picode_pro/world_v1';
}
function changerSalonPrive() {
    window._livePeers = {};
    if (window._mqttClient) { try { window._mqttClient.end(); } catch(e){} window._mqttClient = null; }
    initRadarHybride();
}
function majStatutReseau() {
    const res = document.getElementById('res');
    if (!res || res.innerText.startsWith('✅') || res.innerText.startsWith('❌') || res.innerText.startsWith('⏳')) return;
    const on = localStorage.getItem('picode_radar') !== 'off';
    if (!navigator.onLine) {
        res.innerText = '🟠 Hors-ligne : mode survie autonome actif';
    } else if (on && window._mqttClient && window._mqttClient.connected) {
        const sal = (document.getElementById('salonPriveIn')?.value || '').trim();
        res.innerText = sal ? '🟢 En ligne : Salon Prive [' + sal + '] connecte' : '🟢 En ligne : Radar Mondial connecte';
    } else if (on) {
        res.innerText = '🟡 Connexion au Radar Live en cours...';
    } else {
        res.innerText = '🔵 En ligne : pret (Radar Live en pause)';
    }
}
window.addEventListener('online', () => { majStatutReseau(); initRadarHybride(); });
window.addEventListener('offline', majStatutReseau);
function basculerRadar() {
    localStorage.setItem('picode_radar', localStorage.getItem('picode_radar') !== 'off' ? 'off' : 'on');
    initRadarHybride();
}
async function publierPresenceLive() {
    if (!window._mqttClient || !window._mqttClient.connected) return;
    const p = (localStorage.getItem('picode_pseudo') || 'Anonyme').trim();
    const st = JSON.parse(localStorage.getItem('picode_stats') || '{"gen":0,"lvl":[]}');
    const pubId = await getMonPubId();
    window._mqttClient.publish(getCanalRadar() + '/presence/' + pubId, JSON.stringify({user:p, pubId, lvl:st.lvl.length, omega:st.lvl.includes(5), ts:Date.now()}));
}
async function envoyerLiveCible() {
    if (!window._targetPeer || !window._mqttClient || !window._mqttClient.connected || !window._lastWav) return;
    const u8 = new Uint8Array(await window._lastWav.arrayBuffer()), b64 = btoa(String.fromCharCode(...u8));
    const from = (localStorage.getItem('picode_pseudo') || 'Anonyme').trim();
    const fromId = await getMonPubId();
    window._mqttClient.publish(getCanalRadar() + '/inbox/' + window._targetPeer.pubId, JSON.stringify({from, fromId, wavB64:b64}));
    document.getElementById('res').innerText = '⚡ Pi-Code envoye en direct a ' + window._targetPeer.user + ' !';
}
function rendreInboxLive() {
    const box = document.getElementById('inboxLive'); if (!box) return;
    if (!window._inboxList.length) { box.innerHTML = ''; return; }
    const header = `<div style="display:flex;justify-content:space-between;align-items:center;margin:6px 0 4px 0;font-size:11px;color:#fda4af"><span>📩 <b>Boite de reception (${window._inboxList.length})</b></span><button type="button" onclick="viderInboxLive()" style="width:auto;margin:0;padding:2px 6px;background:#334155;color:#cbd5e1;font-size:10px">Tout effacer</button></div>`;
    const items = window._inboxList.map((m, idx) => {
        const repBtn = m.fromId ? `<button type="button" onclick="selectionnerCible('${m.fromId}','${m.from.replace(/'/g,'')}')" style="width:auto;display:inline;padding:3px 7px;margin:0 0 0 4px;background:#8b5cf6;color:#fff;font-size:10px">Repondre</button>` : '';
        return `<div style="background:#31102f;border:1px solid #f43f5e;border-radius:8px;padding:6px;margin-bottom:4px;font-size:11px;color:#fda4af;display:flex;justify-content:space-between;align-items:center"><span><b>${m.from}</b> <small style="color:#cbd5e1">(${m.heure})</small></span><span><button type="button" onclick="lireInboxLive(${idx})" style="width:auto;display:inline;padding:3px 8px;margin:0;background:#facc15;color:#0f172a;font-weight:bold;font-size:10px">Decoder</button>${repBtn}</span></div>`;
    }).join('');
    box.innerHTML = header + items;
}
function viderInboxLive() { window._inboxList = []; rendreInboxLive(); }
async function initRadarHybride() {
    const on = localStorage.getItem('picode_radar') !== 'off', btn = document.getElementById('btnRadarToggle');
    if (btn) { btn.innerText = on ? 'Radar : ON' : 'Radar : OFF'; btn.style.background = on ? '#22c55e' : '#64748b'; }
    rendreListeJoueurs(); majStatutReseau();
    if (!on) { if (window._mqttClient) { try { window._mqttClient.end(); } catch(e){} window._mqttClient = null; } majStatutReseau(); return; }
    if (typeof mqtt === 'undefined') { setTimeout(initRadarHybride, 1500); return; }
    if (window._mqttClient && window._mqttClient.connected) return;
    const myPub = await getMonPubId(), canal = getCanalRadar(), cl = mqtt.connect('wss://broker.emqx.io:8084/mqtt', {clientId:'picode_' + myPub + '_' + Math.floor(Math.random()*999)});
    window._mqttClient = cl;
    cl.on('connect', () => { cl.subscribe(canal + '/presence/+'); cl.subscribe(canal + '/inbox/' + myPub); publierPresenceLive(); majStatutReseau(); });
    cl.on('close', majStatutReseau);
    cl.on('offline', majStatutReseau);
    cl.on('message', (tp, mg) => {
        try {
            const d = JSON.parse(mg.toString());
            if (tp.includes('/presence/')) { window._livePeers[d.pubId] = Object.assign(d, {ts:Date.now()}); rendreListeJoueurs(); }
            else if (tp.includes('/inbox/') && d.wavB64) {
                const heure = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
window._inboxList.unshift({from: d.from || 'Inconnu', fromId: d.fromId || '', wavB64: d.wavB64, heure});
if (window._inboxList.length > 10) window._inboxList.pop();
rendreInboxLive();
}
} catch(e) {}
});
if (!window._radarTimer) window._radarTimer = setInterval(() => { if (localStorage.getItem('picode_radar') !== 'off') { publierPresenceLive(); rendreListeJoueurs(); majStatutReseau(); } }, 15000);
}
async function lireInboxLive(idx = 0) {
const item = window._inboxList[idx]; if (!item) return;
document.getElementById('res').innerText = '⏳ Decodage du message de ' + item.from + '...';
const bin = atob(item.wavB64), u8 = new Uint8Array(bin.length);
for (let i=0; i<bin.length; i++) u8[i] = bin.charCodeAt(i);
const buf = await (new (window.AudioContext || window.webkitAudioContext)()).decodeAudioData(u8.buffer);
await afficherMsg(await decoderWavBuffer(buf));
}
setTimeout(initRadarHybride, 600);
