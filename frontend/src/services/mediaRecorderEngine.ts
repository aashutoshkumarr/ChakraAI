import type { RecordingClip } from '../types/interview';

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function computeContainRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  if (!srcW || !srcH) return { x: 0, y: 0, w: dstW, h: dstH };
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  const w = srcRatio > dstRatio ? dstW : dstH * srcRatio;
  const h = srcRatio > dstRatio ? dstW / srcRatio : dstH;
  return {
    x: Math.round((dstW - w) / 2),
    y: Math.round((dstH - h) / 2),
    w: Math.round(w),
    h: Math.round(h),
  };
}

function pickSupportedMime(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

export class InterviewMediaEngine extends EventTarget {
  cameraStream: MediaStream | null = null;
  screenStream: MediaStream | null = null;
  private cameraVideo = document.createElement('video');
  private screenVideo = document.createElement('video');
  private compCanvas = document.createElement('canvas');
  private compCtx: CanvasRenderingContext2D;
  private compInterval: number | null = null;
  private timerInterval: number | null = null;
  private mixAudioCtx: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private startedAt = 0;
  private orbCanvasRef: HTMLCanvasElement | null = null;
  isRecording = false;

  constructor() {
    super();
    this.cameraVideo.muted = true;
    this.cameraVideo.playsInline = true;
    this.screenVideo.muted = true;
    this.screenVideo.playsInline = true;
    this.compCanvas.width = 1280;
    this.compCanvas.height = 720;
    this.compCtx = this.compCanvas.getContext('2d')!;
  }

  setOrbCanvas(canvas: HTMLCanvasElement | null) {
    this.orbCanvasRef = canvas;
  }

  get hasCamera() {
    return Boolean(this.cameraStream?.getVideoTracks().some((t) => t.readyState === 'live'));
  }

  get hasScreen() {
    return Boolean(this.screenStream?.getVideoTracks().some((t) => t.readyState === 'live'));
  }

  async listCameras(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs.filter((d) => d.kind === 'videoinput');
  }

  async startCamera(deviceId = 'default'): Promise<MediaStream> {
    if (this.hasCamera && this.cameraStream) return this.cameraStream;
    const video: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
    if (deviceId && deviceId !== 'default') video.deviceId = { exact: deviceId };
    this.cameraStream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    this.cameraVideo.srcObject = this.cameraStream;
    await this.cameraVideo.play().catch(() => {});
    for (const t of this.cameraStream.getVideoTracks()) t.onended = () => this.stopCamera();
    this.dispatchEvent(new CustomEvent('camerachange', { detail: { active: true, stream: this.cameraStream } }));
    return this.cameraStream;
  }

  stopCamera() {
    if (this.cameraStream) {
      for (const t of this.cameraStream.getTracks()) {
        t.onended = null;
        t.stop();
      }
      this.cameraStream = null;
    }
    this.cameraVideo.srcObject = null;
    this.dispatchEvent(new CustomEvent('camerachange', { detail: { active: false, stream: null } }));
  }

  async startScreenShare(): Promise<MediaStream> {
    if (this.hasScreen && this.screenStream) return this.screenStream;
    this.screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: true,
    });
    this.screenVideo.srcObject = this.screenStream;
    await this.screenVideo.play().catch(() => {});
    for (const t of this.screenStream.getVideoTracks()) t.onended = () => this.stopScreenShare();
    this.dispatchEvent(new CustomEvent('screenchange', { detail: { active: true, stream: this.screenStream } }));
    return this.screenStream;
  }

  stopScreenShare() {
    if (this.screenStream) {
      for (const t of this.screenStream.getTracks()) {
        t.onended = null;
        t.stop();
      }
      this.screenStream = null;
    }
    this.screenVideo.srcObject = null;
    this.dispatchEvent(new CustomEvent('screenchange', { detail: { active: false, stream: null } }));
  }

  private _drawFrame() {
    const ctx = this.compCtx;
    const W = this.compCanvas.width;
    const H = this.compCanvas.height;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    const screenReady = this.hasScreen && this.screenVideo.readyState >= 2;
    const camReady = this.hasCamera && this.cameraVideo.readyState >= 2;

    if (screenReady) {
      const r = computeContainRect(this.screenVideo.videoWidth || 1280, this.screenVideo.videoHeight || 720, W, H);
      ctx.drawImage(this.screenVideo, r.x, r.y, r.w, r.h);
      if (camReady) {
        const pipW = 272;
        const pipH = 154;
        const pipX = W - pipW - 22;
        const pipY = H - pipH - 22;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pipX, pipY, pipW, pipH, 14);
        ctx.clip();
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
      const r = computeContainRect(this.cameraVideo.videoWidth || 1280, this.cameraVideo.videoHeight || 720, W, H);
      ctx.save();
      ctx.translate(r.x + r.w, r.y);
      ctx.scale(-1, 1);
      ctx.drawImage(this.cameraVideo, 0, 0, r.w, r.h);
      ctx.restore();
    } else if (this.orbCanvasRef) {
      const sz = Math.min(440, H - 100);
      ctx.drawImage(this.orbCanvasRef, (W - sz) / 2, (H - sz) / 2, sz, sz);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Chakra AI Interview Recording', W / 2, H - 36);
    }

    const elapsed = formatDuration((Date.now() - this.startedAt) / 1000);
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

  async startRecording(micStream: MediaStream | null = null) {
    if (this.isRecording) return;
    this.startedAt = Date.now();
    this._drawFrame();
    this.compInterval = window.setInterval(() => this._drawFrame(), 1000 / 30);

    const canvasStream = this.compCanvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.mixAudioCtx = new AudioCtx();
    if (this.mixAudioCtx.state === 'suspended') await this.mixAudioCtx.resume();
    const dest = this.mixAudioCtx.createMediaStreamDestination();
    let hasAudio = false;
    if (micStream && micStream.getAudioTracks().length > 0) {
      this.mixAudioCtx.createMediaStreamSource(micStream).connect(dest);
      hasAudio = true;
    }
    if (this.screenStream && this.screenStream.getAudioTracks().length > 0) {
      this.mixAudioCtx.createMediaStreamSource(this.screenStream).connect(dest);
      hasAudio = true;
    }
    if (hasAudio) tracks.push(...dest.stream.getAudioTracks());

    const stream = new MediaStream(tracks);
    const mimeType = pickSupportedMime();
    this.recordedChunks = [];
    this.recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(stream);

    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.recorder.onstop = () => {
      this.mixAudioCtx?.close().catch(() => {});
      this.mixAudioCtx = null;
      const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
      const finalMime = mimeType || 'video/webm';
      const blob = new Blob(this.recordedChunks, { type: finalMime });
      this.recordedChunks = [];
      const clip: RecordingClip = {
        id: `rec-${Date.now()}`,
        url: URL.createObjectURL(blob),
        mimeType: finalMime,
        sizeBytes: blob.size,
        durationSec,
        durationText: formatDuration(durationSec),
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        filename: `chakra-interview-${Date.now()}.${finalMime.includes('mp4') ? 'mp4' : 'webm'}`,
        hadScreen: this.hasScreen,
        hadCamera: this.hasCamera,
      };
      this.dispatchEvent(new CustomEvent('recordingready', { detail: clip }));
    };

    this.recorder.start(1000);
    this.isRecording = true;
    this.timerInterval = window.setInterval(() => {
      this.dispatchEvent(
        new CustomEvent('recordingtick', {
          detail: formatDuration(Math.floor((Date.now() - this.startedAt) / 1000)),
        })
      );
    }, 500);
    this.dispatchEvent(new CustomEvent('recordingstart'));
  }

  stopRecording() {
    if (!this.isRecording || !this.recorder) return;
    this.isRecording = false;
    if (this.timerInterval) window.clearInterval(this.timerInterval);
    if (this.compInterval) window.clearInterval(this.compInterval);
    this.timerInterval = null;
    this.compInterval = null;
    if (this.recorder.state !== 'inactive') this.recorder.stop();
  }

  stopAll() {
    if (this.isRecording) this.stopRecording();
    this.stopCamera();
    this.stopScreenShare();
  }
}
