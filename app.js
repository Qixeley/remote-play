let ws = null;
let remoteVideo = document.getElementById('remote-video');
let statusEl = document.getElementById('status');
let phoneIpInput = document.getElementById('phone-ip');

// Remember last IP
const lastIp = localStorage.getItem('remoteplay_ip');
if (lastIp) phoneIpInput.value = lastIp;

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.style.color = isError ? '#ff4d6d' : '';
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

document.getElementById('connect-btn').addEventListener('click', connect);
phoneIpInput.addEventListener('keypress', e => {
  if (e.key === 'Enter') connect();
});

function connect() {
  const ip = phoneIpInput.value.trim();
  if (!ip) {
    setStatus('Enter the phone IP address', true);
    return;
  }

  localStorage.setItem('remoteplay_ip', ip);
  setStatus('Connecting...');

  // Direct WebSocket to the phone (like RemotePhone)
  // Phone should be running a WebSocket server on port 8765
  const url = `ws://${ip}:8765`;
  ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';

  ws.onopen = () => {
    setStatus('Connected — waiting for video...');
    showScreen('mirror-screen');
  };

  ws.onmessage = (event) => {
    if (typeof event.data === 'string') {
      handleControlMessage(event.data);
    } else {
      // Binary = video frame (H.264 or WebRTC-style)
      handleVideoFrame(event.data);
    }
  };

  ws.onerror = () => setStatus('Connection failed. Is the phone sharing and on the same network?', true);
  ws.onclose = () => {
    setStatus('Disconnected');
    showScreen('pairing-screen');
  };
}

function handleControlMessage(data) {
  try {
    const msg = JSON.parse(data);
    if (msg.type === 'status') setStatus(msg.message);
    if (msg.type === 'error') setStatus(msg.message, true);
  } catch (e) {}
}

function handleVideoFrame(data) {
  // Placeholder: in a full implementation this would feed a MediaSource or WebCodecs decoder
  // For now we just acknowledge the stream is active
  document.getElementById('fps').textContent = 'Streaming';
}

function sendInput(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

// Input → phone
const videoContainer = document.getElementById('video-container');

function getCoords(e) {
  const rect = remoteVideo.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
  };
}

videoContainer.addEventListener('pointerdown', e => {
  sendInput({ type: 'touch', action: 'down', ...getCoords(e) });
});
videoContainer.addEventListener('pointermove', e => {
  if (e.buttons > 0) sendInput({ type: 'touch', action: 'move', ...getCoords(e) });
});
videoContainer.addEventListener('pointerup', e => {
  sendInput({ type: 'touch', action: 'up', ...getCoords(e) });
});

document.addEventListener('keydown', e => {
  if (document.activeElement === phoneIpInput) return;
  sendInput({ type: 'key', action: 'down', key: e.key, code: e.code });
});
document.addEventListener('keyup', e => {
  if (document.activeElement === phoneIpInput) return;
  sendInput({ type: 'key', action: 'up', key: e.key, code: e.code });
});

// Controls
document.getElementById('disconnect-btn').addEventListener('click', () => {
  if (ws) ws.close();
});

document.getElementById('fullscreen-btn').addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen();
  else document.exitFullscreen();
});

document.getElementById('screenshot-btn').addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  canvas.width = remoteVideo.videoWidth || 1080;
  canvas.height = remoteVideo.videoHeight || 1920;
  canvas.getContext('2d').drawImage(remoteVideo, 0, 0);
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `remoteplay-${Date.now()}.png`;
  a.click();
});
