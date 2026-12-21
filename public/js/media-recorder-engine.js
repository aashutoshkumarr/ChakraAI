/**
 * Pure geometry & formatting helpers for interview camera/screen compositing and recording.
 */

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Compute aspect-fit ("contain") rectangle for drawing a source video into a target canvas.
 */
export function computeContainRect(srcW, srcH, dstW, dstH) {
  if (!srcW || !srcH || !dstW || !dstH) {
    return { x: 0, y: 0, w: dstW || 0, h: dstH || 0 };
  }
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let w = dstW;
  let h = dstH;
  if (srcRatio > dstRatio) {
    h = dstW / srcRatio;
  } else {
    w = dstH * srcRatio;
  }
  return {
    x: Math.round((dstW - w) / 2),
    y: Math.round((dstH - h) / 2),
    w: Math.round(w),
    h: Math.round(h),
  };
}

export function pickSupportedVideoMimeType(isTypeSupportedFn) {
  const check =
    isTypeSupportedFn ||
    ((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(type));
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (check(mime)) return mime;
    } catch {
      // Continue
    }
  }
  return '';
}

/**
 * Manages Candidate Camera, Screen Share, Audio Mixing, and Composite Interview Recording.
 */
export class InterviewMediaEngine extends EventTarget {
  constructor() {
    super();
    this.cameraStream = null;
    this.screenStream = null;
    this.cameraDeviceId = 'default';

    this.cameraVideo = document.createElement('video');
    this.cameraVideo.muted = true;
    this.cameraVideo.playsInline = true;
    this.cameraVideo.autoplay = true;

    this.screenVideo = document.createElement('video');
    this.screenVideo.muted = true;
    this.screenVideo.playsInline = true;
    this.screenVideo.autoplay = true;

    // 1280x720 offscreen compositor canvas for recording Screen + Camera PiP together
    this.compCanvas = document.createElement('canvas');
    this.compCanvas.width = 1280;
    this.compCanvas.height = 720;
    this.compCtx = this.compCanvas.getContext('2d');
    this.compInterval = null;

    this.mixAudioCtx = null;
    this.mixDest = null;
    this.micSource = null;
    this.screenAudioSource = null;
    this.fallbackOsc = null;

    this.recorder = null;
    this.recordedChunks = [];
    this.isRecording = false;
    this.recordingStartedAt = 0;
    this.timerInterval = null;
    this.orbCanvasRef = null;
    this.recordings = [];
  }

  setOrbCanvas(canvas) {
    this.orbCanvasRef = canvas;
  }

  async listCameraDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  get hasCamera() {
    return Boolean(this.cameraStream && this.cameraStream.getVideoTracks().some((t) => t.readyState === 'live'));
  }

  get hasScreen() {
    return Boolean(this.screenStream && this.screenStream.getVideoTracks().some((t) => t.readyState === 'live'));
  }

  async startCamera(deviceId = this.cameraDeviceId) {
    if (this.hasCamera) return this.cameraStream;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires HTTPS or localhost.');
    }

    this.cameraDeviceId = deviceId || 'default';
    const videoConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: 'user',
    };
    if (this.cameraDeviceId !== 'default') {
      videoConstraints.deviceId = { exact: this.cameraDeviceId };
    }

    this.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });

    this.cameraVideo.srcObject = this.cameraStream;
    await this.cameraVideo.play().catch(() => {});

    for (const track of this.cameraStream.getVideoTracks()) {
      track.onended = () => this.stopCamera();
    }

    this.dispatchEvent(new CustomEvent('camerachange', { detail: { active: true, stream: this.cameraStream } }));
    return this.cameraStream;
  }

  stopCamera() {
    if (this.cameraStream) {
      for (const track of this.cameraStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.cameraStream = null;
    }
    this.cameraVideo.srcObject = null;
    this.dispatchEvent(new CustomEvent('camerachange', { detail: { active: false, stream: null } }));
  }

  async startScreenShare() {
    if (this.hasScreen) return this.screenStream;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen sharing is not supported in this browser.');
    }

    this.screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 30 },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: true,
    });

    this.screenVideo.srcObject = this.screenStream;
    await this.screenVideo.play().catch(() => {});

    for (const track of this.screenStream.getVideoTracks()) {
      track.onended = () => this.stopScreenShare();
    }

    this.dispatchEvent(new CustomEvent('screenchange', { detail: { active: true, stream: this.screenStream } }));
    return this.screenStream;
  }

  stopScreenShare() {
    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.screenStream = null;
    }
    this.screenVideo.srcObject = null;
    this.dispatchEvent(new CustomEvent('screenchange', { detail: { active: false, stream: null } }));
  }

  _drawCompositeFrame() {
    const ctx = this.compCtx;
    const W = this.compCanvas.width;
    const H = this.compCanvas.height;

    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    const screenReady = this.hasScreen && this.screenVideo.readyState >= 2;
    const camReady = this.hasCamera && this.cameraVideo.readyState >= 2;

    if (screenReady) {
      const rect = computeContainRect(
        this.screenVideo.videoWidth || 1280,
        this.screenVideo.videoHeight || 720,
        W,
        H
      );
      ctx.drawImage(this.screenVideo, rect.x, rect.y, rect.w, rect.h);

      // Picture-in-Picture candidate camera in bottom-right corner
      if (camReady) {
        const pipW = 272;
        const pipH = 154;
        const pipX = W - pipW - 22;
        const pipY = H - pipH - 22;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pipX, pipY, pipW, pipH, 14);
        ctx.clip();
        // Mirror camera horizontally for natural interview preview
        ctx.translate(pipX + pipW, pipY);
        ctx.scale(-1, 1);
        ctx.drawImage(this.cameraVideo, 0, 0, pipW, pipH);
        ctx.restore();

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(pipX, pipY, pipW, pipH, 14);
        ctx.stroke();
      }
    } else if (camReady) {
      const rect = computeContainRect(
        this.cameraVideo.videoWidth || 1280,
        this.cameraVideo.videoHeight || 720,
        W,
        H
      );
      ctx.save();
      ctx.translate(rect.x + rect.w, rect.y);
      ctx.scale(-1, 1);
      ctx.drawImage(this.cameraVideo, 0, 0, rect.w, rect.h);
      ctx.restore();
    } else if (this.orbCanvasRef) {
      // Fallback: record Chakra Voice Orb stage when no video source is enabled
      const size = Math.min(460, H - 100);
      ctx.drawImage(this.orbCanvasRef, (W - size) / 2, (H - size) / 2, size, size);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Chakra Voice Interview (Audio + Visualizer)', W / 2, H - 40);
    }

    // Subtle REC watermark badge
    const elapsed = formatDuration((Date.now() - this.recordingStartedAt) / 1000);
    ctx.fillStyle = 'rgba(7, 11, 18, 0.72)';
    ctx.beginPath();
    ctx.roundRect(18, 18, 186, 36, 18);
    ctx.fill();

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(38, 36, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`REC  ${elapsed}  •  Chakra`, 52, 41);
  }

  async startRecording({ micStream = null } = {}) {
    if (this.isRecording) return;
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder is not supported in this browser.');
    }

    this.recordingStartedAt = Date.now();
    this._drawCompositeFrame();
    this.compInterval = window.setInterval(() => this._drawCompositeFrame(), 1000 / 30);

    const canvasStream = this.compCanvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    // Mix available audio streams (microphone + shared screen audio)
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.mixAudioCtx = new AudioCtx();
    if (this.mixAudioCtx.state === 'suspended') {
      await this.mixAudioCtx.resume();
    }
    this.mixDest = this.mixAudioCtx.createMediaStreamDestination();

    let audioTrackAdded = false;
    if (micStream && micStream.getAudioTracks().length > 0) {
      this.micSource = this.mixAudioCtx.createMediaStreamSource(micStream);
      this.micSource.connect(this.mixDest);
      audioTrackAdded = true;
    }
    if (this.screenStream && this.screenStream.getAudioTracks().length > 0) {
      this.screenAudioSource = this.mixAudioCtx.createMediaStreamSource(this.screenStream);
      this.screenAudioSource.connect(this.mixDest);
      audioTrackAdded = true;
    }

    if (audioTrackAdded) {
      tracks.push(...this.mixDest.stream.getAudioTracks());
    }

    const combinedStream = new MediaStream(tracks);
    const mimeType = pickSupportedVideoMimeType();
    this.recordedChunks = [];

    this.recorder = mimeType
      ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(combinedStream);

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.recordedChunks.push(e.data);
      }
    };

    this.recorder.onstop = () => {
      this._finalizeRecording(mimeType || 'video/webm');
    };

    this.recorder.start(1000);
    this.isRecording = true;

    this.timerInterval = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - this.recordingStartedAt) / 1000);
      this.dispatchEvent(
        new CustomEvent('recordingtick', {
          detail: { elapsedSec, formatted: formatDuration(elapsedSec) },
        })
      );
    }, 500);

    this.dispatchEvent(new CustomEvent('recordingstart'));
  }

  stopRecording() {
    if (!this.isRecording || !this.recorder) return;
    this.isRecording = false;
    if (this.timerInterval) {
      window.clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.compInterval) {
      window.clearInterval(this.compInterval);
      this.compInterval = null;
    }
    try {
      if (this.recorder.state !== 'inactive') {
        this.recorder.stop();
      }
    } catch {
      this._cleanupAudioMixer();
    }
  }

  _finalizeRecording(mimeType) {
    this._cleanupAudioMixer();
    const durationSec = Math.max(1, Math.round((Date.now() - this.recordingStartedAt) / 1000));
    const blob = new Blob(this.recordedChunks, { type: mimeType });
    this.recordedChunks = [];

    const url = URL.createObjectURL(blob);
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const item = {
      id: `rec-${Date.now()}`,
      url,
      blob,
      mimeType,
      sizeBytes: blob.size,
      durationSec,
      durationText: formatDuration(durationSec),
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      filename: `chakra-interview-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`,
      hadScreen: this.hasScreen,
      hadCamera: this.hasCamera,
    };
    this.recordings.unshift(item);

    this.dispatchEvent(new CustomEvent('recordingready', { detail: item }));
  }

  _cleanupAudioMixer() {
    try {
      this.micSource?.disconnect();
      this.screenAudioSource?.disconnect();
    } catch {
      // Ignore
    }
    this.micSource = null;
    this.screenAudioSource = null;
    if (this.mixAudioCtx) {
      this.mixAudioCtx.close().catch(() => {});
      this.mixAudioCtx = null;
    }
    this.mixDest = null;
  }

  stopAll() {
    if (this.isRecording) {
      this.stopRecording();
    }
    this.stopCamera();
    this.stopScreenShare();
  }
}
