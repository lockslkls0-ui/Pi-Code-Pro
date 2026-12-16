
async function signerEnveloppeInbox(pkt, destId) {
    try {
        const { privKey, pubB64 } = await getCessionKeyPair();
        const idPubJwk = JSON.parse(new TextDecoder().decode(b64uToU8(pubB64)));
        const mTs = Date.now();
        const core = String(pkt.ct || pkt.wavB64 || pkt.texte || pkt.imgUrl || pkt.fileUrl || '');
        const msg = new TextEncoder().encode('PICODE_MSG::' + pkt.fromId + '::' + destId + '::' + mTs + '::' + core.slice(0, 128));
        const mSig = u8ToB64u(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privKey, msg)));
        return Object.assign({}, pkt, { idPubJwk, mTs, mSig });
    } catch(e) { return pkt; }
}
async function verifierEnveloppeInbox(d, myPub) {
    const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
    const knownJwk = seen[d.fromId]?.idPubJwk || null;
    if (!d.idPubJwk || !d.mSig || !d.mTs) return knownJwk ? 'FORGED' : 'UNVERIFIED';
    if (Math.abs(Date.now() - d.mTs) > 604800000) return 'FORGED';
    if (knownJwk && (knownJwk.x !== d.idPubJwk.x || knownJwk.y !== d.idPubJwk.y)) return 'FORGED';
    try {
        const vk = await crypto.subtle.importKey('jwk', d.idPubJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        const core = String(d.ct || d.wavB64 || d.texte || d.imgUrl || d.fileUrl || '');
        const msg = new TextEncoder().encode('PICODE_MSG::' + d.fromId + '::' + myPub + '::' + d.mTs + '::' + core.slice(0, 128));
        const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, b64uToU8(d.mSig), msg);
        if (!ok) return 'FORGED';
        if (!knownJwk && seen[d.fromId]) { seen[d.fromId].idPubJwk = d.idPubJwk; localStorage.setItem('picode_seen_peers', JSON.stringify(seen)); }
        return 'VERIFIED';
    } catch(e) { return 'FORGED'; }
}


async function getEcdhKeyPair() {
    let raw = localStorage.getItem('picode_user_ecdh_v1');
    if (!raw) {
        const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
        const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
        raw = JSON.stringify(jwk);
        localStorage.setItem('picode_user_ecdh_v1', raw);
    }
    const privJwk = JSON.parse(raw);
    const pubJwk = { kty: 'EC', crv: 'P-256', x: privJwk.x, y: privJwk.y, ext: true };
    const privKey = await crypto.subtle.importKey('jwk', privJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    return { privKey, pubJwk };
}
async function e2eEncryptObj(obj, peerPubJwk) {
    if (!peerPubJwk || peerPubJwk.kty !== 'EC') return null;
    try {
        const { privKey, pubJwk } = await getEcdhKeyPair();
        const peerKey = await crypto.subtle.importKey('jwk', peerPubJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        const aesKey = await crypto.subtle.deriveKey({ name: 'ECDH', public: peerKey }, privKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, new TextEncoder().encode(JSON.stringify(obj))));
        return { e2e: true, senderPub: pubJwk, iv: u8ToB64u(iv), ct: u8ToB64u(ct) };
    } catch(e) { return null; }
}
async function e2eDecryptObj(env) {
    if (!env || !env.e2e || !env.senderPub || !env.iv || !env.ct) return null;
    try {
        const { privKey } = await getEcdhKeyPair();
        const senderKey = await crypto.subtle.importKey('jwk', env.senderPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        const aesKey = await crypto.subtle.deriveKey({ name: 'ECDH', public: senderKey }, privKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64uToU8(env.iv) }, aesKey, b64uToU8(env.ct));
        return JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
    } catch(e) { return null; }
}
function getPeerEcdhPub(destId) {
    const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
    return (window._livePeers?.[destId]?.ecdhPub) || (seen[destId]?.ecdhPub) || null;
}
async function verifierCertifUnique11(d) {
    if (!d || !d.id || !d.user || !d.pubId || !d.ts || !d.pubJwk || !d.sig) return false;
    try {
        const pub = await crypto.subtle.importKey('jwk', d.pubJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        const msg = new TextEncoder().encode('PICODE_UNIQUE_1_1::' + d.id + '::' + d.pubId + '::' + d.ts);
        return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64uToU8(d.sig), msg);
    } catch(e) { return false; }
}

function escHtml(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
window._threads = JSON.parse(localStorage.getItem('picode_threads_v1') || '{}');
window._livePeers = window._livePeers || {};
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
,
    {id:'lag01', nom:'Lagon Pacifique #01 (Recif)', type:'limited', img:'sceaux/lag01.png'},
    {id:'lag02', nom:'Lagon Pacifique #02 (Corail)', type:'limited', img:'sceaux/lag02.png'},
    {id:'lag03', nom:'Lagon Pacifique #03 (Abysse)', type:'limited', img:'sceaux/lag03.png'},
    {id:'phi01', nom:'Constante Phi #01 (Nombre d Or)', type:'limited', img:'sceaux/phi01.png'},
    {id:'phi02', nom:'Constante Euler #02 (e)', type:'limited', img:'sceaux/phi02.png'},
    {id:'phi03', nom:'Algorithme BBP #03 (Pi)', type:'limited', img:'sceaux/phi03.png'},
    {id:'gen01', nom:'Fondateur Genese #01/04', type:'limited', img:'sceaux/gen01.png'},
    {id:'gen02', nom:'Fondateur Genese #02/04', type:'limited', img:'sceaux/gen02.png'},
    {id:'gen03', nom:'Fondateur Genese #03/04', type:'limited', img:'sceaux/gen03.png'},
    {id:'gen04', nom:'Fondateur Genese #04/04 (Ultime)', type:'limited', img:'sceaux/gen04.png'}];
async function getMonPubId() {
    const ps = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase();
    const ah = localStorage.getItem('picode_acc_hash') || '';
    if (ps && ah && window.crypto && crypto.subtle) {
        try {
            const norm = ps.startsWith('lockslks') ? 'lockss' : ps;
            const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('PICODE_ACC::' + norm + ':' + ah));
            return (window._myPubId = Array.from(new Uint8Array(buf)).slice(0,8).map(b => b.toString(16).padStart(2,'0')).join('').toUpperCase());
        } catch(e) {}
    }
    if (ps && ah) {
        let h = 2166136261; const s = ps + ':' + ah;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (window._myPubId = ((h >>> 0).toString(16).padStart(8, '0') + 'A1B2C3D4').slice(0, 16).toUpperCase());
    }
    let pid = localStorage.getItem('picode_pub_id');
    if (!pid) {
        pid = Array.from({length: 16}, () => Math.floor(Math.random()*16).toString(16)).join('').toUpperCase();
        localStorage.setItem('picode_pub_id', pid);
    }
    return pid;
}
const LOCKSS_ECDSA_PUB_JWK = {"kty":"EC","crv":"P-256","x":"m3QWdVxIihdA2Cn6f4w4OkfaYQ3D1yZr0TlXYwXVHRw","y":"tD32RxWZDkTJIMNH8-ofEUeDxl_VkVG1oTg1ir8lWxM","ext":true};
function b64uToU8(s) {
    const pad = s + '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function u8ToB64u(u8) {
    let bin = ''; u8.forEach(b => bin += String.fromCharCode(b));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function calcCertifCodeLegacy(edId, ownerPrefix) {
    const cleanId = (ownerPrefix || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
    const seed = cleanId ? (LOCKSS_SEAL + '*CERT_NOM*' + edId + '*' + cleanId) : (LOCKSS_SEAL + '*CERT*' + edId);
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
    const sig = Array.from(new Uint8Array(buf)).slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return cleanId ? ('LOCKSS-' + edId.toUpperCase() + '-' + cleanId + '-' + sig) : ('LOCKSS-' + edId.toUpperCase() + '-' + sig);
}
async function signerCertifEcdsa(edId, ownerPrefix) {
    const rawJwk = localStorage.getItem('picode_lockss_ecdsa_priv');
    if (!rawJwk) return null;
    const jwk = JSON.parse(rawJwk);
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const cleanId = (ownerPrefix || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6) || 'UNIV';
    const msg = new TextEncoder().encode('PICODE_CERT_ECDSA::' + edId.toUpperCase() + '::' + cleanId);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, msg));
    return 'LOCKSS-' + edId.toUpperCase() + '-' + cleanId + '-' + u8ToB64u(sig);
}
async function verifierCertifEcdsa(token, edId, myPrefix) {
    const parts = (token || '').trim().split('-');
    if (parts.length !== 4 || parts[0] !== 'LOCKSS' || parts[1] !== edId.toUpperCase()) return false;
    const target = parts[2];
    if (target !== 'UNIV' && target !== myPrefix) return false;
    try {
        const pub = await crypto.subtle.importKey('jwk', LOCKSS_ECDSA_PUB_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        const msg = new TextEncoder().encode('PICODE_CERT_ECDSA::' + edId.toUpperCase() + '::' + target);
        return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64uToU8(parts[3]), msg);
    } catch(e) { return false; }
}
function importerClePriveeLockss() {
    const raw = prompt('Colle le contenu JSON de LOCKSS_PRIVATE_ECDSA_JWK.json :') || '';
    try {
        const obj = JSON.parse(raw);
        if (obj.kty !== 'EC' || !obj.d) throw new Error();
        localStorage.setItem('picode_lockss_ecdsa_priv', JSON.stringify(obj));
        alert('🔑 Cle privee ECDSA P-256 enregistree sur cet appareil LOCKSS !');
    } catch(e) { alert('❌ Cle JWK invalide.'); }
}
async function genererCodeVente() {
    const ed = document.getElementById('selEdAdmin').value;
    const ownerIn = document.getElementById('idAcheteurAdmin')?.value || '';
    const code = await signerCertifEcdsa(ed, ownerIn);
    if (!code) {
        document.getElementById('outCodeVente').innerHTML = '⚠️ Cle privee ECDSA absente de ce navigateur. <button type="button" onclick="importerClePriveeLockss()" style="width:auto;display:inline;padding:3px 7px;background:#38bdf8;color:#0f172a;font-weight:bold;font-size:10px">🔑 Importer Cle</button>';
        return;
    }
    document.getElementById('outCodeVente').innerText = 'Certificat ECDSA signe ' + (ownerIn.trim() ? '(#' + ownerIn.trim().toUpperCase().slice(0,6) + ')' : '(Universel)') + ' : ' + code;
}

async function getCessionKeyPair() {
    let raw = localStorage.getItem('picode_user_ecdsa_v1');
    if (!raw) {
        const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
        raw = JSON.stringify(jwk);
        localStorage.setItem('picode_user_ecdsa_v1', raw);
    }
    const privJwk = JSON.parse(raw);
    const pubJwk = { kty: 'EC', crv: 'P-256', x: privJwk.x, y: privJwk.y, ext: true };
    const privKey = await crypto.subtle.importKey('jwk', privJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    return { privKey, pubB64: u8ToB64u(new TextEncoder().encode(JSON.stringify(pubJwk))) };
}
async function calcActeCession(edId, fromPrefix, toPrefix) {
    const f = (fromPrefix || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
    const t = (toPrefix || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
    const { privKey, pubB64 } = await getCessionKeyPair();
    const payload = new TextEncoder().encode('PICODE_CESSION_V2::' + edId.toUpperCase() + ':' + f + '->' + t);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privKey, payload));
    return 'CESSION2-' + edId.toUpperCase() + '-' + f + '-' + t + '-' + pubB64 + '-' + u8ToB64u(sig);
}
function majSelecteurCession() {
    const sel = document.getElementById('selCessionSceau');
    if (!sel) return;
    const low = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase();
    const isCreator = low.startsWith('lock') && Boolean(localStorage.getItem('picode_acc_hash'));
    const isLockOwner = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase().startsWith('lock') && Boolean(localStorage.getItem('picode_acc_hash')); const ow = isLockOwner ? SCEAUX_CERTIFIES.filter(x => x.type === 'limited').map(x => x.id) : JSON.parse(localStorage.getItem('picode_editions') || '[]');
    const list = isCreator ? SCEAUX_CERTIFIES.filter(x => x.type === 'limited').map(x => x.id) : ow;
    sel.innerHTML = list.length
        ? list.map(id => { const it = SCEAUX_CERTIFIES.find(x => x.id === id); return '<option value="' + id + '">' + (it ? it.nom : id.toUpperCase()) + '</option>'; }).join('')
        : '<option value="">Aucun sceau cessible</option>';
}
async function genererActeCessionP2P() {
    const sel = document.getElementById('selCessionSceau');
    const toIn = document.getElementById('idCessionDest');
    const out = document.getElementById('outActeCession');
    if (!sel || !toIn || !out) return;
    const edId = sel.value;
    const toId = toIn.value.trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
    const myId = (await getMonPubId()).slice(0, 6);
    if (!edId) { out.innerText = '⚠️ Aucun sceau disponible a ceder.'; return; }
    if (toId.length !== 6 || toId === myId) { out.innerText = '⚠️ Entre un #ID destinataire valide (6 caracteres, different du tien).'; return; }
    if (!confirm('Confirmer la cession definitive de ' + edId.toUpperCase() + ' au joueur #' + toId + ' ? (Il sera retire de ta collection)')) return;
    const certsMap = JSON.parse(localStorage.getItem('picode_cert_tokens') || '{}');
    const rootCert = certsMap[edId];
    const isCreator = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase().startsWith('lock') && Boolean(localStorage.getItem('picode_acc_hash'));
    if (!rootCert && !isCreator) { out.innerText = '⚠️ Seul un sceau accompagne de son certificat d origine LOCKSS peut etre cede.'; return; }
    const effRoot = rootCert || (await signerCertifEcdsa(edId, myId));
    if (!effRoot) { out.innerText = '⚠️ Cle privee LOCKSS requise pour emettre le certificat racine.'; return; }
    const acte = (await calcActeCession(edId, myId, toId)) + '::' + effRoot;
    // Retirer le sceau de la collection du cedant
    let ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
    ow = ow.filter(x => x !== edId);
    localStorage.setItem('picode_editions', JSON.stringify(ow));
    if (localStorage.getItem('picode_avatar') === edId) localStorage.removeItem('picode_avatar');
    out.innerHTML = '📜 <b>Acte de Cession genere :</b><br><input type="text" readonly value="' + acte + '" onclick="this.select()" style="width:100%;margin-top:4px;padding:4px;font-size:10px;background:#020617;color:#22c55e;border:1px solid #22c55e;border-radius:5px">';
    if (typeof majPasseport === 'function') majPasseport(); if (typeof majSelecteurCession === 'function') majSelecteurCession();
    if (typeof publierPresenceLive === 'function') publierPresenceLive();
}

async function activerCodeCertif() {
    const rawVal = document.getElementById('codeCertifIn').value.trim();
    const pSplit = rawVal.split('-');
    const val = (pSplit.length === 4 && pSplit[0].toUpperCase() === 'LOCKSS')
        ? [pSplit[0].toUpperCase(), pSplit[1].toUpperCase(), pSplit[2].toUpperCase(), pSplit[3]].join('-')
        : rawVal.toUpperCase();
    const myPrefix = (await getMonPubId()).slice(0, 6);
    for (const it of SCEAUX_CERTIFIES.filter(x => x.type === 'limited')) {
        const okEcdsa = await verifierCertifEcdsa(val, it.id, myPrefix);
        const expectedNom = await calcCertifCodeLegacy(it.id, myPrefix);
        const expectedUniv = await calcCertifCodeLegacy(it.id, '');
        if (okEcdsa || val === expectedNom || val === expectedUniv) {
            const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
            if (!ow.includes(it.id)) ow.push(it.id);
            localStorage.setItem('picode_editions', JSON.stringify(ow));
            localStorage.setItem('picode_avatar', it.id);
            const certs = JSON.parse(localStorage.getItem('picode_cert_tokens') || '{}');
            certs[it.id] = val;
            localStorage.setItem('picode_cert_tokens', JSON.stringify(certs));
            alert('💎 Sceau Authentifie active : ' + it.nom + ' (Proprietaire #' + myPrefix + ')');
            majPasseport(); ouvrirProfil();
            if (typeof majSelecteurCession === 'function') majSelecteurCession();
            if (typeof rendreGalerieEditionsLimitees === 'function') rendreGalerieEditionsLimitees();
            if (typeof publierPresenceLive === 'function') publierPresenceLive();
            return;
        }
        if (val.startsWith('LOCKSS-' + it.id.toUpperCase() + '-') && val.split('-').length === 4) {
            const targetId = val.split('-')[2];
            if (targetId !== myPrefix && targetId !== 'UNIV') {
                alert('❌ Certificat nominatif reserve au compte #' + targetId + ' (ton ID est #' + myPrefix + ').');
                return;
            }
        }
    }
    if (rawVal.startsWith('CESSION2-') && rawVal.includes('::')) {
        const [cessPart, rootCert] = rawVal.split('::');
        const partsC = cessPart.split('-');
        if (partsC.length === 6) {
            const [, rEd, rFrom, rTo, pubB64, sigB64] = partsC;
            const rawEd = rEd.toUpperCase(), fromId = rFrom.toUpperCase(), toId = rTo.toUpperCase();
            const it = SCEAUX_CERTIFIES.find(x => x.id.toUpperCase() === rawEd && x.type === 'limited');
            if (it) {
                if (toId !== myPrefix) { alert('❌ Cet Acte de Cession est adresse au joueur #' + toId + ' (ton ID est #' + myPrefix + ').'); return; }
                const rootOk = await verifierCertifEcdsa(rootCert, it.id, fromId);
                let okSig = false;
                try {
                    const pubJwk = JSON.parse(new TextDecoder().decode(b64uToU8(pubB64)));
                    const pubKey = await crypto.subtle.importKey('jwk', pubJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
                    const payload = new TextEncoder().encode('PICODE_CESSION_V2::' + rawEd + ':' + fromId + '->' + toId);
                    okSig = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, b64uToU8(sigB64), payload);
                } catch(e) {}
                if (rootOk && okSig) {
                    const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
                    if (!ow.includes(it.id)) ow.push(it.id);
                    localStorage.setItem('picode_editions', JSON.stringify(ow));
                    localStorage.setItem('picode_avatar', it.id);
                    const prov = JSON.parse(localStorage.getItem('picode_provenance') || '{}');
                    prov[it.id] = prov[it.id] || [];
                    const dt = new Date().toLocaleDateString([], {day:'2-digit', month:'2-digit'});
                    prov[it.id].push('Cede par #' + fromId + ' le ' + dt);
                    localStorage.setItem('picode_provenance', JSON.stringify(prov));
                    const certsNew = JSON.parse(localStorage.getItem('picode_cert_tokens') || '{}');
                    certsNew[it.id] = rootCert;
                    localStorage.setItem('picode_cert_tokens', JSON.stringify(certsNew));
                    alert('📜 Acte de Cession chaine LOCKSS valide ! Tu es le nouveau proprietaire de : ' + it.nom);
                    majPasseport(); ouvrirProfil();
                    if (typeof majSelecteurCession === 'function') majSelecteurCession();
                    if (typeof rendreGalerieEditionsLimitees === 'function') rendreGalerieEditionsLimitees();
                    if (typeof publierPresenceLive === 'function') publierPresenceLive();
                    return;
                }
            }
        }
    }
    alert('❌ Code certificat invalide ou non reconnu.');
}
async function exporterCarteContact() {
    const p = (localStorage.getItem('picode_pseudo') || 'Anonyme').trim();
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash')); const st = isAuth ? JSON.parse(localStorage.getItem('picode_stats') || '{"gen":0,"lvl":[]}') : {gen:0,lvl:[]};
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
    if (document.getElementById('btnSendClair')) document.getElementById('btnSendClair').style.display = 'block'; if(document.getElementById('btnSendMedia')) document.getElementById('btnSendMedia').style.display = 'block';
    window._activeThread = pubId;
    if (typeof rendreInboxLive === 'function') rendreInboxLive();
    const isAnon = (user || '').toLowerCase() === 'anonyme';
    document.getElementById('cibleNom').innerText = isAnon ? '🎯 Cible : Anonyme (Furtif)' : '🎯 Cible : ' + user + ' (#' + pubId.slice(0,6) + ')';
}
function effacerCible() {
    window._targetPeer = null;
    document.getElementById('cibleBox').style.display = 'none';
    const b = document.getElementById('btnSendLive'); if (b) b.style.display = 'none';
    const bc = document.getElementById('btnSendClair'); if (bc) bc.style.display = 'none'; const bm = document.getElementById('btnSendMedia'); if (bm) bm.style.display = 'none';
}
function getBlasonObj(u) {
    const myPseudo = (localStorage.getItem('picode_pseudo') || '').trim();
    const isMe = (myPseudo && u.user === myPseudo) || (u.pubId === window._myPubId);
    if (isMe && window._monBlasonData) return window._monBlasonData;
    if (u.blason && u.blason.t && u.blason.v) return u.blason;
    // Repli deterministe 6x6 si le joueur n'a pas encore envoye son blason
    let h = 2166136261;
    const pid = u.pubId || '000000';
    for (let i = 0; i < pid.length; i++) { h ^= pid.charCodeAt(i); h = Math.imul(h, 16777619); }
    const g = [];
    for (let r = 0; r < 6; r++) {
        const row = [];
        for (let c = 0; c < 3; c++) { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; row.push(h & 3); }
        g.push(...row, row[2], row[1], row[0]);
    }
    return { t: 'grid', v: g };
}
function htmlBlasonExact(u, sizePx, extraStyle, onClickAttr) {
    const b = getBlasonObj(u);
    const id = 'avCv_' + Math.random().toString(36).slice(2, 9);
    if (b.t === 'img' && /^(sceaux\/[a-z0-9_.-]+\.png|data:image\/)/i.test(String(b.v || ''))) {
        return '<img src="' + escHtml(b.v) + '" ' + (onClickAttr || '') + ' style="width:' + sizePx + 'px;height:' + sizePx + 'px;object-fit:cover;image-rendering:pixelated;' + extraStyle + '">';
    }
    setTimeout(() => {
        const cv = document.getElementById(id);
        if (cv && typeof dessinerGrille6x6 === 'function') dessinerGrille6x6(cv, b.v);
    }, 0);
    return '<canvas id="' + id + '" width="' + sizePx + '" height="' + sizePx + '" ' + (onClickAttr || '') + ' style="width:' + sizePx + 'px;height:' + sizePx + 'px;image-rendering:pixelated;background:#0f172a;' + extraStyle + '"></canvas>';
}

// === GESTION AMIS / FAVORIS, BLOCAGE & SYNCHRO MULTI-APPAREILS ===
window._filterAmisOnly = false;
function getMesSceauxCertifies() {
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
    if (!isAuth) return [];
    const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
    const res = new Set(Array.isArray(ow) ? ow : []);
    const low = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase();
    if (low.startsWith('lock')) res.add('lockss');
    const st = JSON.parse(localStorage.getItem('picode_stats') || '{"lvl":[]}');
    if (low.startsWith('lock') || (Array.isArray(st.lvl) && st.lvl.includes(5))) {
        ['v01','v02','v03','v04','v05'].forEach(v => res.add(v));
    }
    if (low.startsWith('lock')) {
        SCEAUX_CERTIFIES.filter(x => x.type === 'limited').forEach(x => res.add(x.id));
    }
    return Array.from(res);
}
function getSocialLists() {
    return JSON.parse(localStorage.getItem('picode_social_v1') || '{"friends":[],"blocked":[]}');
}
function sauverSocialLists(s) {
    localStorage.setItem('picode_social_v1', JSON.stringify(s));
    if (typeof rendreListeJoueurs === 'function') rendreListeJoueurs(); if (typeof envoyerSyncCompte === 'function') setTimeout(envoyerSyncCompte, 600);
    if (typeof envoyerSyncCompte === 'function') envoyerSyncCompte();
}
function basculerAmi(pubId) {
    const s = getSocialLists();
    const idx = s.friends.indexOf(pubId);
    if (idx === -1) s.friends.push(pubId); else s.friends.splice(idx, 1);
    sauverSocialLists(s);
}
function bloquerJoueur(pubId) {
    const s = getSocialLists();
    if (!s.blocked.includes(pubId)) s.blocked.push(pubId);
    s.friends = s.friends.filter(id => id !== pubId);
    sauverSocialLists(s);
    const m = document.getElementById('ficheJoueurModal'); if (m) m.style.display = 'none';
    document.getElementById('res').innerText = '🚫 Utilisateur bloque (messages et presence masques).';
}
function debloquerTous() {
    const s = getSocialLists();
    if (!s.blocked.length) return;
    s.blocked = [];
    sauverSocialLists(s);
    document.getElementById('res').innerText = '🔓 Liste des utilisateurs bloques reinitialisee.';
}
function supprimerJoueurAnnuaire(pubId) {
    try {
        const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
        delete seen[pubId];
        localStorage.setItem('picode_seen_peers', JSON.stringify(seen));
        const bk = JSON.parse(localStorage.getItem('picode_contacts') || '{}');
        delete bk[pubId];
        localStorage.setItem('picode_contacts', JSON.stringify(bk));
        if (window._livePeers) delete window._livePeers[pubId];
        if (window._threads && window._threads[pubId]) { delete window._threads[pubId]; sauverThreads(); }
        const s = getSocialLists();
        s.friends = s.friends.filter(id => id !== pubId);
        sauverSocialLists(s);
        if (typeof rendreInboxLive === 'function') rendreInboxLive();
        const m = document.getElementById('ficheJoueurModal'); if (m) m.style.display = 'none';
        document.getElementById('res').innerText = '🗑️ Utilisateur et historique supprimes.';
    } catch(e) {}
}
async function envoyerSyncCompte(isReply) {
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
    if (!isAuth || !window._mqttClient || !window._mqttClient.connected) return;
    const myPub = await getMonPubId();
    const payload = {
        fromInst: window._instId || (window._instId = Math.random().toString(36).slice(2)),
        isReply: Boolean(isReply),
        seen: JSON.parse(localStorage.getItem('picode_seen_peers') || '{}'),
        social: getSocialLists(),
        wallet: JSON.parse(localStorage.getItem('picode_wallet_v1') || '{}'), editions: JSON.parse(localStorage.getItem('picode_editions') || '[]'),
        threads: window._threads || {}
    };
    const ah = localStorage.getItem('picode_acc_hash') || '';
    if (ah && typeof encV2 === 'function') {
        const encOct = await encV2(new TextEncoder().encode(JSON.stringify(payload)), 'SYNC::' + ah);
        window._mqttClient.publish(getCanalRadar() + '/sync/' + myPub, JSON.stringify({ encV2: encOct }));
    } else {
        window._mqttClient.publish(getCanalRadar() + '/sync/' + myPub, JSON.stringify(payload));
    }
}
async function fusionnerSyncCompte(data) {
    if (!data) return;
    if (Array.isArray(data.encV2) && typeof decV2 === 'function') {
        const ah = localStorage.getItem('picode_acc_hash') || '';
        const clearTxt = await decV2(data.encV2, 'SYNC::' + ah);
        if (!clearTxt) return;
        try { data = JSON.parse(clearTxt); } catch(e) { return; }
    }
    if (!data || data.fromInst === window._instId) return;
    try {
        if (data.seen) {
            const curSeen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
            Object.keys(data.seen).forEach(k => {
                if (!curSeen[k] || (data.seen[k].lastSeen || 0) > (curSeen[k].lastSeen || 0)) curSeen[k] = data.seen[k];
            });
            localStorage.setItem('picode_seen_peers', JSON.stringify(curSeen));
        }
        if (data.social) {
            const curSoc = getSocialLists();
            (data.social.friends || []).forEach(id => { if (!curSoc.friends.includes(id)) curSoc.friends.push(id); });
            (data.social.blocked || []).forEach(id => { if (!curSoc.blocked.includes(id)) curSoc.blocked.push(id); });
            localStorage.setItem('picode_social_v1', JSON.stringify(curSoc));
        }
        if (Array.isArray(data.editions)) { const curEd = JSON.parse(localStorage.getItem('picode_editions') || '[]'); data.editions.forEach(x => { if (!curEd.includes(x)) curEd.push(x); }); localStorage.setItem('picode_editions', JSON.stringify(curEd)); }
        if (data.wallet) {
            const curW = getEtatPoints().saved;
            curW.bonus = Math.max(curW.bonus || 0, data.wallet.bonus || 0);
            (data.wallet.owned || []).forEach(it => { if (!curW.owned.includes(it)) curW.owned.push(it); });
            (data.wallet.filleuls || []).forEach(f => { if (!(curW.filleuls || []).includes(f)) { curW.filleuls = curW.filleuls || []; curW.filleuls.push(f); } });
            localStorage.setItem('picode_wallet_v1', JSON.stringify(curW));
            if (typeof majAffichagePoints === 'function') majAffichagePoints();
        }
        if (data.threads) {
            window._threads = window._threads || {};
            Object.keys(data.threads).forEach(pid => {
                const inc = data.threads[pid];
                if (!window._threads[pid]) { window._threads[pid] = inc; }
                else {
                    const existSigs = new Set(window._threads[pid].msgs.map(m => m.heure + '|' + m.dir + '|' + (m.texte || 'PICODE')));
                    (inc.msgs || []).forEach(m => {
                        const sig = m.heure + '|' + m.dir + '|' + (m.texte || 'PICODE');
                        if (!existSigs.has(sig)) window._threads[pid].msgs.push(m);
                    });
                }
            });
            sauverThreads();
            if (typeof rendreInboxLive === 'function') rendreInboxLive();
        }
        if (typeof rendreListeJoueurs === 'function') rendreListeJoueurs(); if (typeof envoyerSyncCompte === 'function') setTimeout(envoyerSyncCompte, 600);
        if (!data.isReply) setTimeout(() => envoyerSyncCompte(true), 400);
    } catch(e) {}
}

function ouvrirFicheJoueur(pubId) {
    const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
    const u = (window._livePeers && window._livePeers[pubId]) || seen[pubId];
    if (!u) return;
    let m = document.getElementById('ficheJoueurModal');
    if (!m) {
        m = document.createElement('div');
        m.id = 'ficheJoueurModal';
        m.onclick = (e) => { if (e.target === m) m.style.display = 'none'; };
        m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px';
        document.body.appendChild(m);
    }
    const auObj = CATALOGUE_BOUTIQUE.find(x => x.id === u.aura);
    const auCss = auObj ? 'box-shadow:' + auObj.css + ';border:' + auObj.brd + ';' : 'border:2px solid #06b6d4;';
    const vipMap = { cadre_royal: '👑 ', cadre_emeraude: '💠 ', cadre_plasma: '⚡ ', cadre_omega: '🔱 ' };
    const vip = vipMap[u.cadre] || '';
    const rang = u.omega ? '🏆 MAITRE OMEGA (5/5)' : '🎯 Explorateur (' + (u.lvl||0) + '/5 defis)';
    const online = (Date.now() - (u.ts || 0)) < 45000;
    const bigAvatarHtml = htmlBlasonExact(u, 110, 'border-radius:12px;margin:0 auto 10px auto;display:block;' + auCss, '');
    const esc = escHtml;
    m.innerHTML = '<div style="background:#0f172a;border:1px solid #38bdf8;border-radius:14px;padding:16px;max-width:300px;width:100%;text-align:center;color:#f8fafc;box-shadow:0 20px 40px rgba(0,0,0,0.7)">' +
        bigAvatarHtml +
        '<div style="font-size:16px;font-weight:bold;color:#38bdf8">' + vip + esc(u.user) + '</div>' +
        '<div style="font-size:11px;color:#94a3b8;margin-bottom:8px">ID : #' + u.pubId.slice(0,6) + ' • ' + (online ? '🟢 En ligne' : '⚪ Hors-ligne') + '</div>' +
        '<div style="background:#1e293b;padding:8px;border-radius:8px;font-size:12px;margin-bottom:8px;color:#facc15;font-weight:bold">' + rang + '</div>' +
        (() => {
            const myPseudo = (localStorage.getItem('picode_pseudo') || '').trim();
            const isMe = (myPseudo && u.user === myPseudo) || (u.pubId === window._myPubId);
            const cIds = isMe ? getMesSceauxCertifies() : (u.certifs || []);
            const items = cIds.map(id => SCEAUX_CERTIFIES.find(x => x.id === id)).filter(Boolean);
            if (!items.length) return '';
            return '<div style="background:#020617;border:1px solid #334155;border-radius:8px;padding:6px;margin-bottom:10px;text-align:left"><div style="font-size:10px;color:#38bdf8;font-weight:bold;margin-bottom:5px">💎 Sceaux Certifies (' + items.length + ') • Authentifie LOCKSS</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;max-height:165px;overflow-y:auto;padding-right:2px">' + items.map(it => '<div title="' + it.nom + '" style="text-align:center;background:#0f172a;border:1px solid #facc15;border-radius:6px;padding:4px"><img src="' + it.img + '" style="width:36px;height:36px;image-rendering:pixelated;border-radius:4px;display:block;margin:0 auto 2px auto"><div style="font-size:8px;color:#facc15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + it.id.toUpperCase() + '</div></div>').join('') + '</div></div>';
        })() +
        '<div style="display:flex;gap:8px">' +
        '<button type="button" onclick="document.getElementById(\'ficheJoueurModal\').style.display=\'none\';selectionnerCible(\'' + escHtml(u.pubId) + '\',\'' + escHtml(u.user||'') + '\');basculerInbox(true)" style="flex:1;margin:0;padding:8px;background:#38bdf8;color:#0f172a;font-weight:bold;border-radius:8px">💬 Ecrire</button>' +
        '<button type="button" onclick="basculerAmi(\'' + u.pubId + '\');ouvrirFicheJoueur(\'' + u.pubId + '\')" style="width:auto;margin:0;padding:8px 10px;background:#facc15;color:#0f172a;font-weight:bold;border-radius:8px">' + (getSocialLists().friends.includes(u.pubId) ? '★ Ami' : '☆ Ami') + '</button>' +
        '<button type="button" onclick="document.getElementById(\'ficheJoueurModal\').style.display=\'none\'" style="width:auto;margin:0;padding:8px 10px;background:#334155;color:#fff;border-radius:8px">✕</button>' +
        '</div><div style="display:flex;gap:6px;margin-top:8px">' +
        '<button type="button" onclick="bloquerJoueur(\'' + u.pubId + '\')" style="flex:1;margin:0;padding:6px;background:#7f1d1d;color:#fecaca;font-size:11px;border-radius:7px">🚫 Bloquer</button>' +
        '<button type="button" onclick="supprimerJoueurAnnuaire(\'' + u.pubId + '\')" style="flex:1;margin:0;padding:6px;background:#1e293b;border:1px solid #f43f5e;color:#fda4af;font-size:11px;border-radius:7px">🗑️ Supprimer</button>' +
        '</div></div>';
    m.style.display = 'flex';
}
function rendreListeJoueurs() {
    const box = document.getElementById('listeJoueurs'); if (!box) return;
    const q = (document.getElementById('searchRadarIn')?.value || '').trim().toLowerCase().replace(/^#/, '');
    const bk = JSON.parse(localStorage.getItem('picode_contacts') || '{}');
    const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
    const now = Date.now(), mg = {};

    // Fusionne : contacts importes + utilisateurs deja vus (hors-ligne par defaut)
    Object.keys(seen).forEach(k => { mg[k] = Object.assign({}, seen[k], {online:false, isContact:Boolean(bk[k])}); });
    Object.keys(bk).forEach(k => { mg[k] = Object.assign({}, mg[k] || {}, bk[k], {online:false, isContact:true}); });

    // Superpose les utilisateurs actuellement en ligne (< 45s)
    Object.keys(window._livePeers || {}).forEach(k => {
        if (now - window._livePeers[k].ts < 45000) {
            mg[k] = Object.assign({}, mg[k] || {}, window._livePeers[k], {online:true, isContact:Boolean(bk[k])});
        }
    });
    const curPs = (localStorage.getItem('picode_pseudo') || '').trim().toLowerCase();
    if (window._mqttClient && window._mqttClient.connected) {
        Object.keys(mg).forEach(k => { if (k === window._myPubId || (curPs && (mg[k].user || '').toLowerCase() === curPs)) mg[k].online = true; });
    }
    if (false) {
        mg[window._myPubId].online = true;
    }

    const soc = getSocialLists();
    const allKeys = Object.keys(mg).filter(k => !soc.blocked.includes(k));
    allKeys.forEach(k => { mg[k].isFriend = soc.friends.includes(k); });

    let ks = allKeys;
    if (window._filterAmisOnly) { ks = ks.filter(k => mg[k].isFriend); }
    if (q) {
        ks = ks.filter(k => {
            const u = mg[k], isAnon = (u.user || '').toLowerCase() === 'anonyme';
            return isAnon ? 'anonyme'.includes(q) : ((u.user || '').toLowerCase().includes(q) || (u.pubId || '').toLowerCase().includes(q));
        });
    }

    // Deduplique par pseudo (garde l'entree en ligne ou la plus recente pour eviter 2x lockss)
    const seenNames = {};
    ks.sort((a, b) => (mg[b].isFriend ? 1 : 0) - (mg[a].isFriend ? 1 : 0) || (mg[b].online ? 1 : 0) - (mg[a].online ? 1 : 0) || (mg[b].ts || mg[b].lastSeen || 0) - (mg[a].ts || mg[a].lastSeen || 0));
    ks = ks.filter(k => {
        const nm = (mg[k].user || '').trim().toLowerCase();
        if (!nm || nm === 'anonyme') return true;
        if (seenNames[nm]) return false;
        seenNames[nm] = true;
        return true;
    });
    const onlineCount = ks.filter(k => mg[k].online).length;
    const totalCount = ks.length;
    // Tri : En ligne d'abord -> Contacts -> Alphabetique
    ks.sort((a, b) => (mg[b].online ? 1 : 0) - (mg[a].online ? 1 : 0) || (mg[b].isContact ? 1 : 0) - (mg[a].isContact ? 1 : 0) || (mg[a].user || '').localeCompare(mg[b].user || ''));

    const blkBtn = soc.blocked.length ? '<span onclick="debloquerTous()" style="cursor:pointer;color:#fca5a5;margin-left:6px" title="Debloquer">🔓(' + soc.blocked.length + ')</span>' : '';
    const counterBar = '<div style="display:flex;justify-content:space-between;align-items:center;background:#020617;border:1px solid #1e293b;border-radius:6px;padding:4px 7px;margin-bottom:5px;font-size:10px;color:#94a3b8"><span>🟢 <b style="color:#22c55e">' + onlineCount + '</b> en ligne • 👥 <b style="color:#38bdf8">' + totalCount + '</b> utilisateur' + (totalCount > 1 ? 's' : '') + blkBtn + '</span><span><button type="button" onclick="window._filterAmisOnly=false;rendreListeJoueurs()" style="width:auto;display:inline;margin:0 3px 0 0;padding:2px 6px;font-size:10px;border-radius:5px;background:' + (!window._filterAmisOnly?'#38bdf8':'#1e293b') + ';color:' + (!window._filterAmisOnly?'#0f172a':'#94a3b8') + '">Tous</button><button type="button" onclick="window._filterAmisOnly=true;rendreListeJoueurs()" style="width:auto;display:inline;margin:0;padding:2px 6px;font-size:10px;border-radius:5px;background:' + (window._filterAmisOnly?'#facc15':'#1e293b') + ';color:' + (window._filterAmisOnly?'#0f172a':'#facc15') + '">⭐ Amis (' + soc.friends.length + ')</button></span></div>';

    if (!ks.length) {
        box.innerHTML = counterBar + (q ? '<span style="color:#94a3b8;font-size:11px">Aucun utilisateur trouve.</span>' : '<span style="color:#94a3b8;font-size:11px">Aucun utilisateur detecte pour le moment.</span>');
        return;
    }

    const sh = ks.slice(0, 30);
    const moreInfo = ks.length > 30 ? '<div style="font-size:10px;color:#94a3b8;margin-bottom:4px">30 premiers sur ' + ks.length + ' (utilise la recherche)</div>' : '';

    box.innerHTML = counterBar + moreInfo + sh.map(k => {
        const u = mg[k], isAnon = (u.user || '').toLowerCase() === 'anonyme', dt = u.online ? '🟢' : '⚪';
        const su = (u.user || 'Anonyme').replace(/'/g, '');
        const op = u.online ? '1' : '0.72';
        if (isAnon) {
            return '<div onclick="selectionnerCible(\'' + u.pubId + '\',\'Anonyme\')" style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;cursor:pointer"><span>' + dt + ' <b>Anonyme</b> <small style="color:#64748b">(Furtif)</small></span><span style="background:#0f172a;color:#94a3b8;padding:2px 6px;border-radius:6px;font-size:10px">Furtif 🎯</span></div>';
        }
        const vipMap = { cadre_royal: '👑 ', cadre_emeraude: '💠 ', cadre_plasma: '⚡ ', cadre_omega: '🔱 ' }; const vip = vipMap[u.cadre] || ''; const bg = vip + (u.omega ? '🏆 OMEGA' : 'Defis ' + (u.lvl||0) + '/5');
        const etatTxt = u.online ? '' : ' <small style="color:#64748b">(hors-ligne)</small>';
        const auObj = CATALOGUE_BOUTIQUE.find(x => x.id === u.aura);
        const auCss = auObj ? 'box-shadow:' + auObj.css + ';border:' + auObj.brd + ';' : 'border:1px solid #475569;';
        const avImg = htmlBlasonExact(u, 28, 'border-radius:6px;vertical-align:middle;margin-right:7px;cursor:zoom-in;flex-shrink:0;' + auCss, 'onclick="event.stopPropagation();ouvrirFicheJoueur(\'' + u.pubId + '\')" title="Voir le profil en taille reelle"');
        return '<div onclick="selectionnerCible(\'' + escHtml(u.pubId) + '\',\'' + escHtml(su) + '\')" style="opacity:' + op + ';background:#1e293b;border:1px solid ' + (u.omega?'#facc15':'#334155') + ';border-radius:8px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;cursor:pointer"><span style="display:flex;align-items:center">' + avImg + '<span>' + dt + ' <b>' + (u.isFriend ? '⭐ ' : '') + escHtml(su) + '</b> <small style="color:#94a3b8">#' + u.pubId.slice(0,6) + '</small>' + etatTxt + '</span></span><span style="background:#0f172a;color:#38bdf8;padding:2px 6px;border-radius:6px;font-size:10px;font-weight:bold">' + bg + ' 🎯</span></div>';
    }).join('');
}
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
        const myShort = (window._myPubId || '').slice(0, 6); res.innerText = (sal ? '🟢 Salon [' + sal + ']' : '🟢 Radar Mondial') + ' connecte (Mon ID: #' + myShort + ')';
    } else if (on) {
        res.innerText = '🟡 Connexion au Radar Live en cours...';
    } else {
        res.innerText = '🔵 En ligne : pret (Radar Live en pause)';
    }
}
function basculerRadar() {
    localStorage.setItem('picode_radar', localStorage.getItem('picode_radar') !== 'off' ? 'off' : 'on');
    initRadarHybride();
}

async function reconnexionRadarCompte() {
    window._myPubId = null;
    const newPub = await getMonPubId();
    if (window._mqttClient && window._mqttClient.connected) {
        const canal = getCanalRadar();
        window._mqttClient.subscribe(canal + '/inbox/' + newPub);
        window._mqttClient.subscribe(canal + '/parrain/' + newPub.slice(0, 6));
        window._mqttClient.subscribe(canal + '/sync/' + newPub);
        await publierPresenceLive();
        majStatutReseau();
    } else {
        await initRadarHybride();
    }
}

async function publierPresenceLive() {
    if (!window._mqttClient || !window._mqttClient.connected) return;
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
    const p = isAuth ? localStorage.getItem('picode_pseudo').trim() : 'Anonyme';
    const st = isAuth ? JSON.parse(localStorage.getItem('picode_stats') || '{"gen":0,"lvl":[]}') : {gen:0,lvl:[]};
    const pubId = await getMonPubId(); window._myPubId = pubId;
    const { pubJwk: ecdhPub } = await getEcdhKeyPair(); const { privKey: idPriv, pubB64: idPubB64 } = await getCessionKeyPair(); const idPubJwk = JSON.parse(new TextDecoder().decode(b64uToU8(idPubB64))); const pTs = Date.now(); const pSig = u8ToB64u(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, idPriv, new TextEncoder().encode('PICODE_PRES::' + pubId + '::' + p + '::' + pTs))));
    const wPres = getEtatPoints().saved; const cadreVip = isAuth ? (wPres.cadre || '') : ''; const auraVip = isAuth ? (wPres.aura || '') : ''; window._mqttClient.publish(getCanalRadar() + '/presence/' + pubId, JSON.stringify({user:p, pubId, lvl:st.lvl.length, omega:st.lvl.includes(5), cadre:cadreVip, aura:auraVip, blason:isAuth ? (window._monBlasonData || null) : null, certifs:getMesSceauxCertifies().slice(0, 12), ts:Date.now()}), { retain: isAuth });
}
function hasNotifApi() {
    return (typeof Notification !== 'undefined') || ('serviceWorker' in navigator && 'PushManager' in window);
}
function majBtnNotif() {
    const b = document.getElementById('btnNotifPerm');
    if (!b) return;
    if (typeof Notification !== 'undefined') {
        if (Notification.permission === 'granted') { b.innerText = '🔔 Alertes : ON'; b.style.background = '#0ea5e9'; b.style.color = '#0f172a'; }
        else if (Notification.permission === 'denied') { b.innerText = '🔕 Bloquees'; b.style.background = '#64748b'; b.style.color = '#fff'; }
    } else if (localStorage.getItem('picode_inapp_notif') === 'on') {
        b.innerText = '🔔 Alertes App : ON'; b.style.background = '#0ea5e9'; b.style.color = '#0f172a';
    }
}
async function demanderPermNotif() {
    jouerNotifSonore();
    localStorage.setItem('picode_inapp_notif', 'on');
    if (typeof Notification === 'undefined') {
        majBtnNotif();
        alert('🔔 Alertes sonores + popups internes actives !\n(Astuce : pour les notifications Android/iOS ecran verrouille, ouvre https://github.io directement dans Chrome ou Safari et installe l app sur l ecran d accueil).');
        return;
    }
    if (Notification.permission === 'denied') {
        alert('🔕 Les notifications sont bloquees par ton navigateur.\n\nClique sur le cadenas a gauche de l adresse du site -> Autorisations -> Notifications -> Autoriser.');
        majBtnNotif();
        return;
    }
    const perm = await Notification.requestPermission();
    majBtnNotif();
    if (perm === 'granted') {
        envoyerNotifSysteme('Pi-Code Pro', 'Alertes systeme activees !', null);
    }
}
async function envoyerNotifSysteme(titre, corps, peerId) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const opts = {
        body: corps,
        icon: 'sceaux/lockss_pro.png',
        badge: 'sceaux/lockss_pro.png',
        vibrate: Array.of(250, 100, 250, 100, 300),
        tag: 'picode_' + (peerId || 'sys'),
        renotify: true,
        requireInteraction: true,
        data: { peerId }
    };
    try {
        if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            if (reg && reg.showNotification) { await reg.showNotification(titre, opts); return; }
        }
        const n = new Notification(titre, opts);
        n.onclick = () => { window.focus(); if (peerId) { basculerInbox(true); ouvrirConversation(peerId); } n.close(); };
    } catch(e) {}
}

function jouerNotifSonore() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(); osc.stop(ctx.currentTime + 0.25);
        if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
    } catch(e) {}
}
function afficherPopupMsg(peerId, peerName, msgObj) {
    let pop = document.getElementById('picodeToastPopup');
    if (!pop) {
        pop = document.createElement('div');
        pop.id = 'picodeToastPopup';
        pop.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:9999;background:#0f172a;border:2px solid #facc15;color:#f8fafc;padding:10px 14px;border-radius:12px;box-shadow:0 10px 25px rgba(0,0,0,0.6);display:flex;align-items:center;gap:10px;max-width:92vw;font-family:sans-serif;font-size:12px';
        document.body.appendChild(pop);
    }
    const esc = escHtml;
    const apercu = msgObj.type === 'MEDIA_IMG' ? '🖼️ Image / Pictogramme recu' : (msgObj.type === 'TEXTE' ? esc(msgObj.texte).slice(0, 32) + (msgObj.texte.length > 32 ? '...' : '') : '🔐 Pi-Code chiffre recu');
    pop.innerHTML = '<span>🔔 <b>' + esc(peerName || 'Contact') + '</b> : ' + apercu + '</span>' +
        '<button type="button" onclick="basculerInbox(true);ouvrirConversation(\'' + escHtml(peerId) + '\');document.getElementById(\'picodeToastPopup\').style.display=\'none\'" style="width:auto;margin:0;padding:4px 10px;background:#facc15;color:#0f172a;font-weight:bold;border-radius:8px;font-size:11px">Ouvrir</button>';
    pop.style.display = 'flex';
    
}

function sauverThreads(forceOverwrite) {
    if (forceOverwrite) { try { localStorage.setItem('picode_threads_v1', JSON.stringify(window._threads || {})); } catch(e) {} return; }
    try {
        const disk = JSON.parse(localStorage.getItem('picode_threads_v1') || '{}');
        const mem = window._threads || {};
        Object.keys(mem).forEach(pid => {
            if (!disk[pid]) disk[pid] = mem[pid];
            else {
                disk[pid].user = mem[pid].user || disk[pid].user;
                const sigs = new Set((disk[pid].msgs || []).map(m => m.heure + '|' + m.dir + '|' + (m.texte || 'PICODE')));
                (mem[pid].msgs || []).forEach(m => {
                    const sig = m.heure + '|' + m.dir + '|' + (m.texte || 'PICODE');
                    if (!sigs.has(sig)) disk[pid].msgs.push(m);
                });
            }
        });
        window._threads = disk;
        const diskSlim = JSON.parse(JSON.stringify(disk));
        let imgCount = 0;
        Object.keys(diskSlim).forEach(pid => {
            (diskSlim[pid].msgs || []).slice().reverse().forEach(m => {
                if (m.type === 'MEDIA_FILE') delete m.fileUrl; if (m.type === 'MEDIA_IMG' && m.imgUrl) {
                    imgCount++;
                    if (imgCount > 3) delete m.imgUrl;
                }
            });
        });
        localStorage.setItem('picode_threads_v1', JSON.stringify(diskSlim));
    } catch(e) {}
}
function ajouterMsgThread(peerId, peerName, msgObj, isIncoming) {
    if (!peerId) peerId = 'inconnu_' + (peerName || 'user');
    if (!window._threads[peerId]) window._threads[peerId] = { user: peerName || 'Contact', unread: 0, msgs: [] };
    if (peerName && peerName !== 'Inconnu') window._threads[peerId].user = peerName;
    window._threads[peerId].msgs.push(msgObj);
    if (window._threads[peerId].msgs.length > 40) window._threads[peerId].msgs.shift();
    if (isIncoming) {
        try { if (navigator.vibrate) navigator.vibrate(Array.of(250, 100, 250)); } catch(e) {}
        const eqSon = getEtatPoints().saved.son; if (eqSon) jouerCarillonBoutique(eqSon); else jouerNotifSonore();
        afficherPopupMsg(peerId, window._threads[peerId].user, msgObj);
        const corpsSys = msgObj.type === 'TEXTE' ? msgObj.texte : '🔐 Nouveau Pi-Code chiffre recu';
        envoyerNotifSysteme('📩 Message de ' + (window._threads[peerId].user || 'Contact'), corpsSys, peerId);
        const dr = document.getElementById('inboxDrawer');
        if (!dr || dr.style.display === 'none' || window._activeThread !== peerId) {
            window._threads[peerId].unread = (window._threads[peerId].unread || 0) + 1;
        }
    }
    sauverThreads();
    rendreInboxLive();
}
function resoudreTargetPubId(target) {
    if (!target) return '';
    const nm = (target.user || '').trim().toLowerCase();
    if (nm && nm !== 'anonyme') {
        const liveMatch = Object.values(window._livePeers || {}).find(u => (u.user || '').trim().toLowerCase() === nm);
        if (liveMatch && liveMatch.pubId) return liveMatch.pubId;
        const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
        const seenMatch = Object.values(seen).find(u => (u.user || '').trim().toLowerCase() === nm);
        if (seenMatch && seenMatch.pubId) return seenMatch.pubId;
    }
    return target.pubId;
}

// === PARTAGE ANNUAIRE GLOBAL P2P & FILE D'ATTENTE HORS-LIGNE ===
function diffuserAnnuaireGlobal() {
    if (!window._mqttClient || !window._mqttClient.connected) return;
    try {
        const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
        const entries = Object.values(seen).filter(u => u && u.pubId && u.user && u.user.toLowerCase() !== 'anonyme');
        if (!entries.length) return;
        const compact = entries.slice(0, 60).map(u => ({
            user: u.user, pubId: u.pubId, lvl: u.lvl || 0, omega: Boolean(u.omega),
            blason: u.blason || null, certifs: (u.certifs || []).slice(0, 8),
            ecdhPub: u.ecdhPub || null, idPubJwk: u.idPubJwk || null,
            aura: u.aura || '', cadre: u.cadre || '', lastSeen: u.lastSeen || Date.now()
        }));
        window._mqttClient.publish(getCanalRadar() + '/directory', JSON.stringify({ sender: window._myPubId || '', list: compact }));
    } catch(e) {}
}
function fusionnerAnnuaireGlobal(list) {
    if (!Array.isArray(list)) return;
    try {
        const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
        let changed = false;
        list.forEach(u => {
            if (!u || !u.pubId || !u.user || u.user.toLowerCase() === 'anonyme') return;
            const dupKey = Object.keys(seen).find(k => k !== u.pubId && (seen[k]?.user || '').toLowerCase() === u.user.toLowerCase());
            if (dupKey) {
                if ((u.lastSeen || 0) >= (seen[dupKey].lastSeen || 0)) { delete seen[dupKey]; }
                else { return; }
            }
            if (!seen[u.pubId] || (u.lastSeen || 0) > (seen[u.pubId].lastSeen || 0)) {
                seen[u.pubId] = Object.assign({}, seen[u.pubId] || {}, u);
                changed = true;
            }
        });
        if (changed) {
            localStorage.setItem('picode_seen_peers', JSON.stringify(seen));
            if (typeof rendreListeJoueurs === 'function') rendreListeJoueurs();
        }
    } catch(e) {}
}
function mettreEnFileAttente(toId, toUser, packet) { if (JSON.stringify(packet).length > 350000) return;
    try {
        const q = JSON.parse(localStorage.getItem('picode_outbox_v1') || '[]');
        q.push({ id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), toId, toUser, packet, ts: Date.now() });
        localStorage.setItem('picode_outbox_v1', JSON.stringify(q.slice(-50)));
    } catch(e) {}
}
function viderFileAttentePour(targetPubId) {
    if (!window._mqttClient || !window._mqttClient.connected) return;
    try {
        const q = JSON.parse(localStorage.getItem('picode_outbox_v1') || '[]');
        if (!q.length) return;
        const rest = [];
        let sentCount = 0;
        q.forEach(item => {
            const resolved = resoudreTargetPubId({ pubId: item.toId, user: item.toUser });
            if (!targetPubId || resolved === targetPubId || item.toId === targetPubId) {
                const isOnline = Boolean(window._livePeers && window._livePeers[resolved] && (Date.now() - window._livePeers[resolved].ts < 45000));
                if (isOnline) {
                    window._mqttClient.publish(getCanalRadar() + '/inbox/' + resolved, JSON.stringify(item.packet));
                    sentCount++;
                } else {
                    rest.push(item);
                }
            } else {
                rest.push(item);
            }
        });
        localStorage.setItem('picode_outbox_v1', JSON.stringify(rest));
        if (sentCount > 0) {
            document.getElementById('res').innerText = '✅ ' + sentCount + ' message(s) en attente remis en direct !';
        }
    } catch(e) {}
}

async function envoyerLiveCible() {
    if (!window._targetPeer || !window._mqttClient || !window._mqttClient.connected || !window._lastWav) return;
    const u8 = new Uint8Array(await window._lastWav.arrayBuffer()), b64 = btoa(String.fromCharCode(...u8));
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
    const from = isAuth ? localStorage.getItem('picode_pseudo').trim() : 'Anonyme';
    const fromId = await getMonPubId();
    const heure = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
    const destId = resoudreTargetPubId(window._targetPeer);
    const pkt = await signerEnveloppeInbox({type:'PICODE', from, fromId, wavB64:b64}, destId);
    const isDestOn = Boolean(window._livePeers && window._livePeers[destId] && (Date.now() - window._livePeers[destId].ts < 45000));
    window._mqttClient.publish(getCanalRadar() + '/inbox/' + destId, JSON.stringify(pkt));
    if (isDestOn) {
        document.getElementById('res').innerText = '⚡ Pi-Code envoye en direct a ' + window._targetPeer.user + ' !';
    } else {
        mettreEnFileAttente(destId, window._targetPeer.user, pkt);
        document.getElementById('res').innerText = '📡 Pi-Code transmis sur le canal de ' + window._targetPeer.user + ' !';
    }
    ajouterMsgThread(destId, window._targetPeer.user, {dir:'out', type:'PICODE', wavB64:b64, heure: heure + (isDestOn ? '' : ' ⏳')}, false);
}

async function testerAutoPing() {
    const res = document.getElementById('res');
    if (!window._mqttClient || !window._mqttClient.connected) {
        res.innerText = '🔄 Connexion au Radar en cours... Reessaie dans 2s.';
        initRadarHybride();
        return;
    }
    const myPub = await getMonPubId();
    const pseudo = (localStorage.getItem('picode_pseudo') || 'Moi').trim();
    const pkt = { type: 'TEXTE', from: pseudo + ' (Test)', fromId: myPub, texte: '✅ Test Radar & Notifications OK !', mTs: Date.now() };
    window._mqttClient.publish(getCanalRadar() + '/inbox/' + myPub, JSON.stringify(pkt), { qos: 0 });
    res.innerText = '📡 Ping envoye sur ton canal #' + myPub.slice(0,6) + '...';
}

async function envoyerClairCible() {
    const res = document.getElementById('res'), box = document.getElementById('msgIn'), txt = (box?.value || '').trim();
    if (!window._targetPeer) { res.innerText = '⚠️ Selectionne d abord une cible dans le Radar !'; return; }
    if (!txt) { res.innerText = '⚠️ Ecris un message d abord !'; return; }
    if (!window._mqttClient || !window._mqttClient.connected) {
        res.innerText = '🔄 Connexion au Radar en cours... Reessaie dans 2 secondes.';
        initRadarHybride();
        return;
    }
    const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
    const from = isAuth ? localStorage.getItem('picode_pseudo').trim() : 'Anonyme';
    const fromId = await getMonPubId();
    const heure = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
    const destId = resoudreTargetPubId(window._targetPeer);
    const msgId = Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const pkt = { type: 'TEXTE', from, fromId, texte: txt, mTs: Date.now(), msgId };
    window._mqttClient.publish(getCanalRadar() + '/inbox/' + destId, JSON.stringify(pkt), { qos: 1 });
    window._mqttClient.publish(getCanalRadar() + '/mailbox/' + destId + '/' + msgId, JSON.stringify(pkt), { qos: 1, retain: true });
    res.innerText = '✅ Message envoye & garde au chaud pour ' + window._targetPeer.user + ' !';
    ajouterMsgThread(destId, window._targetPeer.user, {dir:'out', type:'TEXTE', texte:txt, heure}, false);
    box.value = '';
}
function ouvrirConversation(peerId) {
    window._activeThread = peerId;
    if (window._threads[peerId]) {
        window._threads[peerId].unread = 0;
        window._targetPeer = { pubId: peerId, user: window._threads[peerId].user };
        const cb = document.getElementById('cibleBox'), cn = document.getElementById('cibleNom'), bc = document.getElementById('btnSendClair');
        if (cb) cb.style.display = 'flex';
        if (cn) cn.innerText = '🎯 Cible : ' + window._threads[peerId].user + ' (#' + peerId.slice(0,6) + ')';
        if (bc) bc.style.display = 'block';
    }
    sauverThreads();
    rendreInboxLive();
}
function fermerConversation() {
    window._activeThread = null;
    rendreInboxLive();
}
function supprimerConversation(peerId, ev) {
    if (ev) ev.stopPropagation();
    delete window._threads[peerId];
    if (window._activeThread === peerId) window._activeThread = null;
    sauverThreads(true);
    rendreInboxLive();
}
function supprimerMsgThread(peerId, idx) {
    if (!window._threads[peerId]) return;
    window._threads[peerId].msgs.splice(idx, 1);
    if (!window._threads[peerId].msgs.length) {
        delete window._threads[peerId];
        window._activeThread = null;
    }
    sauverThreads(true);
    rendreInboxLive();
}
function viderInboxLive() {
    window._threads = {};
    window._activeThread = null;
    localStorage.removeItem('picode_threads_v1');
    rendreInboxLive();
}
function basculerInbox(forceOpen) {
    const dr = document.getElementById('inboxDrawer'), ar = document.getElementById('inboxArrow'), nf = document.getElementById('inboxNotif'), btn = document.getElementById('btnToggleInbox');
    if (!dr) return;
    const show = (typeof forceOpen === 'boolean') ? forceOpen : (dr.style.display === 'none');
    dr.style.display = show ? 'block' : 'none';
    if (ar) ar.innerText = show ? '▲' : '▼';
    if (show && window._activeThread && window._threads[window._activeThread]) {
        window._threads[window._activeThread].unread = 0;
        sauverThreads();
    }
    rendreInboxLive();
}
function rendreInboxLive() {
    const box = document.getElementById('inboxLive'), cnt = document.getElementById('inboxCount'), nf = document.getElementById('inboxNotif'), btn = document.getElementById('btnToggleInbox');
    if (!window._threads || typeof window._threads !== 'object') window._threads = {}; const ids = Object.keys(window._threads);
    const totalUnread = ids.reduce((acc, k) => acc + (window._threads[k].unread || 0), 0);
    if (cnt) cnt.innerText = ids.length;
    if (nf) { nf.style.display = totalUnread > 0 ? 'inline' : 'none'; nf.innerText = totalUnread + ' NOUVEAU'; }
    if (btn) btn.style.border = totalUnread > 0 ? '1px solid #facc15' : 'none';
    if (!box) return;

    const esc = escHtml;

    if (window._activeThread && window._threads[window._activeThread]) {
        const pid = window._activeThread, th = window._threads[pid];
        const topBar = '<div style="display:flex;justify-content:space-between;align-items:center;background:#1e293b;padding:6px 8px;border-radius:8px;margin-bottom:6px;border-bottom:1px solid #334155">' +
            '<button type="button" onclick="fermerConversation()" style="width:auto;margin:0;padding:3px 8px;background:#334155;color:#fff;font-size:11px;border-radius:6px">← Contacts</button>' +
            '<span style="font-size:12px;font-weight:bold;color:#38bdf8">💬 ' + esc(th.user) + ' <small style="color:#94a3b8">#' + pid.slice(0,6) + '</small></span>' +
            '<button type="button" onclick="supprimerConversation(\'' + pid + '\',event)" title="Supprimer la discussion" style="width:auto;margin:0;padding:3px 7px;background:#f43f5e;color:#fff;font-size:10px;border-radius:6px">🗑️</button></div>';

        const bubbles = th.msgs.map((m, i) => {
            const isOut = m.dir === 'out';
            const align = isOut ? 'align-self:flex-end;background:#1d4ed8;border:1px solid #3b82f6;color:#fff;' : 'align-self:flex-start;background:#1e293b;border:1px solid #475569;color:#f8fafc;';
            const del = '<span onclick="supprimerMsgThread(\'' + pid + '\',' + i + ')" style="cursor:pointer;color:#fca5a5;margin-left:6px;font-weight:bold" title="Supprimer">✕</span>';
            if (m.type === 'MEDIA_FILE' && m.fileUrl && String(m.fileUrl).startsWith('data:')) { const isV=/^video\//i.test(m.mime||'')||/\.(mp4|webm|mov)$/i.test(m.nom||''), isA=/^audio\//i.test(m.mime||'')||/\.(mp3|wav|ogg|m4a)$/i.test(m.nom||''), pv=isV?'<video src="'+esc(m.fileUrl)+'" controls playsinline style="max-width:100%;border-radius:8px;margin-top:4px;display:block"></video>':(isA?'<audio src="'+esc(m.fileUrl)+'" controls style="max-width:100%;margin-top:4px;display:block"></audio>':''); return '<div style="max-width:88%;'+align+'border-radius:10px;padding:7px 9px;font-size:12px"><div>📎 <b>'+esc(m.nom||'Fichier')+'</b> ('+(m.tailleKo||1)+' Ko)</div>'+pv+'<a href="'+esc(m.fileUrl)+'" download="'+esc(m.nom||'fichier')+'" style="display:inline-block;width:auto;margin:5px 0 0 0;padding:4px 10px;background:#facc15;color:#0f172a;font-weight:bold;font-size:11px;border-radius:6px">⬇️ Ouvrir / Sauver</a><div style="font-size:9px;opacity:0.75;text-align:right;margin-top:2px">'+(isOut?'Moi':'Lui')+' • '+m.heure+del+'</div></div>'; }
            if (m.type === 'MEDIA_IMG' && m.imgUrl && String(m.imgUrl).startsWith('data:image/')) {
                return '<div style="max-width:85%;' + align + 'border-radius:10px;padding:6px 9px;font-size:12px"><div>🖼️ ' + esc(m.nom || 'Image') + '</div><img src="' + esc(m.imgUrl) + '" style="max-width:100%;border-radius:8px;margin-top:4px;display:block"><div style="font-size:9px;opacity:0.75;text-align:right;margin-top:2px">' + (isOut?'Moi':'Lui') + ' • ' + m.heure + del + '</div></div>';
            }
            if (m.type === 'TEXTE') {
                return '<div style="max-width:85%;' + align + 'border-radius:10px;padding:6px 9px;font-size:12px;word-break:break-word"><div>' + esc(m.texte) + '</div><div style="font-size:9px;opacity:0.75;text-align:right;margin-top:2px">' + (isOut?'Moi':'Lui') + ' • ' + m.heure + del + '</div></div>';
            }
            const piStyle = isOut ? 'align-self:flex-end;background:#4c1d95;border:1px solid #8b5cf6;' : 'align-self:flex-start;background:#31102f;border:1px solid #f43f5e;';
            return '<div style="max-width:88%;' + piStyle + 'border-radius:10px;padding:6px 9px;font-size:11px;color:#fda4af"><div style="display:flex;align-items:center;gap:6px"><span>🔐 <b>Pi-Code</b></span><button type="button" onclick="lireInboxLive(\'' + pid + '\',' + i + ')" style="width:auto;display:inline;padding:3px 8px;margin:0;background:#facc15;color:#0f172a;font-weight:bold;font-size:10px;border-radius:6px">Decoder</button>' + del + '</div><div style="font-size:9px;opacity:0.75;text-align:right;margin-top:2px">' + (isOut?'Moi':'Lui') + ' • ' + m.heure + '</div></div>';
        }).join('');

        box.innerHTML = topBar + '<div style="display:flex;flex-direction:column;gap:6px">' + bubbles + '</div>';
        box.scrollTop = box.scrollHeight;
        return;
    }

    if (!ids.length) {
        box.innerHTML = '<span style="color:#64748b;font-size:11px">Aucune conversation. Clique sur un joueur du Radar pour lui ecrire !</span>';
        return;
    }

    box.innerHTML = ids.map(pid => {
        const th = window._threads[pid], last = th.msgs[th.msgs.length - 1];
        const preview = last ? (last.type === 'MEDIA_IMG' ? '🖼️ Image / Pictogramme' : (last.type === 'TEXTE' ? esc(last.texte).slice(0, 34) + (last.texte.length > 34 ? '...' : '') : '🔐 Pi-Code chiffre')) : '';
        const badge = th.unread > 0 ? '<span style="background:#facc15;color:#0f172a;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:bold;margin-left:4px">' + th.unread + '</span>' : '';
        return '<div onclick="ouvrirConversation(\'' + pid + '\')" style="background:#1e293b;border:1px solid ' + (th.unread>0?'#facc15':'#334155') + ';border-radius:8px;padding:7px 9px;cursor:pointer;display:flex;justify-content:space-between;align-items:center"><div style="overflow:hidden"><div style="font-size:12px;font-weight:bold;color:#f8fafc">👤 ' + esc(th.user) + ' <small style="color:#94a3b8">#' + pid.slice(0,6) + '</small>' + badge + '</div><div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + preview + '</div></div><div style="display:flex;align-items:center;gap:6px;flex-shrink:0"><span style="font-size:10px;color:#64748b">' + (last?last.heure:'') + '</span><button type="button" onclick="supprimerConversation(\'' + pid + '\',event)" title="Supprimer la conversation" style="width:auto;margin:0;padding:3px 7px;background:#334155;color:#f43f5e;font-weight:bold;font-size:10px;border-radius:6px">✕</button></div></div>';
    }).join('');
}

// === ETAPE 2 : MOTEUR PI-POINTS & PARRAINAGE ===
const CATALOGUE_BOUTIQUE = [
    { id: 'theme_default',  cat: 'theme',  nom: '🎨 Theme Cyber-Nuit (Defaut)', prix: 0, bg: '#020617', card: '#0f172a' },
    { id: 'theme_lagon',    cat: 'theme',  nom: '🌊 Theme Lagon Pacifique', prix: 1500, bg: '#021b24', card: '#063342' },
    { id: 'theme_matrix',   cat: 'theme',  nom: '🟩 Theme Hacker Matrix', prix: 2500, bg: '#021205', card: '#052e16' },
    { id: 'theme_amber',    cat: 'theme',  nom: '🟧 Theme Survie Tactique Ambre', prix: 3500, bg: '#170d02', card: '#291504' },
    { id: 'theme_abyss',    cat: 'theme',  nom: '🌌 Theme Abysses Profondes', prix: 5000, bg: '#07031a', card: '#110838' },
    { id: 'theme_neon',     cat: 'theme',  nom: '🟪 Theme Neon Synthwave', prix: 6500, bg: '#120422', card: '#22073d' },
    { id: 'theme_gold',     cat: 'theme',  nom: '✨ Theme Obsidienne & Or Pur', prix: 10000, bg: '#0d0a04', card: '#1f1708' },
    { id: 'aura_cyan',      cat: 'aura',   nom: '💫 Blason : Halo Cyber-Cyan', prix: 2200, css: '0 0 14px #06b6d4, inset 0 0 8px #06b6d4', brd: '2px solid #22d3ee' },
    { id: 'aura_emeraude',  cat: 'aura',   nom: '🌿 Blason : Pulsation Emeraude', prix: 3800, css: '0 0 16px #10b981, inset 0 0 8px #10b981', brd: '2px solid #34d399' },
    { id: 'aura_solaire',   cat: 'aura',   nom: '🔥 Blason : Flamme Solaire Or', prix: 6000, css: '0 0 18px #f59e0b, 0 0 6px #fef08a', brd: '2px solid #facc15' },
    { id: 'aura_nebula',    cat: 'aura',   nom: '🌈 Blason : Nebuleuse Prismatique', prix: 8500, css: '0 0 18px #e879f9, 0 0 10px #38bdf8', brd: '2px solid #f0abfc' },
    { id: 'grille_tactique',cat: 'grille', nom: '🎯 Grille : Viseur Tactique Vert', prix: 2500, css: '0 0 18px rgba(34,197,94,0.75)', brd: '3px solid #22c55e' },
    { id: 'grille_or',      cat: 'grille', nom: '👑 Grille : Bordure Or Imperial', prix: 5500, css: '0 0 22px rgba(250,204,21,0.85)', brd: '3px solid #facc15' },
    { id: 'grille_quantum', cat: 'grille', nom: '⚛️ Grille : Aura Quantique Violette', prix: 8000, css: '0 0 24px rgba(168,85,247,0.9)', brd: '3px solid #c084fc' },
    { id: 'grille_absolu',  cat: 'grille', nom: '🔱 Grille : Sceau Absolu Plasma', prix: 12000, css: '0 0 28px #06b6d4, 0 0 14px #f43f5e', brd: '3px solid #38bdf8' },
    { id: 'cadre_emeraude', cat: 'cadre',  nom: '💠 Badge Radar Emeraude', prix: 2000 },
    { id: 'cadre_plasma',   cat: 'cadre',  nom: '⚡ Badge Aura Plasma Radar', prix: 4500 },
    { id: 'cadre_royal',    cat: 'cadre',  nom: '👑 Badge Couronne Royale Radar', prix: 7500 },
    { id: 'cadre_omega',    cat: 'cadre',  nom: '🔱 Badge Sceau Absolu Radar', prix: 10000 },
    { id: 'son_sonar',      cat: 'son',    nom: '📡 Carillon Sonar Sous-Marin', prix: 1800 },
    { id: 'son_harpe',      cat: 'son',    nom: '🎶 Carillon Harpe Celeste', prix: 2800 },
    { id: 'son_cristal',    cat: 'son',    nom: '🔮 Carillon Cloche de Cristal', prix: 3200 },
    { id: 'son_reacteur',   cat: 'son',    nom: '☢️ Alerte Reacteur Nucleaire', prix: 4200 },
    { id: 'son_droid',      cat: 'son',    nom: '🤖 Carillon Droide Spatial', prix: 5000 },
    { id: 'son_8bit',       cat: 'son',    nom: '🕹️ Fanfare Victoire 8-Bit', prix: 6500 },
    { id: 'son_zen',        cat: 'son',    nom: '🏯 Gong Temple Zen', prix: 9000 }
];
function getEtatPoints() {
    const st = JSON.parse(localStorage.getItem('picode_stats') || '{"gen":0,"lvl":[]}');
    const isCreator = (localStorage.getItem('picode_pseudo') || '').toLowerCase().startsWith('lock') && Boolean(localStorage.getItem('picode_acc_hash'));
    const isOmega = isCreator || (Array.isArray(st.lvl) && st.lvl.includes(5));
    const saved = JSON.parse(localStorage.getItem('picode_wallet_v1') || '{"bonus":0,"spent":0,"owned":["theme_default"],"theme":"theme_default","cadre":"","son":""}');
    if (!saved.owned) saved.owned = ['theme_default'];
    const total = Math.max(0, (saved.bonus || 0) + (isCreator ? 1000 : 0) - (saved.spent || 0));
    return { total, solde: total, saved, isOmega };
}
function sauverWallet(w) { localStorage.setItem('picode_wallet_v1', JSON.stringify(w)); if (typeof majAffichagePoints === 'function') majAffichagePoints(); }
async function getMonCodeParrain() {
    const pid = await getMonPubId();
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('PICODE_REF_SALT::' + pid));
    const sig = Array.from(new Uint8Array(buf)).slice(0, 2).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return 'PI-' + pid.slice(0, 6) + '-' + sig;
}
async function basculerQrPartage() {
    const box = document.getElementById('qrPartageBox'); if (!box) return;
    const show = box.style.display === 'none';
    box.style.display = show ? 'block' : 'none';
    if (!show) return;
    const code = await getMonCodeParrain();
    const baseUrl = window.location.origin + window.location.pathname;
    const refUrl = baseUrl.startsWith('http') ? (baseUrl + '?ref=' + code) : ('https://lockslkls0-ui.github.io/Pi-Code-Pro/?ref=' + code);
    let holder = document.getElementById('qrCanvasHolder');
    if (!holder) {
        const oldImg = box.querySelector('img');
        holder = document.createElement('div');
        holder.id = 'qrCanvasHolder';
        holder.style.cssText = 'width:180px;height:180px;margin:0 auto;display:flex;align-items:center;justify-content:center';
        if (oldImg) oldImg.replaceWith(holder); else box.prepend(holder);
    }
    holder.innerHTML = '';
    const renderQr = () => {
        holder.innerHTML = '';
        new QRCode(holder, { text: refUrl, width: 176, height: 176, colorDark: '#0f172a', colorLight: '#ffffff' });
    };
    if (typeof QRCode !== 'undefined') { renderQr(); }
    else {
        holder.innerHTML = '<span style="color:#0f172a;font-size:11px">Generation QR...</span>';
        const sc = document.createElement('script');
        sc.src = 'qrcode.min.js';
        sc.onload = renderQr;
        document.head.appendChild(sc);
    }
    const txt = document.getElementById('qrCodeParrainTxt');
    if (txt) txt.innerText = 'Parrainage auto (+150 pts) : ' + code;
}
async function verifierRefUrl() {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (!ref) return;
    const w = getEtatPoints().saved;
    if (!w.parrainUsed) {
        const inp = document.getElementById('inCodeParrain');
        if (inp) inp.value = ref;
        await validerParrain();
    }
    window.history.replaceState({}, document.title, window.location.pathname);
}
async function copierCodeParrain() {
    const inp = document.getElementById('monCodeParrain'); if (!inp) return;
    inp.select();
    try { await navigator.clipboard.writeText(inp.value); } catch(e) { document.execCommand('copy'); }
    document.getElementById('res').innerText = '🤝 Code parrain copie : ' + inp.value + ' !';
}
async function validerParrain() {
    const res = document.getElementById('res'), inp = document.getElementById('inCodeParrain'), w = getEtatPoints().saved;
    if (w.parrainUsed) { res.innerText = '⚠️ Tu as deja utilise un code parrain !'; return; }
    const m = /^PI-([0-9A-F]{6})-([0-9A-F]{4})$/.exec((inp?.value || '').trim().toUpperCase());
    if (!m) { res.innerText = '❌ Code invalide (format PI-XXXXXX-XXXX).'; return; }
    const myPid = await getMonPubId();
    if (myPid.startsWith(m[1])) { res.innerText = '❌ Tu ne peux pas utiliser ton propre code !'; return; }
    w.parrainUsed = m[1]; w.bonus = (w.bonus || 0) + 150; sauverWallet(w);
    if (inp) inp.value = '';
    if (window._mqttClient && window._mqttClient.connected) window._mqttClient.publish(getCanalRadar() + '/parrain/' + m[1], JSON.stringify({ fromId: myPid, fromUser: (localStorage.getItem('picode_pseudo') || 'Anonyme').trim(), ts: Date.now() }));
    res.innerText = '🎉 Parrainage valide ! +150 Pi-Points credites !';
}


function basculerShop() {
    const dr = document.getElementById('shopDrawer'), ar = document.getElementById('shopArrow'); if (!dr) return;
    const show = dr.style.display === 'none'; dr.style.display = show ? 'block' : 'none';
    if (ar) ar.innerText = show ? '▲' : '▼'; if (show) majAffichagePoints();
}
function acheterOuEquiper(itemId) {
    const it = CATALOGUE_BOUTIQUE.find(x => x.id === itemId); if (!it) return;
    const { total, saved, isOmega } = getEtatPoints();
    if (!saved.owned.includes(itemId) && !isOmega) {
        if (total < it.prix) { document.getElementById('res').innerText = '⚠️ Pas assez de Pi-Points (' + it.prix + ' pts)'; return; }
        saved.spent = (saved.spent || 0) + it.prix; saved.owned.push(itemId);
    }
    if (it.cat === 'theme') saved.theme = itemId;
    if (it.cat === 'aura') saved.aura = (saved.aura === itemId) ? '' : itemId;
    if (it.cat === 'grille') saved.grille = (saved.grille === itemId) ? '' : itemId;
    if (it.cat === 'cadre') saved.cadre = (saved.cadre === itemId) ? '' : itemId;
    if (it.cat === 'son') { saved.son = (saved.son === itemId) ? '' : itemId; jouerCarillonBoutique(saved.son); }
    sauverWallet(saved); appliquerCosmetiques();
    if (typeof publierPresenceLive === 'function') publierPresenceLive();
}
function appliquerCosmetiques() {
    const { saved } = getEtatPoints();
    const th = CATALOGUE_BOUTIQUE.find(x => x.id === (saved.theme || 'theme_default')) || CATALOGUE_BOUTIQUE[0];
    document.body.style.background = th.bg;
    document.querySelectorAll('.card, #inboxPanel, #shopPanel').forEach(el => { el.style.background = th.card; });
    const au = CATALOGUE_BOUTIQUE.find(x => x.id === saved.aura);
    const blason = document.getElementById('cvBlason');
    if (blason) { blason.style.boxShadow = au ? au.css : ''; blason.style.border = au ? au.brd : ''; blason.style.borderRadius = '12px'; }
    const gr = CATALOGUE_BOUTIQUE.find(x => x.id === saved.grille);
    const cv = document.getElementById('cv');
    if (cv) { cv.style.boxShadow = gr ? gr.css : ''; cv.style.border = gr ? gr.brd : ''; cv.style.borderRadius = gr ? '10px' : ''; }
}
function jouerCarillonBoutique(sonId) {
    if (!sonId) return;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
        const ctx = new Ctx(), osc = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
        g.gain.setValueAtTime(0.11, t);
        if (sonId === 'son_sonar') { osc.type = 'sine'; osc.frequency.setValueAtTime(1250, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); }
        else if (sonId === 'son_harpe') { osc.type = 'sine'; [523, 659, 784, 1046, 1318].forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.07)); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55); }
        else if (sonId === 'son_cristal') { osc.type = 'sine'; osc.frequency.setValueAtTime(1760, t); osc.frequency.setValueAtTime(2637, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); }
        else if (sonId === 'son_reacteur') { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(220, t); osc.frequency.linearRampToValueAtTime(660, t + 0.4); g.gain.exponentialRampToValueAtTime(0.001, t + 0.48); }
        else if (sonId === 'son_8bit') { osc.type = 'square'; [587, 784, 987, 1174].forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.08)); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); }
        else if (sonId === 'son_zen') { osc.type = 'sine'; osc.frequency.setValueAtTime(293.66, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); }
        else { osc.type = 'triangle'; [600, 1450, 950, 1800].forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.08)); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4); }
        osc.connect(g); g.connect(ctx.destination); osc.start(t); osc.stop(t + 0.9);
    } catch(e) {}
}
async function majAffichagePoints() { if (typeof majPasseport === 'function') majPasseport();
    const { total, saved, isOmega } = getEtatPoints();
    const el = document.getElementById('piPointsVal'); if (el) el.innerText = isOmega ? total + ' (👑)' : total;
    const inp = document.getElementById('monCodeParrain'); if (inp && !inp.value) inp.value = await getMonCodeParrain();
    const stBox = document.getElementById('parrainStatsBox');
    if (stBox) {
        const nb = (saved.filleuls || []).length;
        const ptsGagnes = nb * 200;
        const monParrainTxt = saved.parrainUsed ? '<div style="color:#38bdf8;margin-bottom:4px">✅ Parraine par : <b>#' + saved.parrainUsed + '</b> (+150 pts)</div>' : '';
        const logHtml = (saved.filleulsLog && saved.filleulsLog.length)
            ? '<div style="max-height:85px;overflow-y:auto;margin-top:4px;display:flex;flex-direction:column;gap:3px">' + saved.filleulsLog.map(f => '<div style="background:#0f172a;padding:3px 6px;border-radius:4px;display:flex;justify-content:space-between"><span>👤 <b>' + escHtml(f.user) + '</b> <small style="color:#64748b">#' + f.id.slice(0,6) + '</small></span><span style="color:#22c55e;font-size:10px">+200 pts • ' + f.date + '</span></div>').join('') + '</div>'
            : '<div style="color:#64748b;font-size:10px;margin-top:2px">Aucun filleul detecte pour le moment. Partage ton QR Code !</div>';
        stBox.innerHTML = monParrainTxt + '<div style="display:flex;justify-content:space-between;align-items:center"><span>👥 <b>Filleuls parraines : ' + nb + '</b></span><span style="color:#facc15;font-weight:bold">+' + ptsGagnes + ' pts</span></div>' + logHtml;
    }
    const box = document.getElementById('shopItems'); if (!box) return;
    box.style.maxHeight = '210px'; box.style.overflowY = 'auto';
    box.innerHTML = CATALOGUE_BOUTIQUE.map(it => {
        const owned = isOmega || saved.owned.includes(it.id);
        const eq = (it.cat === 'theme' && saved.theme === it.id) || (it.cat === 'aura' && saved.aura === it.id) || (it.cat === 'grille' && saved.grille === it.id) || (it.cat === 'cadre' && saved.cadre === it.id) || (it.cat === 'son' && saved.son === it.id);
        const txt = eq ? '✅ Actif' : (owned ? (isOmega && it.prix > 0 ? '👑 Omega' : 'Equiper') : it.prix + ' pts');
        const bg = eq ? '#22c55e' : (owned ? '#38bdf8' : (total >= it.prix ? '#facc15' : '#334155'));
        const col = (eq || owned || total >= it.prix) ? '#0f172a' : '#94a3b8';
        return '<div style="display:flex;justify-content:space-between;align-items:center;background:#020617;border:1px solid ' + (eq ? '#22c55e' : '#1e293b') + ';padding:6px 8px;border-radius:7px"><span>' + it.nom + '</span><button type="button" onclick="acheterOuEquiper(\'' + it.id + '\')" style="width:auto;margin:0;padding:3px 9px;background:' + bg + ';color:' + col + ';font-weight:bold;font-size:10px;border-radius:6px">' + txt + '</button></div>';
    }).join('');
}

async function initRadarHybride() {
    const on = localStorage.getItem('picode_radar') !== 'off', btn = document.getElementById('btnRadarToggle');
    if (btn) { btn.innerText = on ? 'Radar : ON' : 'Radar : OFF'; btn.style.background = on ? '#22c55e' : '#64748b'; }
    rendreListeJoueurs(); rendreInboxLive(); majStatutReseau();
    if (!on) { if (window._mqttClient) { try { window._mqttClient.end(); } catch(e){} window._mqttClient = null; } majStatutReseau(); return; }
    if (typeof mqtt === 'undefined') { setTimeout(initRadarHybride, 1500); return; }
    if (window._mqttClient && window._mqttClient.connected) return;
    const myPub = await getMonPubId(), canal = getCanalRadar();
    const cl = mqtt.connect('wss://broker.emqx.io:8084/mqtt', {clientId:'picode_' + myPub + '_' + Math.floor(Math.random()*99999), keepalive: 10, reconnectPeriod: 1500});
    window._mqttClient = cl;
    cl.on('connect', async () => {
        const curPub = await getMonPubId();
        window._myPubId = curPub;
        cl.subscribe(canal + '/presence/+');
        cl.subscribe(canal + '/directory');
        cl.subscribe(canal + '/directory_req');
        cl.subscribe(canal + '/inbox/' + curPub);
        const fbId = localStorage.getItem('picode_pub_id');
        if (fbId && fbId !== curPub) cl.subscribe(canal + '/inbox/' + fbId);
        cl.subscribe(canal + '/parrain/' + curPub.slice(0, 6));
        cl.subscribe(canal + '/sync/' + curPub);
        cl.subscribe('picode/global/unique_picones/+');
        cl.publish(canal + '/directory_req', JSON.stringify({ reqBy: curPub }));
        setTimeout(diffuserAnnuaireGlobal, 1200);
        publierPresenceLive();
        rendreListeJoueurs();
        majStatutReseau();
    });
    cl.on('close', majStatutReseau);
    cl.on('offline', majStatutReseau);
    cl.on('message', async (tp, mg) => {
        try {
            const d = JSON.parse(mg.toString());
            const isHexId = v => typeof v === 'string' && /^[0-9a-f]{6,16}$/i.test(v);
            if (d.pubId && !isHexId(d.pubId)) return;
            if (d.fromId && !isHexId(d.fromId)) return;
            if (tp.endsWith('/directory_req') && d.reqBy !== window._myPubId) { diffuserAnnuaireGlobal(); }
            else if (tp.endsWith('/directory') && d.sender !== window._myPubId) { fusionnerAnnuaireGlobal(d.list); }
            else if (tp.includes('/presence/')) { if (d.ts && Math.abs(Date.now() - d.ts) > 86400000) return; // Tolérance présence mobile if (d.idPubJwk && d.pSig && d.ts) { try { const vk = await crypto.subtle.importKey('jwk', d.idPubJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); const okP = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, b64uToU8(d.pSig), new TextEncoder().encode('PICODE_PRES::' + d.pubId + '::' + d.user + '::' + d.ts)); if (!okP) return; } catch(e) { return; } }
                if (d.user && d.user.toLowerCase() !== 'anonyme') {
                    Object.keys(window._livePeers).forEach(k => { if (k !== d.pubId && (window._livePeers[k]?.user || '').toLowerCase() === d.user.toLowerCase()) delete window._livePeers[k]; });
                }
                window._livePeers[d.pubId] = Object.assign(d, {ts:Date.now()});
                if (d.user && d.user.toLowerCase() !== 'anonyme' && d.pubId) {
                    try {
                        const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
                        Object.keys(seen).forEach(k => { if (k !== d.pubId && (seen[k]?.user || '').toLowerCase() === (d.user || '').toLowerCase()) delete seen[k]; }); seen[d.pubId] = { user: d.user, pubId: d.pubId, lvl: d.lvl || 0, omega: Boolean(d.omega), blason: d.blason || (seen[d.pubId]?.blason || null), certifs: Array.isArray(d.certifs) ? d.certifs : (seen[d.pubId]?.certifs || []), ecdhPub: d.ecdhPub || seen[d.pubId]?.ecdhPub || null, idPubJwk: d.idPubJwk || seen[d.pubId]?.idPubJwk || null, aura: d.aura || '', cadre: d.cadre || '', lastSeen: Date.now() };
                        localStorage.setItem('picode_seen_peers', JSON.stringify(seen));
                    } catch(e) {}
                }
                rendreListeJoueurs(); if (d.pubId && d.pubId !== window._myPubId) { viderFileAttentePour(d.pubId); setTimeout(diffuserAnnuaireGlobal, 1200); }
            }
            else if (tp.includes('/parrain/') && d.fromId) {
                const w = getEtatPoints().saved;
                w.filleuls = w.filleuls || [];
                w.filleulsLog = w.filleulsLog || [];
                if (!w.filleuls.includes(d.fromId)) {
                    w.filleuls.push(d.fromId);
                    const dt = new Date().toLocaleDateString([], {day:'2-digit', month:'2-digit'}) + ' ' + new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
                    w.filleulsLog.unshift({ id: d.fromId, user: d.fromUser || 'Nouveau membre', date: dt });
                    w.bonus = (w.bonus || 0) + 200;
                    sauverWallet(w);
                    const eqSon = w.son; if (eqSon) jouerCarillonBoutique(eqSon); else jouerNotifSonore();
                    document.getElementById('res').innerText = '🎉 Filleul ' + (d.fromUser || '#' + d.fromId.slice(0,6)) + ' parraine ! +200 Pi-Points !';
                }
            }
            else if (tp.startsWith('picode/global/unique_picones/') && d && d.id) {
                verifierCertifUnique11(d).then(ok => {
                    if (!ok) return;
                    window._uniquePiconesReg = window._uniquePiconesReg || JSON.parse(localStorage.getItem('picode_unique_reg_cache') || '{}');
                    const cur = window._uniquePiconesReg[d.id];
                    if (!cur || d.ts < cur.ts) {
                        window._uniquePiconesReg[d.id] = d;
                        localStorage.setItem('picode_unique_reg_cache', JSON.stringify(window._uniquePiconesReg));
                    }
                });
            }
            else if (tp.includes('/sync/')) { fusionnerSyncCompte(d); }
            else if (tp.includes('/inbox/')) {
                (async () => {
                    if (d.e2e) {
                        const decObj = await e2eDecryptObj(d);
                        if (decObj) d = Object.assign({}, d, decObj);
                    }
                    if (!d.wavB64 && !d.texte && d.type !== 'MEDIA_CHUNK' && !d.imgUrl && !d.fileUrl) return;
                    if (d.fromId && getSocialLists().blocked.includes(d.fromId)) return;
                    if (d.type === 'MEDIA_CHUNK' && d.fid && typeof d.idx === 'number' && d.tot > 0 && d.tot <= 120) {
                        window._chunkBox = window._chunkBox || {};
                        const key = d.fromId + '_' + d.fid;
                        const b = window._chunkBox[key] || { parts: new Array(d.tot), got: 0, tot: d.tot, ts: Date.now() };
                        if (!b.parts[d.idx]) { b.parts[d.idx] = String(d.part || ''); b.got++; }
                        window._chunkBox[key] = b;
                        if (b.got < b.tot) return;
                        delete window._chunkBox[key];
                        const fullUrl = b.parts.join('');
                        if (!fullUrl.startsWith('data:')) return;
                        d = { type: 'MEDIA_FILE', from: d.from, fromId: d.fromId, fileUrl: fullUrl, nom: d.nom, mime: d.mime, tailleKo: d.tailleKo };
                    }
                    const heure = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
                    const item = (d.type === 'MEDIA_FILE' && d.fileUrl && String(d.fileUrl).startsWith('data:')) ? {dir:'in', type:'MEDIA_FILE', fileUrl:d.fileUrl, nom:d.nom||'fichier', mime:d.mime||'', tailleKo:d.tailleKo||0, heure} : (d.type === 'MEDIA_IMG' && d.imgUrl && String(d.imgUrl).startsWith('data:image/') ? {dir:'in', type:'MEDIA_IMG', imgUrl: d.imgUrl, nom: d.nom || 'visuel.png', heure} : (d.type === 'TEXTE' ? {dir:'in', type:'TEXTE', texte: d.texte, heure} : {dir:'in', type:'PICODE', wavB64: d.wavB64, heure}));
                    ajouterMsgThread(d.fromId || 'peer', d.from || 'Contact', item, true);
                })();
            }
        } catch(e) {}
    });
    if (!window._radarTimer) window._radarTimer = setInterval(() => { if (localStorage.getItem('picode_radar') !== 'off') { publierPresenceLive(); rendreListeJoueurs(); majStatutReseau(); } }, 15000);
}
async function lireInboxLive(pid, idx) {
    const item = window._threads[pid]?.msgs[idx]; if (!item || !item.wavB64) return;
    const res = document.getElementById('res');
    res.innerText = '⏳ Decodage du Pi-Code...';
    res.scrollIntoView({behavior:'smooth', block:'center'});
    try {
        const bin = atob(item.wavB64), u8 = new Uint8Array(bin.length);
        for (let i=0; i<bin.length; i++) u8[i] = bin.charCodeAt(i);
        const buf = await (new (window.AudioContext || window.webkitAudioContext)()).decodeAudioData(u8.buffer);
        await afficherMsg(await decoderWavBuffer(buf));
    } catch(e) { res.innerText = '❌ Erreur lecture audio Pi-Code'; }
}
setTimeout(() => { majBtnNotif(); appliquerCosmetiques(); majAffichagePoints(); verifierRefUrl(); initRadarHybride(); }, 600);

setTimeout(() => { if (typeof rendreListeJoueurs === 'function') rendreListeJoueurs(); if (typeof envoyerSyncCompte === 'function') setTimeout(envoyerSyncCompte, 600); }, 1000);

setTimeout(() => {
    const sel = document.getElementById('selEdAdmin');
    if (sel && !sel.querySelector('option[value="lag01"]')) {
        SCEAUX_CERTIFIES.filter(x => x.type === 'limited').forEach(it => {
            if (!sel.querySelector('option[value="' + it.id + '"]')) {
                const opt = document.createElement('option');
                opt.value = it.id;
                opt.textContent = it.nom;
                sel.appendChild(opt);
            }
        });
    }
}, 900);

setTimeout(() => {
    const inpCert = document.getElementById('codeCertifIn');
    if (inpCert && !document.getElementById('boxCessionP2P')) {
        const box = document.createElement('div');
        box.id = 'boxCessionP2P';
        box.style.cssText = 'background:#0f172a;border:1px solid #8b5cf6;border-radius:8px;padding:7px;margin:6px auto;width:95%;text-align:left;font-size:11px;color:#e2e8f0';
        box.innerHTML = '<div style="font-weight:bold;color:#c4b5fd;margin-bottom:4px">🔄 Ceder / Revendre un Sceau Rare (P2P)</div><div style="display:flex;gap:4px;flex-wrap:wrap"><select id="selCessionSceau" style="flex:1;margin:0;padding:5px;font-size:11px;background:#020617;color:#fff;border:1px solid #475569;border-radius:6px"></select><input type="text" id="idCessionDest" maxlength="6" placeholder="#ID acheteur" style="width:95px;margin:0;padding:5px;font-size:11px;background:#020617;color:#facc15;border:1px solid #475569;border-radius:6px;text-transform:uppercase"><button type="button" onclick="genererActeCessionP2P()" style="width:auto;margin:0;padding:5px 8px;background:#8b5cf6;color:#fff;font-weight:bold;font-size:10px;border-radius:6px">Ceder</button></div><div id="outActeCession" style="margin-top:4px;font-size:10px;color:#94a3b8"></div>';
        inpCert.parentElement.insertAdjacentElement('afterend', box);
    }
    const sel = document.getElementById('selCessionSceau');
    if (sel) {
        const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
        sel.innerHTML = ow.length ? ow.map(id => { const it = SCEAUX_CERTIFIES.find(x => x.id === id); return '<option value="' + id + '">' + (it ? it.nom : id.toUpperCase()) + '</option>'; }).join('') : '<option value="">Aucun sceau cessible</option>';
    }
}, 1000);

// === PHASE 3 : GALERIE DES 20 EDITIONS LIMITEES & DEFI OMEGA ===
function equiperEditionLimitee(edId) {
    localStorage.setItem('picode_avatar', edId);
    if (typeof majPasseport === 'function') majPasseport(); if (typeof majSelecteurCession === 'function') majSelecteurCession();
    if (typeof ouvrirProfil === 'function') ouvrirProfil();
    rendreGalerieEditionsLimitees(); if (typeof majSelecteurCession === 'function') majSelecteurCession();
}
async function commanderEditionLimitee(edId, edNom) {
    const myId = (await getMonPubId()).slice(0, 6);
    const seen = JSON.parse(localStorage.getItem('picode_seen_peers') || '{}');
    const lockId = Object.keys(seen).find(k => (seen[k]?.user || '').toLowerCase().startsWith('lock'));
    const msgTxt = '💎 Demande Edition Limitee : ' + edNom + ' (' + edId.toUpperCase() + ') pour mon ID #' + myId;
    const modal = document.getElementById('modalProfil'); if (modal) modal.style.display = 'none';
    const boxMsg = document.getElementById('msgIn'); if (boxMsg) boxMsg.value = msgTxt;
    if (lockId) {
        selectionnerCible(lockId, 'lockss');
        basculerInbox(true);
        document.getElementById('res').innerText = '💎 Demande preparee pour LOCKSS ! Clique sur Envoyer Message Clair.';
    } else {
        try { await navigator.clipboard.writeText(msgTxt); } catch(e) {}
        document.getElementById('res').innerText = '📋 Demande copiee (' + msgTxt + ') ! Active Radar Live pour l envoyer a LOCKSS.';
    }
}
async function partagerDefiOmega() {
    const code = await getMonCodeParrain();
    const remote = 'https://github.io' + code;
    const url = window.location.origin.startsWith('http') ? (window.location.origin + window.location.pathname + '?ref=' + code) : remote;
    const txt = '🔐 Defi Cryptographique OMEGA SEAL (5 niveaux : Matrice 4 couleurs + Audio 600-1800 Hz + BBP Pi). Qui arrivera a debloquer le Sceau Omega ? 👉 ' + url;
    if (navigator.share) { try { await navigator.share({ title: 'Pi-Code Pro - Omega Seal', text: txt, url }); return; } catch(e) {} }
    try { await navigator.clipboard.writeText(txt); } catch(e) {}
    document.getElementById('res').innerText = '🏆 Invitation Defi Omega Seal copiee ! Colle-la sur tes reseaux.';
}
function rendreGalerieEditionsLimitees() {
    const wrap = document.getElementById('galerieEditionsBox');
    if (!wrap) return;
    const ow = JSON.parse(localStorage.getItem('picode_editions') || '[]');
    const limited = SCEAUX_CERTIFIES.filter(x => x.type === 'limited');
    wrap.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span style="font-weight:bold;color:#facc15;font-size:12px">🎨 Catalogue Editions Limitees (' + ow.length + '/' + limited.length + ')</span><button type="button" onclick="partagerDefiOmega()" style="width:auto;margin:0;padding:3px 7px;background:#8b5cf6;color:#fff;font-size:10px;font-weight:bold;border-radius:6px">🏆 Defi Omega</button></div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;max-height:165px;overflow-y:auto;padding-right:2px">' +
        limited.map(it => {
            const has = ow.includes(it.id);
            const action = has ? 'equiperEditionLimitee(\'' + it.id + '\')' : 'commanderEditionLimitee(\'' + it.id + '\',\'' + it.nom.replace(/'/g, '') + '\')';
            const badge = has ? '<span style="color:#22c55e;font-weight:bold">✅ Equiper</span>' : '<span style="color:#38bdf8">📩 Acquerir</span>';
            return '<div onclick="' + action + '" style="background:#020617;border:1px solid ' + (has ? '#22c55e' : '#334155') + ';border-radius:7px;padding:4px;text-align:center;cursor:pointer"><img src="' + it.img + '" style="width:40px;height:40px;image-rendering:pixelated;border-radius:4px;display:block;margin:0 auto 2px auto"><div style="font-size:8px;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + it.id.toUpperCase() + '</div><div style="font-size:8px;margin-top:1px">' + badge + '</div></div>';
        }).join('') + '</div>';
}
setTimeout(() => {
    const pBox = document.getElementById('boxCessionP2P') || document.getElementById('galeriePicones');
    if (pBox && !document.getElementById('galerieEditionsBox')) {
        const div = document.createElement('div');
        div.id = 'galerieEditionsBox';
        div.style.cssText = 'background:#0f172a;border:1px solid #facc15;border-radius:8px;padding:7px;margin:6px auto;width:95%;text-align:left';
        pBox.insertAdjacentElement('afterend', div);
    }
    rendreGalerieEditionsLimitees(); if (typeof majSelecteurCession === 'function') majSelecteurCession();
}, 1100);

setTimeout(() => {
    const pDetails = document.getElementById('profilDetails');
    if (pDetails && !document.getElementById('btnForceSync')) {
        const btn = document.createElement('button');
        btn.id = 'btnForceSync';
        btn.type = 'button';
        btn.innerText = '🔄 Synchroniser mes appareils maintenant';
        btn.style.cssText = 'width:95%;margin:6px auto;padding:8px;background:#0ea5e9;color:#0f172a;font-weight:bold;font-size:12px;border-radius:8px;cursor:pointer';
        btn.onclick = async () => {
            btn.innerText = '⏳ Synchronisation en cours...';
            await envoyerSyncCompte(false);
            setTimeout(() => { btn.innerText = '✅ Sync envoyee ! (Ouvre l autre appareil en meme temps)'; }, 600);
        };
        pDetails.insertAdjacentElement('afterend', btn);
    }
}, 900);

async function activerAntiVeilleMobile() {
    try {
        if ('wakeLock' in navigator && localStorage.getItem('picode_radar') !== 'off' && !window._wakeLock) {
            window._wakeLock = await navigator.wakeLock.request('screen');
            window._wakeLock.addEventListener('release', () => { window._wakeLock = null; });
        }
    } catch(e) {}
}
document.addEventListener('click', activerAntiVeilleMobile, { once: false });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') activerAntiVeilleMobile(); });

setInterval(() => {
    if (localStorage.getItem('picode_radar') !== 'off' && window._mqttClient && window._mqttClient.connected && window._myPubId) {
        try { window._mqttClient.publish(getCanalRadar() + '/ping/' + window._myPubId, '1', { qos: 0 }); } catch(e) {}
    }
}, 8000);

// === BULLE DE DISCUSSION DEPLACABLE + FENETRE FLOTTANTE ALWAYS-ON-TOP ===
function initBulleActive() {
    if (document.getElementById('picodeBubbleWrap')) return;
    const wrap = document.createElement('div');
    wrap.id = 'picodeBubbleWrap';
    wrap.style.cssText = 'position:fixed;bottom:18px;right:16px;z-index:9997;display:flex;flex-direction:column;align-items:flex-end;gap:6px;touch-action:none';

    const b = document.createElement('div');
    b.id = 'picodeBubbleBtn';
    b.style.cssText = 'background:#0f172a;border:2px solid #22c55e;color:#f8fafc;padding:10px 14px;border-radius:999px;font-size:12px;font-weight:bold;box-shadow:0 6px 20px rgba(0,0,0,0.7);cursor:grab;display:flex;align-items:center;gap:6px;user-select:none';
    b.innerHTML = '💬 <span id="bubbleBadge" style="color:#22c55e">Chat Live</span>';

    const pipBtn = document.createElement('button');
    pipBtn.type = 'button';
    pipBtn.innerText = '🪟 Detacher Bulle (PC/Chrome)';
    pipBtn.style.cssText = 'width:auto;margin:0;padding:5px 10px;font-size:10px;background:#1e293b;color:#38bdf8;border:1px solid #38bdf8;border-radius:999px;cursor:pointer';
    pipBtn.onclick = (e) => { e.stopPropagation(); ouvrirFenetreFlottantePip(); };

    let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
    const startDrag = (cx, cy) => {
        dragging = true; moved = false;
        const rect = wrap.getBoundingClientRect();
        sx = cx; sy = cy; ox = rect.left; oy = rect.top;
        wrap.style.right = 'auto'; wrap.style.bottom = 'auto';
        wrap.style.left = ox + 'px'; wrap.style.top = oy + 'px';
    };
    const moveDrag = (cx, cy) => {
        if (!dragging) return;
        if (Math.abs(cx - sx) > 5 || Math.abs(cy - sy) > 5) moved = true;
        wrap.style.left = Math.max(4, Math.min(window.innerWidth - 130, ox + (cx - sx))) + 'px';
        wrap.style.top = Math.max(4, Math.min(window.innerHeight - 60, oy + (cy - sy))) + 'px';
    };
    const endDrag = () => {
        if (dragging && !moved) {
            activerMaintienFond();
            basculerInbox(true);
            const dr = document.getElementById('inboxPanel');
            if (dr) dr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        dragging = false;
    };
    b.addEventListener('mousedown', e => startDrag(e.clientX, e.clientY));
    window.addEventListener('mousemove', e => moveDrag(e.clientX, e.clientY));
    window.addEventListener('mouseup', endDrag);
    b.addEventListener('touchstart', e => { const t = e.touches[0]; startDrag(t.clientX, t.clientY); }, { passive: true });
    window.addEventListener('touchmove', e => { if (dragging) { const t = e.touches[0]; moveDrag(t.clientX, t.clientY); } }, { passive: true });
    window.addEventListener('touchend', endDrag);

    wrap.appendChild(b);
    if ('documentPictureInPicture' in window) wrap.appendChild(pipBtn);
    document.body.appendChild(wrap);
    activerMaintienFond();
}
async function ouvrirFenetreFlottantePip() {
    if (!('documentPictureInPicture' in window)) return;
    try {
        const pipWin = await window.documentPictureInPicture.requestWindow({ width: 340, height: 420 });
        pipWin.document.body.style.cssText = 'margin:0;padding:10px;background:#0f172a;color:#f8fafc;font-family:sans-serif;font-size:12px';
        pipWin.document.body.innerHTML = '<div style="font-weight:bold;color:#facc15;margin-bottom:8px">💬 Pi-Code Chat Flottant (En ligne)</div><div id="pipMsgs" style="height:280px;overflow-y:auto;background:#020617;padding:8px;border-radius:8px;border:1px solid #334155;margin-bottom:8px"></div><div style="display:flex;gap:4px"><input id="pipIn" placeholder="Ecrire un message..." style="flex:1;padding:8px;border-radius:6px;border:none;background:#1e293b;color:#fff"><button id="pipSend" style="padding:8px 12px;border-radius:6px;border:none;background:#22c55e;color:#0f172a;font-weight:bold;cursor:pointer">Envoyer</button></div>';
        const syncPip = () => {
            if (pipWin.closed) return;
            const box = pipWin.document.getElementById('pipMsgs');
            const pid = window._activeThread || Object.keys(window._threads || {})[0];
            if (pid && window._threads[pid]) {
                box.innerHTML = '<div style="color:#38bdf8;margin-bottom:4px">Avec : <b>' + escHtml(window._threads[pid].user) + '</b></div>' +
                    window._threads[pid].msgs.slice(-12).map(m => '<div style="margin:4px 0;padding:5px 7px;border-radius:6px;background:' + (m.dir==='out'?'#1d4ed8':'#1e293b') + '">' + escHtml(m.texte || '🔐 Pi-Code') + ' <small style="opacity:0.7">(' + m.heure + ')</small></div>').join('');
                box.scrollTop = box.scrollHeight;
            } else {
                box.innerHTML = '<span style="color:#94a3b8">Selectionne un contact dans Pi-Code Pro pour discuter ici.</span>';
            }
        };
        pipWin.document.getElementById('pipSend').onclick = async () => {
            const val = pipWin.document.getElementById('pipIn').value.trim();
            if (!val) return;
            document.getElementById('msgIn').value = val;
            pipWin.document.getElementById('pipIn').value = '';
            await envoyerClairCible();
            syncPip();
        };
        const tmr = setInterval(() => { if (pipWin.closed) clearInterval(tmr); else syncPip(); }, 1000);
        syncPip();
    } catch(e) {}
}
async function activerMaintienFond() {
    try {
        if ('wakeLock' in navigator && !window._wakeLock) {
            window._wakeLock = await navigator.wakeLock.request('screen');
            window._wakeLock.addEventListener('release', () => { window._wakeLock = null; });
        }
    } catch(e) {}
    try {
        if (!window._keepAliveAudio) {
            const AC = window.AudioContext || window.webkitAudioContext;
            const ctx = new AC();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = 120;
            gain.gain.value = 0.0001;
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            window._keepAliveAudio = ctx;
        } else if (window._keepAliveAudio.state === 'suspended') {
            await window._keepAliveAudio.resume();
        }
    } catch(e) {}
}
setTimeout(initBulleActive, 800);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') activerMaintienFond(); });
