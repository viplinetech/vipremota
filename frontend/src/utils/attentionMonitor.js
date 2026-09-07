// attentionMonitor.js
// Camera-presence detection for the Video mock interview mode. Runs
// entirely on-device (nothing is ever uploaded, no frame ever leaves the
// browser) using face-api.js's lightweight "tiny" face detector and
// landmark models to estimate whether the candidate is looking at the
// camera, looking away (checking notes, a phone, another screen), or has
// stepped out of frame entirely - the same presence signal a real
// interviewer reads instantly and instinctively.

import * as faceapi from 'face-api.js';

const MODEL_URL = '/models';

let modelsLoadedPromise = null;

// Loads once per page session - every subsequent call reuses the same
// promise, so switching questions or re-recording never reloads anything.
export const loadAttentionModels = () => {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
    ]);
  }
  return modelsLoadedPromise;
};

// A brief glance to the side is completely normal (recalling a word,
// blinking, natural micro-movements) and must never be flagged - only a
// sustained turn away counts. These thresholds are tuned for that: forgiving
// of normal human behavior, only catching genuine sustained disengagement.
const SAMPLE_INTERVAL_MS = 700;
const AWAY_GRACE_MS = 1500; // must be away continuously this long before it counts as one "event"
const YAW_THRESHOLD = 0.32; // fraction of face width the nose can drift before it's "turned away"
const PITCH_DOWN_THRESHOLD = 0.62; // nose position down the eye-to-chin line before it's "looking down"

const DETECT_OPTS = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });

// Estimates head orientation from 68 landmarks without needing a full 3D
// solvePnP model - accurate enough to tell "facing the camera" from
// "turned to the side" or "looking down", which is all this needs to do.
const classifyPose = (landmarks) => {
  const jaw = landmarks.getJawOutline();
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const nose = landmarks.getNose();

  const leftEyeCenter = avgPoint(leftEye);
  const rightEyeCenter = avgPoint(rightEye);
  const noseTip = nose[6] || nose[nose.length - 1];
  const faceLeft = jaw[0], faceRight = jaw[16];
  const faceWidth = Math.hypot(faceRight.x - faceLeft.x, faceRight.y - faceLeft.y) || 1;

  const eyeMidpoint = { x: (leftEyeCenter.x + rightEyeCenter.x) / 2, y: (leftEyeCenter.y + rightEyeCenter.y) / 2 };
  const yawOffset = (noseTip.x - eyeMidpoint.x) / faceWidth;

  const chin = jaw[8];
  const eyeToChin = chin.y - eyeMidpoint.y || 1;
  const pitchRatio = (noseTip.y - eyeMidpoint.y) / eyeToChin;

  if (Math.abs(yawOffset) > YAW_THRESHOLD) return 'turned-away';
  if (pitchRatio > PITCH_DOWN_THRESHOLD) return 'looking-down';
  return 'centered';
};

const avgPoint = (points) => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
});

// One tracker per recording. start() begins sampling the live video element;
// stop() ends it and returns the summary used both for the live on-screen
// indicator and for the final per-answer camera-presence score.
export class AttentionTracker {
  constructor({ onStateChange } = {}) {
    this.onStateChange = onStateChange || (() => {});
    this.intervalId = null;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.state = 'centered'; // 'centered' | 'away' (turned-away/looking-down/no-face, past the grace period)
    this.awayStreakStart = null;
    this.totalAwayMs = 0;
    this.awayEvents = 0;
    this.samples = 0;
    this.startedAt = null;
  }

  async start(videoEl) {
    await loadAttentionModels();
    this.video = videoEl;
    this.startedAt = Date.now();
    this.intervalId = setInterval(() => this._sample(), SAMPLE_INTERVAL_MS);
  }

  async _sample() {
    if (!this.video || this.video.readyState < 2) return;
    this.samples++;
    const { videoWidth: w, videoHeight: h } = this.video;
    if (!w || !h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.drawImage(this.video, 0, 0, w, h);

    let pose = 'no-face';
    try {
      const detection = await faceapi.detectSingleFace(this.canvas, DETECT_OPTS).withFaceLandmarks(true);
      pose = detection ? classifyPose(detection.landmarks) : 'no-face';
    } catch (e) { /* a single failed frame is never worth surfacing an error over */ }

    const isAway = pose !== 'centered';
    const now = Date.now();

    if (isAway) {
      if (this.awayStreakStart === null) this.awayStreakStart = now;
      const streakMs = now - this.awayStreakStart;
      if (streakMs >= AWAY_GRACE_MS && this.state !== 'away') {
        this.state = 'away';
        this.awayEvents++;
        this.onStateChange('away', pose);
      }
    } else {
      if (this.awayStreakStart !== null) {
        const streakMs = now - this.awayStreakStart;
        if (streakMs >= AWAY_GRACE_MS) this.totalAwayMs += streakMs;
      }
      this.awayStreakStart = null;
      if (this.state !== 'centered') {
        this.state = 'centered';
        this.onStateChange('centered', pose);
      }
    }
  }

  stop() {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    // Close out an away streak still in progress when recording stops.
    if (this.awayStreakStart !== null) {
      const streakMs = Date.now() - this.awayStreakStart;
      if (streakMs >= AWAY_GRACE_MS) this.totalAwayMs += streakMs;
    }
    const totalMs = this.startedAt ? Date.now() - this.startedAt : 0;
    return {
      totalSeconds: Math.round(totalMs / 100) / 10,
      awaySeconds: Math.round(this.totalAwayMs / 100) / 10,
      awayEvents: this.awayEvents,
      samples: this.samples,
    };
  }
}
