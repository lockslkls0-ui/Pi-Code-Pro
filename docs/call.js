// === MODULE APPEL AUDIO & VIDEO P2P WEBRTC (ISOLE & SANS SERVEUR) ===
(function() {
    const ICE_CFG = {
        iceServers: Array.of({ urls: "stun:stun.cloudflare.com:3478" })
    };

    window._rtcPeer = null;
    window._localStream = null;
    window._callPeerId = null;
    window._callPeerName = null;
    window._callWithVideo = false;
    window._incomingOffer = null;
    window._ringTimer = null;

    function injecterUiAppel() {
        if (document.getElementById('picodeCallModal')) return;
        const cibleBox = document.getElementById('cibleBox');
        if (cibleBox && !document.getElementById('btnCallAudio')) {
            const actWrap = document.createElement('span');
            actWrap.style.cssText = 'display:inline-flex;gap:4px;align-items:center;margin-left:auto;margin-right:6px';
            actWrap.innerHTML =
                '<button type="button" id="btnCallAudio" title="Appel Vocal Direct" style="width:auto;margin:0;padding:3px 7px;background:#22c55e;color:#0f172a;font-weight:bold;font-size:11px;border-radius:6px">📞</button>' +
                '<button type="button" id="btnCallVideo" title="Appel Video Direct" style="width:auto;margin:0;padding:3px 7px;background:#38bdf8;color:#0f172a;font-weight:bold;font-size:11px;border-radius:6px">📹</button>';
            const closeBtn = cibleBox.querySelector('button');
            if (closeBtn) cibleBox.insertBefore(actWrap, closeBtn);
            else cibleBox.appendChild(actWrap);
            document.getElementById('btnCallAudio').onclick = (e) => { e.stopPropagation(); demarrerAppel(false); };
            document.getElementById('btnCallVideo').onclick = (e) => { e.stopPropagation(); demarrerAppel(true); };
        }
        const modal = document.createElement('div');
        modal.id = 'picodeCallModal';
        modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(2,6,23,0.95);z-index:10050;padding:14px;flex-direction:column;align-items:center;justify-content:center;color:#f8fafc;font-family:sans-serif';
        modal.innerHTML =
            '<div style="background:#0f172a;border:2px solid #38bdf8;border-radius:16px;padding:14px;max-width:440px;width:100%;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.8)">' +
                '<div id="callHeader" style="font-size:15px;font-weight:bold;color:#facc15;margin-bottom:4px">📞 Appel P2P Chiffre</div>' +
                '<div id="callSubStatus" style="font-size:12px;color:#38bdf8;margin-bottom:10px">Initialisation...</div>' +
                '<div id="videoStage" style="position:relative;width:100%;height:290px;background:#020617;border-radius:12px;overflow:hidden;border:1px solid #334155;margin-bottom:10px;display:none">' +
                    '<video id="remoteVideo" autoplay playsinline style="width:100%;height:100%;object-fit:cover"></video>' +
                    '<video id="localVideo" autoplay playsinline muted style="position:absolute;bottom:8px;right:8px;width:96px;height:128px;object-fit:cover;border-radius:8px;border:2px solid #facc15;background:#1e293b"></video>' +
                '</div>' +
                '<audio id="remoteAudio" autoplay></audio>' +
                '<div id="incomingCallControls" style="display:none;gap:10px;justify-content:center;margin-top:8px">' +
                    '<button type="button" id="btnAcceptCall" style="flex:1;margin:0;padding:12px;background:#22c55e;color:#0f172a;font-weight:bold;border-radius:10px;font-size:14px">✅ Decrocher</button>' +
                    '<button type="button" id="btnRejectCall" style="flex:1;margin:0;padding:12px;background:#f43f5e;color:#fff;font-weight:bold;border-radius:10px;font-size:14px">❌ Refuser</button>' +
                '</div>' +
                '<div id="activeCallControls" style="display:flex;gap:8px;justify-content:center;margin-top:8px">' +
                    '<button type="button" id="btnMuteMic" style="flex:1;margin:0;padding:10px;background:#334155;color:#fff;font-weight:bold;border-radius:10px;font-size:12px">🎙️ Micro ON</button>' +
                    '<button type="button" id="btnToggleCam" style="flex:1;margin:0;padding:10px;background:#334155;color:#fff;font-weight:bold;border-radius:10px;font-size:12px">📷 Cam ON</button>' +
                    '<button type="button" id="btnHangup" style="flex:1;margin:0;padding:10px;background:#f43f5e;color:#fff;font-weight:bold;border-radius:10px;font-size:12px">📵 Raccrocher</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);
        document.getElementById('btnAcceptCall').onclick = accepterAppelEntrant;
        document.getElementById('btnRejectCall').onclick = () => terminerAppel(true);
        document.getElementById('btnHangup').onclick = () => terminerAppel(true);
        document.getElementById('btnMuteMic').onclick = basculerMicroAppel;
        document.getElementById('btnToggleCam').onclick = basculerCamAppel;
    }

    function jouerSonnerieAppel() {
        stopperSonnerieAppel();
        const bip = () => {
            try {
                if (navigator.vibrate) navigator.vibrate(Array.of(300, 150, 300));
                const AC = window.AudioContext || window.webkitAudioContext;
                const ctx = new AC();
                const osc = ctx.createOscillator(), g = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(660, ctx.currentTime);
                osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
                g.gain.setValueAtTime(0.15, ctx.currentTime);
                g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
                osc.connect(g); g.connect(ctx.destination);
                osc.start(); osc.stop(ctx.currentTime + 0.45);
            } catch(e) {}
        };
        bip();
        window._ringTimer = setInterval(bip, 2200);
    }

    function jouerTonaliteAttente() {
        stopperSonnerieAppel();
        const tuut = () => {
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                const ctx = new AC();
                const osc = ctx.createOscillator(), g = ctx.createGain();
                osc.type = "sine";
                osc.frequency.value = 440;
                g.gain.setValueAtTime(0.08, ctx.currentTime);
                g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
                osc.connect(g); g.connect(ctx.destination);
                osc.start(); osc.stop(ctx.currentTime + 0.9);
            } catch(e) {}
        };
        tuut();
        window._ringTimer = setInterval(tuut, 3000);
    }

    function stopperSonnerieAppel() {
        if (window._ringTimer) { clearInterval(window._ringTimer); window._ringTimer = null; }
    }

    async function envoyerSignalRtc(destId, payload) {
        if (!window._mqttClient || !window._mqttClient.connected) return;
        const isAuth = Boolean(localStorage.getItem('picode_pseudo') && localStorage.getItem('picode_acc_hash'));
        const from = isAuth ? localStorage.getItem('picode_pseudo').trim() : 'Anonyme';
        const fromId = await getMonPubId();
        const msg = Object.assign({ type: 'RTC_SIGNAL', from, fromId, ts: Date.now() }, payload);
        window._mqttClient.publish(getCanalRadar() + '/rtc/' + destId, JSON.stringify(msg), { qos: 1 });
    }

    async function preparerPeerConnection(destId, withVideo) {
        const pc = new RTCPeerConnection(ICE_CFG);
        window._rtcPeer = pc;
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: withVideo ? { facingMode: 'user', width: { ideal: 640 } } : false
        });
        window._localStream = stream;
        stream.getTracks().forEach(track => pc.addTrack(track, stream));
        const lv = document.getElementById('localVideo');
        if (lv && withVideo) { lv.srcObject = stream; lv.style.display = 'block'; }
        else if (lv) { lv.style.display = 'none'; }
        pc.ontrack = (ev) => {
            const remStream = ev.streams && ev.streams[0];
            if (!remStream) return;
            const rv = document.getElementById('remoteVideo');
            const ra = document.getElementById('remoteAudio');
            if (remStream.getVideoTracks().length > 0 && rv) {
                document.getElementById('videoStage').style.display = 'block';
                rv.srcObject = remStream;
            }
            if (ra) ra.srcObject = remStream;
        };
        pc.onicecandidate = (ev) => {
            if (ev.candidate) envoyerSignalRtc(destId, { rtcKind: 'CANDIDATE', candidate: ev.candidate });
        };
        pc.onconnectionstatechange = () => {
            const st = pc.connectionState;
            const sub = document.getElementById('callSubStatus');
            if (st === 'connected' && sub) {
                stopperSonnerieAppel();
                sub.innerText = '🟢 Connecte en direct P2P (Chiffre)';
            } else if ((st === 'disconnected' || st === 'failed' || st === 'closed') && window._rtcPeer) {
                terminerAppel(false);
            }
        };
        return pc;
    }

    async function demarrerAppel(withVideo) {
        injecterUiAppel();
        if (!window._targetPeer) { document.getElementById('res').innerText = '⚠️ Selectionne d abord un contact dans le Radar !'; return; }
        if (!window._mqttClient || !window._mqttClient.connected) { document.getElementById('res').innerText = '⚠️ Radar Live non connecte.'; return; }
        const destId = resoudreTargetPubId(window._targetPeer);
        window._callPeerId = destId; window._callPeerName = window._targetPeer.user; window._callWithVideo = withVideo;
        document.getElementById('picodeCallModal').style.display = 'flex';
        document.getElementById('incomingCallControls').style.display = 'none';
        document.getElementById('activeCallControls').style.display = 'flex';
        document.getElementById('videoStage').style.display = withVideo ? 'block' : 'none';
        document.getElementById('btnToggleCam').style.display = withVideo ? 'block' : 'none';
        document.getElementById('callHeader').innerText = (withVideo ? '📹 Appel Video avec ' : '📞 Appel Vocal avec ') + window._callPeerName;
        document.getElementById('callSubStatus').innerText = '📡 Appel en cours... En attente de reponse...';
        try {
            const pc = await preparerPeerConnection(destId, withVideo);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await envoyerSignalRtc(destId, { rtcKind: 'OFFER', sdp: offer, withVideo });
            jouerTonaliteAttente();
        } catch (err) {
            document.getElementById('callSubStatus').innerText = '❌ Acces Micro/Camera refuse : ' + err.message;
            setTimeout(() => terminerAppel(true), 2200);
        }
    }

    async function accepterAppelEntrant() {
        stopperSonnerieAppel();
        const inc = window._incomingOffer;
        if (!inc) return;
        window._incomingOffer = null;
        document.getElementById('incomingCallControls').style.display = 'none';
        document.getElementById('activeCallControls').style.display = 'flex';
        document.getElementById('videoStage').style.display = inc.withVideo ? 'block' : 'none';
        document.getElementById('btnToggleCam').style.display = inc.withVideo ? 'block' : 'none';
        document.getElementById('callSubStatus').innerText = '⏳ Connexion audio/video en cours...';
        try {
            const pc = await preparerPeerConnection(inc.fromId, inc.withVideo);
            await pc.setRemoteDescription(new RTCSessionDescription(inc.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await envoyerSignalRtc(inc.fromId, { rtcKind: 'ANSWER', sdp: answer });
        } catch (err) {
            document.getElementById('callSubStatus').innerText = '⚠️ Micro iOS bloque : ouvre le lien dans Safari (bouton aA -> Autoriser Micro).';
        }
    }

    function terminerAppel(notifyPeer) {
        stopperSonnerieAppel();
        if (notifyPeer && window._callPeerId) envoyerSignalRtc(window._callPeerId, { rtcKind: 'HANGUP' });
        if (window._localStream) { window._localStream.getTracks().forEach(t => t.stop()); window._localStream = null; }
        if (window._rtcPeer) { try { window._rtcPeer.close(); } catch(e) {} window._rtcPeer = null; }
        window._callPeerId = null; window._incomingOffer = null;
        const modal = document.getElementById('picodeCallModal');
        if (modal) modal.style.display = 'none';
    }

    function basculerMicroAppel() {
        if (!window._localStream) return;
        const tracks = window._localStream.getAudioTracks();
        if (!tracks.length) return;
        tracks[0].enabled = !tracks[0].enabled;
        const btn = document.getElementById('btnMuteMic');
        if (btn) { btn.innerText = tracks[0].enabled ? '🎙️ Micro ON' : '🔇 Micro Coupe'; btn.style.background = tracks[0].enabled ? '#334155' : '#f59e0b'; }
    }

    function basculerCamAppel() {
        if (!window._localStream) return;
        const tracks = window._localStream.getVideoTracks();
        if (!tracks.length) return;
        tracks[0].enabled = !tracks[0].enabled;
        const btn = document.getElementById('btnToggleCam');
        if (btn) { btn.innerText = tracks[0].enabled ? '📷 Cam ON' : '🚫 Cam Coupee'; btn.style.background = tracks[0].enabled ? '#334155' : '#f59e0b'; }
    }

    async function traiterSignalRtcEntrant(d) {
        injecterUiAppel();
        if (d.rtcKind === 'OFFER') {
            if (window._rtcPeer) { envoyerSignalRtc(d.fromId, { rtcKind: 'HANGUP' }); return; }
            window._callPeerId = d.fromId; window._callPeerName = d.from || 'Contact'; window._callWithVideo = Boolean(d.withVideo); window._incomingOffer = d;
            document.getElementById('picodeCallModal').style.display = 'flex';
            document.getElementById('videoStage').style.display = 'none';
            document.getElementById('activeCallControls').style.display = 'none';
            document.getElementById('incomingCallControls').style.display = 'flex';
            document.getElementById('callHeader').innerText = (d.withVideo ? '📹 Appel Video Entrant' : '📞 Appel Vocal Entrant');
            document.getElementById('callSubStatus').innerText = 'De : ' + window._callPeerName + ' (#' + d.fromId.slice(0,6) + ')';
            jouerSonnerieAppel();
            if (typeof envoyerNotifSysteme === 'function') envoyerNotifSysteme((d.withVideo ? '📹 Appel Video' : '📞 Appel Vocal') + ' de ' + window._callPeerName, 'Appuie pour decrocher', d.fromId);
        } else if (d.rtcKind === 'ANSWER' && window._rtcPeer) {
            stopperSonnerieAppel();
            await window._rtcPeer.setRemoteDescription(new RTCSessionDescription(d.sdp));
            document.getElementById('callSubStatus').innerText = '🟢 En communication...';
        } else if (d.rtcKind === 'CANDIDATE' && window._rtcPeer && d.candidate) {
            try { await window._rtcPeer.addIceCandidate(new RTCIceCandidate(d.candidate)); } catch(e) {}
        } else if (d.rtcKind === 'HANGUP') {
            terminerAppel(false);
            const res = document.getElementById('res');
            if (res) res.innerText = '📵 Appel termine par le correspondant.';
        }
    }

    function attacherEcouteRtc() {
        injecterUiAppel();
        const cl = window._mqttClient;
        if (!cl || !cl.connected || cl._rtcHooked) return;
        cl._rtcHooked = true;
        getMonPubId().then(myPub => cl.subscribe(getCanalRadar() + '/rtc/' + myPub));
        cl.on('message', (tp, mg) => {
            if (!tp.includes('/rtc/')) return;
            try {
                const d = JSON.parse(mg.toString());
                if (d && d.type === 'RTC_SIGNAL') traiterSignalRtcEntrant(d);
            } catch(e) {}
        });
    }
    setInterval(attacherEcouteRtc, 2000);
})();

// === MAINTIEN RESEAU & SONNERIE ECRAN VERROUILLE (MEDIA SESSION) ===
(function() {
    function activerMediaSessionAppel() {
        try {
                const wavB64 = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
                const a = new Audio(wavB64);
                a.loop = true;
                a.volume = 0.01;
                a.play().catch(() => {});
                window._bgKeepAudio = a;
            } else if (window._bgKeepAudio.paused) {
                window._bgKeepAudio.play().catch(() => {});
            }
        } catch(e) {}
        if ('mediaSession' in navigator) {
            try {
                navigator.mediaSession.metadata = new MediaMetadata({
                    title: 'Pi-Code Pro — Ligne Directe Active',
                    artist: 'En attente messages & appels P2P',
                    album: 'Radar Live'
                });
                navigator.mediaSession.playbackState = 'playing';
                navigator.mediaSession.setActionHandler('play', () => { window._bgKeepAudio && window._bgKeepAudio.play(); });
                navigator.mediaSession.setActionHandler('pause', () => { window._bgKeepAudio && window._bgKeepAudio.play(); });
            } catch(e) {}
        }
    }
    document.addEventListener('click', activerMediaSessionAppel, { once: true });
})();
