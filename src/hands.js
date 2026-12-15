// Optional: pinch thumb and index finger to grab, using MediaPipe hand tracking from a CDN.

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export async function startHands(onPointer) {
  const { FilesetResolver, HandLandmarker } = await import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs`);
  const vision = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    numHands: 1,
    runningMode: 'VIDEO',
  });
  let landmarker;
  try {
    landmarker = await HandLandmarker.createFromOptions(vision, options('GPU'));
  } catch {
    landmarker = await HandLandmarker.createFromOptions(vision, options('CPU'));
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  const video = document.createElement('video');
  video.playsInline = true;
  video.muted = true;
  video.srcObject = stream;
  await video.play();

  let running = true;
  let pinching = false;
  let smooth = null;
  let lastTime = -1;
  let lastSeen = performance.now();

  const loop = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const result = landmarker.detectForVideo(video, performance.now());
      const hand = result.landmarks && result.landmarks[0];
      if (hand) {
        lastSeen = performance.now();
        const thumb = hand[4];
        const index = hand[8];
        const size = Math.hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y) || 0.001;
        const gap = Math.hypot(thumb.x - index.x, thumb.y - index.y) / size;
        // Mirror like a selfie and stretch so the screen edges are reachable.
        const raw = {
          x: Math.min(1, Math.max(0, (1 - (thumb.x + index.x) / 2 - 0.12) / 0.76)),
          y: Math.min(1, Math.max(0, ((thumb.y + index.y) / 2 - 0.1) / 0.75)),
        };
        smooth = smooth ? { x: smooth.x * 0.35 + raw.x * 0.65, y: smooth.y * 0.35 + raw.y * 0.65 } : raw;
        const now = pinching ? gap < 0.46 : gap < 0.34;
        const type = now && !pinching ? 'down' : !now && pinching ? 'up' : 'move';
        pinching = now;
        onPointer(type, smooth, pinching);
      } else if (performance.now() - lastSeen > 320) {
        if (pinching) {
          pinching = false;
          onPointer('up', smooth, false);
        }
        onPointer('lost', null, false);
      }
    }
    requestAnimationFrame(loop);
  };
  loop();

  return {
    stop() {
      running = false;
      stream.getTracks().forEach((t) => t.stop());
      landmarker.close();
    },
  };
}
