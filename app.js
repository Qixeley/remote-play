// Signaling server URL — change this if you host your own
// For local testing: ws://localhost:8080
// For internet: wss://your-server.com
const SIGNALING_URL = 'wss://remote-play-signaling.glitch.me'; // example; replace with your own or run locally

let ws = null;
let pc = null;
let dataChannel = null;
let remoteVideo = document.getElementById('remote-video');
let pairingScreen = document.getElementById('pairing-screen');
let mirrorScreen = document.getElementById('mirror-screen');
let statusEl = document.getElementById('status');

// STUN servers for local + internet
const iceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

function setStatus(msg) {
  statusEl.textContent = msg;
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// Tabs
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab + '-panel').classList.add('active');
  });
});

document.getElementById('connect-btn').addEventListener('click', () => {
  const code = document.getElementById('pair-code').value.trim().toUpperCase();
  if (code.length !== 6) {
    setStatus('Please enter a 6-digit code');
    return;
  }
  connect(code);
});

document.getElementById('pair-code').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') document.getElementById('connect-btn').click();
});

// QR Scanner (optional, requires camera)
let qrScanner = null;
document.querySelector('[data-tab="qr"]').addEventListener('click', async () => {
  if (!qrScanner) {
    const video = document.createElement('video');
    video.style.width = '100%';
    document.getElementById('qr-reader').appendChild(video);
    qrScanner = new QrScanner(video, result => {
      const code = result.data;
      if (code && code.length === 6) {
        qrScanner.stop();
        document.getElementById('pair-code').value = code;
        connect(code);
      }
    }, { returnDetailedScanResult: true });
  }
  await qrScanner.start();
});

async function connect(code) {
  setStatus('Connecting to signaling server...');
  ws = new WebSocket(SIGNALING_URL);

  ws.onopen = () => {
    setStatus('Joining session...');
    ws.send(JSON.stringify({ type: 'join-session', code }));
  };

  ws.onmessage = async (event) => {
    const msg = JSON.parse(event.data);
    console.log('Signal:', msg.type);

    if (msg.type === 'joined') {
      setStatus('Connected to phone. Starting WebRTC...');
      await startWebRTC();
    } else if (msg.type === 'offer') {
      await pc.setRemoteDescription(new RTCSessionDescription(msg));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', sdp: answer.sdp }));
    } else if (msg.type === 'ice-candidate') {
      if (msg.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      }
    } else if (msg.type === 'error') {
      setStatus('Error: ' + msg.message);
    } else if (msg.type === 'peer-disconnected') {
      setStatus('Phone disconnected');
      disconnect();
    }
  };

  ws.onerror = () => setStatus('Signaling connection failed');
  ws.onclose = () => setStatus('Signaling closed');
}

async function startWebRTC() {
  pc = new RTCPeerConnection({ iceServers });

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      ws.send(JSON.stringify({ type: 'ice-candidate', candidate: event.candidate }));
    }
  };

  pc.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
    showScreen('mirror-screen');
    setStatus('Connected');
  };

  pc.ondatachannel = (event) => {
    dataChannel = event.channel;
    dataChannel.onmessage = (e) => {
      // Handle stats or other from phone if needed
      console.log('Data from phone:', e.data);
    };
  };

  // Create data channel for input (we create it so phone can use it)
  dataChannel = pc.createDataChannel('input', { ordered: true });
  dataChannel.onopen = () => console.log('Data channel open');

  // Request offer from phone? Wait, typically phone creates offer since it has the media.
  // In our server, phone will send offer after controller joins.
  // For now, we wait for offer.
}

// Input handling
const videoContainer = document.getElementById('video-container');

function sendInput(data) {
  if (dataChannel && dataChannel.readyState === 'open') {
    dataChannel.send(JSON.stringify(data));
  }
}

function getNormalizedCoords(e) {
  const rect = remoteVideo.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width;
  const y = (e.clientY - rect.top) / rect.height;
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}

videoContainer.addEventListener('mousedown', (e) => {
  const coords = getNormalizedCoords(e);
  sendInput({ type: 'touch', action: 'down', ...coords, button: e.button });
});

videoContainer.addEventListener('mousemove', (e) => {
  if (e.buttons > 0) {
    const coords = getNormalizedCoords(e);
    sendInput({ type: 'touch', action: 'move', ...coords });
  }
});

videoContainer.addEventListener('mouseup', (e) => {
  const coords = getNormalizedCoords(e);
  sendInput({ type: 'touch', action: 'up', ...coords });
});

// Keyboard
document.addEventListener('keydown', (e) => {
  if (document.activeElement.tagName === 'INPUT') return;
  sendInput({ type: 'key', action: 'down', key: e.key, code: e.code });
  e.preventDefault();
});

document.addEventListener('keyup', (e) => {
  if (document.activeElement.tagName === 'INPUT') return;
  sendInput({ type: 'key', action: 'up', key: e.key, code: e.code });
});

// Gamepad
function pollGamepad() {
  const gamepads = navigator.getGamepads();
  for (let gp of gamepads) {
    if (!gp) continue;
    const buttons = Array.from(gp.buttons).map(b => b.pressed ? 1 : 0);
    const axes = Array.from(gp.axes);
    sendInput({ type: 'gamepad', id: gp.id, buttons, axes });
  }
  requestAnimationFrame(pollGamepad);
}
requestAnimationFrame(pollGamepad);

// Controls
document.getElementById('disconnect-btn').addEventListener('click', disconnect);
document.getElementById('fullscreen-btn').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen();
  } else {
    document.exitFullscreen();
  }
});

document.getElementById('screenshot-btn').addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  canvas.width = remoteVideo.videoWidth;
  canvas.height = remoteVideo.videoHeight;
  canvas.getContext('2d').drawImage(remoteVideo, 0, 0);
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = 'screenshot.png';
  a.click();
});

function disconnect() {
  if (pc) pc.close();
  if (ws) ws.close();
  remoteVideo.srcObject = null;
  showScreen('pairing-screen');
  setStatus('Disconnected');
}

// Stats (simple)
setInterval(() => {
  if (!pc) return;
  pc.getStats().then(stats => {
    stats.forEach(report => {
      if (report.type === 'inbound-rtp' && report.kind === 'video') {
        document.getElementById('bitrate').textContent = `Bitrate: ${Math.round((report.bytesReceived || 0) / 1000)} KB/s`;
      }
    });
  });
}, 2000);
