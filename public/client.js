import { HandLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

// ============ Setup ============
const socket = io();

const lobby = document.getElementById('lobby');
const callScreen = document.getElementById('call');
const roomInput = document.getElementById('room-input');
const generateBtn = document.getElementById('generate-btn');
const joinBtn = document.getElementById('join-btn');
const lobbyError = document.getElementById('lobby-error');

const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const codeChip = document.getElementById('code-chip');
const copyCodeBtn = document.getElementById('copy-code-btn');
const leaveBtn = document.getElementById('leave-btn');
const emptyRemote = document.getElementById('empty-remote');
const handDot = document.getElementById('hand-dot');
const handText = document.getElementById('hand-text');

const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');
const videoGrid = document.getElementById('video-grid');
const canvas = document.getElementById('ink-canvas');
const ctx = canvas.getContext('2d');
const skeletonCanvas = document.getElementById('skeleton-canvas');
const skeletonCtx = skeletonCanvas.getContext('2d');

const swatchesEl = document.getElementById('swatches');
const sizeSlider = document.getElementById('size-slider');
const eraserBtn = document.getElementById('eraser-btn');
const undoBtn = document.getElementById('undo-btn');
const clearBtn = document.getElementById('clear-btn');
const pauseBtn = document.getElementById('pause-btn');
const micBtn = document.getElementById('mic-btn');
const camBtn = document.getElementById('cam-btn');

const ICE_SERVERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

let pc = null;
let localStream = null;
let remoteId = null;
let roomId = null;
let myId = null;

// ============ Lobby ============
function randomCode() {
  const words = ['amber', 'teal', 'birch', 'coral', 'quiet', 'fox', 'harbor', 'ember', 'plum', 'north'];
  const a = words[Math.floor(Math.random() * words.length)];
  const b = words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(Math.random() * 90 + 10);
  return `${a}-${b}-${n}`;
}

generateBtn.addEventListener('click', () => {
  roomInput.value = randomCode();
});

joinBtn.addEventListener('click', enterRoom);
roomInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') enterRoom(); });

async function enterRoom() {
  const code = roomInput.value.trim();
  if (!code) {
    showLobbyError('Type or generate a room code first.');
    return;
  }

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  } catch (err) {
    showLobbyError('Camera/microphone access was blocked. Allow access and try again.');
    return;
  }

  localVideo.srcObject = localStream;
  socket.emit('join-room', code);
  initHandTracking(); // starts loading the model in parallel with signaling
}

function showLobbyError(msg) {
  lobbyError.textContent = msg;
  lobbyError.hidden = false;
}

socket.on('join-error', (msg) => {
  showLobbyError(msg);
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
});

socket.on('connect', () => { myId = socket.id; });

// ============ Room join / signaling ============
socket.on('joined', ({ roomId: rid, otherUsers }) => {
  roomId = rid;
  lobby.hidden = true;
  callScreen.hidden = false;
  codeChip.textContent = roomId;
  resizeCanvases();

  if (otherUsers.length === 1) {
    remoteId = otherUsers[0];
    setStatus('connecting');
    createPeerConnection();
    makeOffer();
  } else {
    setStatus('waiting');
  }
});

socket.on('user-joined', ({ id }) => {
  remoteId = id;
  setStatus('connecting');
  createPeerConnection();
});

socket.on('user-left', () => {
  remoteId = null;
  remoteVideo.srcObject = null;
  emptyRemote.style.display = 'flex';
  setStatus('waiting');
  if (pc) { pc.close(); pc = null; }
});

socket.on('signal', async ({ from, data }) => {
  remoteId = from;
  if (!pc) createPeerConnection();

  if (data.type === 'offer') {
    await pc.setRemoteDescription(new RTCSessionDescription(data));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('signal', { to: from, data: pc.localDescription });
  } else if (data.type === 'answer') {
    await pc.setRemoteDescription(new RTCSessionDescription(data));
  } else if (data.candidate) {
    try { await pc.addIceCandidate(data.candidate); } catch (e) { /* ignore */ }
  }
});

function createPeerConnection() {
  if (pc) return;
  pc = new RTCPeerConnection(ICE_SERVERS);

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.onicecandidate = (event) => {
    if (event.candidate && remoteId) {
      socket.emit('signal', { to: remoteId, data: { candidate: event.candidate } });
    }
  };

  pc.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
    emptyRemote.style.display = 'none';
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') setStatus('connected');
    if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) setStatus('waiting');
  };
}

async function makeOffer() {
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('signal', { to: remoteId, data: pc.localDescription });
}

function setStatus(state) {
  if (state === 'connected') {
    statusDot.classList.add('connected');
    statusText.textContent = 'Connected';
  } else if (state === 'connecting') {
    statusDot.classList.remove('connected');
    statusText.textContent = 'Connecting…';
  } else {
    statusDot.classList.remove('connected');
    statusText.textContent = 'Waiting for someone to join…';
  }
}

copyCodeBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(roomId).then(() => {
    copyCodeBtn.textContent = 'copied';
    setTimeout(() => (copyCodeBtn.textContent = 'copy'), 1200);
  });
});

leaveBtn.addEventListener('click', () => window.location.reload());

// ============ Mic / camera toggles ============
let micOn = true;
let camOn = true;

micBtn.addEventListener('click', () => {
  micOn = !micOn;
  localStream.getAudioTracks().forEach((t) => (t.enabled = micOn));
  micBtn.classList.toggle('active', micOn);
  micBtn.classList.toggle('off', !micOn);
});

camBtn.addEventListener('click', () => {
  camOn = !camOn;
  localStream.getVideoTracks().forEach((t) => (t.enabled = camOn));
  camBtn.classList.toggle('active', camOn);
  camBtn.classList.toggle('off', !camOn);
});

// ============ Canvas sizing ============
function resizeCanvases() {
  canvas.width = videoGrid.clientWidth;
  canvas.height = videoGrid.clientHeight;
  redrawAll();

  skeletonCanvas.width = skeletonCanvas.clientWidth;
  skeletonCanvas.height = skeletonCanvas.clientHeight;
}
window.addEventListener('resize', resizeCanvases);

// ============ Whiteboard / shared drawing engine ============
let currentColor = '#C6F24E';
let currentSize = 6;
let erasing = false;
let drawing = false;
let currentStroke = null;
const strokes = []; // { id, color, size, erasing, points: [{x,y}] } — x/y normalized 0..1 of the video-grid

function redrawAll() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  strokes.forEach((s) => paintStroke(s));
}

function paintStroke(stroke) {
  if (stroke.points.length < 1) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = stroke.size;
  ctx.globalCompositeOperation = stroke.erasing ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.erasing ? 'rgba(0,0,0,1)' : stroke.color;

  ctx.beginPath();
  const p0 = stroke.points[0];
  ctx.moveTo(p0.x * canvas.width, p0.y * canvas.height);
  for (let i = 1; i < stroke.points.length; i++) {
    const p = stroke.points[i];
    ctx.lineTo(p.x * canvas.width, p.y * canvas.height);
  }
  ctx.stroke();
  ctx.restore();
}

function paintSegment(stroke, newPoint) {
  const pts = stroke.points;
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = stroke.size;
  ctx.globalCompositeOperation = stroke.erasing ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.erasing ? 'rgba(0,0,0,1)' : stroke.color;
  const prev = pts[pts.length - 2];
  ctx.beginPath();
  ctx.moveTo(prev.x * canvas.width, prev.y * canvas.height);
  ctx.lineTo(newPoint.x * canvas.width, newPoint.y * canvas.height);
  ctx.stroke();
  ctx.restore();
}

function beginStroke(point) {
  drawing = true;
  const id = `${myId}-${Date.now()}`;
  currentStroke = { id, color: currentColor, size: currentSize, erasing, points: [point] };
  strokes.push(currentStroke);
  socket.emit('draw', { type: 'begin', id, color: currentColor, size: currentSize, erasing, point });
}

function continueStroke(point) {
  if (!drawing || !currentStroke) return;
  currentStroke.points.push(point);
  paintSegment(currentStroke, point);
  socket.emit('draw', { type: 'point', id: currentStroke.id, point });
}

function endStroke() {
  drawing = false;
  currentStroke = null;
}

// Mouse / touch drawing (kept as a fallback input alongside gesture drawing)
function normPointFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
}
canvas.addEventListener('pointerdown', (e) => beginStroke(normPointFromEvent(e)));
canvas.addEventListener('pointermove', (e) => { if (drawing) continueStroke(normPointFromEvent(e)); });
canvas.addEventListener('pointerup', endStroke);
canvas.addEventListener('pointerleave', endStroke);

socket.on('draw', (payload) => {
  if (payload.type === 'begin') {
    strokes.push({ id: payload.id, color: payload.color, size: payload.size, erasing: payload.erasing, points: [payload.point] });
  } else if (payload.type === 'point') {
    const stroke = strokes.find((s) => s.id === payload.id);
    if (stroke) {
      stroke.points.push(payload.point);
      paintSegment(stroke, payload.point);
    }
  }
});

socket.on('clear-canvas', () => {
  strokes.length = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
});

socket.on('undo-stroke', () => removeLastStrokeBy((id) => !id.startsWith(myId)));

function removeLastStrokeBy(matchFn) {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (matchFn(strokes[i].id)) { strokes.splice(i, 1); break; }
  }
  redrawAll();
}

// ============ Toolbar controls ============
swatchesEl.querySelectorAll('.swab').forEach((btn, idx) => {
  if (idx === 0) btn.classList.add('active');
  btn.addEventListener('click', () => {
    currentColor = btn.dataset.color;
    erasing = false;
    eraserBtn.classList.remove('active');
    swatchesEl.querySelectorAll('.swab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

sizeSlider.addEventListener('input', () => { currentSize = Number(sizeSlider.value); });

eraserBtn.addEventListener('click', () => {
  erasing = !erasing;
  eraserBtn.classList.toggle('active', erasing);
});

undoBtn.addEventListener('click', () => {
  removeLastStrokeBy((id) => id.startsWith(myId));
  socket.emit('undo-stroke');
});

clearBtn.addEventListener('click', () => {
  strokes.length = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  socket.emit('clear-canvas');
});

let gestureEnabled = true;
pauseBtn.addEventListener('click', () => {
  gestureEnabled = !gestureEnabled;
  pauseBtn.textContent = gestureEnabled ? 'gesture on' : 'gesture off';
  pauseBtn.classList.toggle('active', gestureEnabled);
  pauseBtn.classList.toggle('off', !gestureEnabled);
  if (!gestureEnabled && gesturePointing) {
    gesturePointing = false;
    endStroke();
  }
});

// ============ Hand-gesture tracking (MediaPipe Hand Landmarker) ============
// Landmark indices: https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
const WRIST = 0;
const FINGERS = {
  thumb: { tip: 4, pip: 3, mcp: 2 },
  index: { tip: 8, pip: 6, mcp: 5 },
  middle: { tip: 12, pip: 10, mcp: 9 },
  ring: { tip: 16, pip: 14, mcp: 13 },
  pinky: { tip: 20, pip: 18, mcp: 17 },
};

let handLandmarker = null;
let gesturePointing = false;
let pointingStreak = 0; // consecutive frames matching, to debounce flicker
let notPointingStreak = 0;
let smoothed = null; // smoothed fingertip {x,y} in normalized video-grid space
const SMOOTHING = 0.45; // higher = snappier, lower = smoother
const STREAK_ON = 3; // frames of pointing needed to start a stroke
const STREAK_OFF = 4; // frames of not-pointing needed to end a stroke

async function initHandTracking() {
  try {
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
    });
    handText.textContent = 'No hand detected';
    handDot.classList.remove('drawing');
    requestAnimationFrame(trackingLoop);
  } catch (err) {
    handText.textContent = 'Hand-tracking model failed to load — mouse/touch still works';
    console.error('Hand tracking init failed:', err);
  }
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(landmarks, finger) {
  const tip = landmarks[finger.tip];
  const pip = landmarks[finger.pip];
  const wrist = landmarks[WRIST];
  return dist(tip, wrist) > dist(pip, wrist) * 1.15;
}

function detectPointingGesture(landmarks) {
  const indexOut = isFingerExtended(landmarks, FINGERS.index);
  const middleOut = isFingerExtended(landmarks, FINGERS.middle);
  const ringOut = isFingerExtended(landmarks, FINGERS.ring);
  const pinkyOut = isFingerExtended(landmarks, FINGERS.pinky);
  return indexOut && !middleOut && !ringOut && !pinkyOut;
}

function trackingLoop() {
  if (handLandmarker && localVideo.readyState >= 2 && localVideo.videoWidth > 0) {
    const results = handLandmarker.detectForVideo(localVideo, performance.now());
    processHandResults(results);
  }
  requestAnimationFrame(trackingLoop);
}

function processHandResults(results) {
  skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);

  if (!results.landmarks || results.landmarks.length === 0) {
    pointingStreak = 0;
    notPointingStreak += 1;
    handText.textContent = 'No hand detected';
    handDot.classList.remove('tracking', 'drawing');
    if (gesturePointing && notPointingStreak >= STREAK_OFF) {
      gesturePointing = false;
      endStroke();
    }
    return;
  }

  const landmarks = results.landmarks[0];
  drawSkeleton(landmarks, detectPointingGesture(landmarks));

  const pointingNow = detectPointingGesture(landmarks);

  if (pointingNow) {
    pointingStreak += 1;
    notPointingStreak = 0;
  } else {
    notPointingStreak += 1;
    pointingStreak = 0;
  }

  handDot.classList.add('tracking');

  if (!gestureEnabled) {
    handText.textContent = 'Hand detected — gesture drawing paused';
    return;
  }

  // Mirror x to match the mirrored video the user sees
  const rawPoint = { x: 1 - landmarks[FINGERS.index.tip].x, y: landmarks[FINGERS.index.tip].y };
  smoothed = smoothed
    ? { x: smoothed.x + (rawPoint.x - smoothed.x) * SMOOTHING, y: smoothed.y + (rawPoint.y - smoothed.y) * SMOOTHING }
    : rawPoint;

  if (!gesturePointing && pointingStreak >= STREAK_ON) {
    gesturePointing = true;
    handDot.classList.add('drawing');
    handText.textContent = 'Drawing';
    beginStroke(smoothed);
  } else if (gesturePointing && notPointingStreak >= STREAK_OFF) {
    gesturePointing = false;
    handDot.classList.remove('drawing');
    handText.textContent = 'Hand detected — point to draw';
    endStroke();
  } else if (gesturePointing) {
    handText.textContent = 'Drawing';
    continueStroke(smoothed);
  } else {
    handDot.classList.remove('drawing');
    handText.textContent = 'Hand detected — point to draw';
  }
}

// Lightweight calibration overlay drawn on top of the local preview so the
// person can see what the tracker sees and how it's reading their hand.
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

function drawSkeleton(landmarks, pointingNow) {
  const w = skeletonCanvas.width;
  const h = skeletonCanvas.height;
  const lineColor = pointingNow ? 'rgba(198,242,78,0.85)' : 'rgba(140,124,240,0.6)';
  const tipColor = pointingNow ? '#C6F24E' : '#8C7CF0';

  // Mirror x so the skeleton lines up with the mirrored (selfie-style) local video
  const mx = (p) => (1 - p.x) * w;
  const my = (p) => p.y * h;

  skeletonCtx.lineWidth = 2;
  skeletonCtx.strokeStyle = lineColor;
  skeletonCtx.beginPath();
  HAND_CONNECTIONS.forEach(([a, b]) => {
    const pa = landmarks[a];
    const pb = landmarks[b];
    skeletonCtx.moveTo(mx(pa), my(pa));
    skeletonCtx.lineTo(mx(pb), my(pb));
  });
  skeletonCtx.stroke();

  const tip = landmarks[FINGERS.index.tip];
  skeletonCtx.fillStyle = tipColor;
  skeletonCtx.beginPath();
  skeletonCtx.arc(mx(tip), my(tip), pointingNow ? 6 : 4, 0, Math.PI * 2);
  skeletonCtx.fill();
}
