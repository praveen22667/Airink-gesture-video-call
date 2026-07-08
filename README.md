# AirInk — draw on a video call with hand gestures

A 1-on-1 video calling app where drawing happens by pointing your index
finger at your webcam — no mouse or stylus needed. Point your finger up
(other fingers curled) to draw; open your hand or lower your finger to stop.
Runs entirely on your own machine.

## What's inside

- **server.js** — Node/Express server that relays WebRTC signaling and
  drawing events over Socket.IO (rooms are capped at 2 people).
- **public/** — the browser client: lobby, call screen, video tiles, the
  synced ink canvas, and the hand-tracking logic (plain HTML/CSS/JS, no
  build step).

Video/audio travels **peer-to-peer** via WebRTC. Hand tracking runs
**locally in your browser** using Google's MediaPipe Hand Landmarker model
(loaded from a CDN the first time you join a call) — your camera frames are
never sent anywhere for this; only the resulting pen strokes are shared with
the other person, the same way the video/audio is.

## Requirements

- Node.js 18+
- A reasonably modern browser (Chrome, Edge, or Safari recommended — hand
  tracking uses WebAssembly/WebGL under the hood)
- An internet connection when the call starts (to fetch the hand-tracking
  model the first time; after that the browser caches it)
- Decent, even lighting — hand tracking works best when your hand is clearly
  visible against the background

## Setup

```bash
cd gesture-video-call
npm install
npm start
```

You should see:

```
AirInk Call running at http://localhost:3000
```

## Using it

1. Open `http://localhost:3000`. Enter a room code (or click **Generate**)
   and click **Enter room**. Allow camera/microphone access.
2. Wait a moment for **"Loading hand-tracking model…"** to change to **"No
   hand detected"** — that means it's ready.
3. On the second device/tab, open the same URL, enter the **exact same room
   code**, and join.
4. Hold your hand up in front of your webcam with your **index finger
   pointing up and your other fingers curled in** (like you're about to
   press an invisible button). The status chip will switch to **"Drawing"**
   and a line will follow your fingertip.
5. Lower your finger or open your hand to stop drawing.
6. Your own small video preview (bottom-right) shows a live skeleton overlay
   of your hand in violet, turning lime-green when the pointing gesture is
   recognized — use it to check the tracker can see you clearly.

### Toolbar (bottom bar)

- Color **swabs** — pick the ink color.
- **Slider** — pen thickness.
- **eraser** — toggles eraser mode (works with gestures too).
- **undo** — removes only your own last stroke.
- **clear** — wipes the board for both people.
- **gesture on/off** — pause gesture-based drawing without leaving the call
  (handy if you want to talk with your hands without accidentally drawing).
  Mouse/touch drawing on the canvas still works as a fallback at any time.
- **mic** / **cam** — mute/unmute microphone and camera.

A room only ever holds 2 people — a 3rd person trying the same code gets a
"room already has two people" message.

## Tips for reliable tracking

- Keep your hand roughly 30–70 cm from the camera, inside the frame.
- Plain, well-lit backgrounds work better than busy or dim ones.
- If the gesture feels laggy or jumpy, that's expected in low light or with
  a low-resolution webcam — the model runs faster and more steadily with
  better lighting.
- If tracking never leaves "No hand detected," check the small skeleton
  preview in the corner — if no violet lines appear on your hand, reposition
  it more centrally in the preview.

## Testing on two devices on the same Wi-Fi

`localhost` only works on the machine running the server. To join from a
second device:

1. Find the host machine's local IP (e.g. `192.168.1.23`).
2. On the second device, open `http://192.168.1.23:3000`.
3. Most browsers require a secure context (HTTPS) to grant camera access to
   a non-localhost address — if the camera prompt doesn't appear, deploy
   with HTTPS or use a tool like `ngrok`/`localtunnel` for testing.

## Deploying so it works over the real internet

Any host that runs Node.js and serves HTTPS will work (Render, Railway,
Fly.io, a VPS with a reverse proxy, etc.):

1. Push this folder to your host.
2. Run `npm install` then `npm start` (or configure the platform to do so).
3. Serve over **HTTPS** — required for camera/mic access on anything other
   than `localhost`.
4. Share the public URL + a room code with the other person.

## Notes on the WebRTC connection

This uses a public STUN server only (`stun.l.google.com`), which covers most
home/office networks. If either person is behind a strict corporate firewall
or symmetric NAT, you may need to add a TURN server to `ICE_SERVERS` in
`public/client.js`.

## Customizing the gesture

The pointing gesture is defined in `public/client.js`:

- `detectPointingGesture()` — currently: index finger extended, middle/ring/
  pinky curled in.
- `STREAK_ON` / `STREAK_OFF` — how many consecutive frames are needed before
  starting/stopping a stroke (reduces flicker from momentary
  misdetections). Raise these for more stability, lower them for a snappier
  response.
- `SMOOTHING` — how much the fingertip position is smoothed frame to frame.
  Lower = smoother but laggier, higher = snappier but jitterier.
- To add a different gesture (e.g. a pinch to erase), read the same
  `landmarks` array in `processHandResults()` — landmark indices are listed
  at the top of the hand-tracking section in the file.
