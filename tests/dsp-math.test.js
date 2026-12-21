import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdaptiveVad,
  analyzePcmFrame,
  encodeWavPcm16,
  linearToDbfs,
  sensitivityToThresholds,
} from '../public/js/dsp-math.js';

test('linearToDbfs handles silence and full-scale signals', () => {
  assert.equal(linearToDbfs(0), -90);
  assert.equal(linearToDbfs(1), 0);
  assert.ok(Math.abs(linearToDbfs(0.1) - -20) < 0.01);
});

test('analyzePcmFrame measures sine wave RMS and zero crossings accurately', () => {
  const N = 480;
  const samples = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    samples[i] = 0.5 * Math.sin((2 * Math.PI * 10 * i) / N);
  }
  const metrics = analyzePcmFrame(samples);
  // Sine RMS = A / sqrt(2) ~= 0.3535 => ~ -9.03 dBFS
  assert.ok(metrics.rms > 0.34 && metrics.rms < 0.36);
  assert.ok(metrics.dbfs > -9.5 && metrics.dbfs < -8.6);
  assert.ok(metrics.zcr > 0.02 && metrics.zcr < 0.06);
});

test('sensitivityToThresholds increases sensitivity smoothly', () => {
  const strict = sensitivityToThresholds(10);
  const high = sensitivityToThresholds(85);
  assert.ok(high.snrMarginDb < strict.snrMarginDb);
  assert.ok(high.minAbsoluteDb < strict.minAbsoluteDb);
});

test('AdaptiveVad detects speech onset, holds across micro-pauses, and triggers speech_end', () => {
  const vad = new AdaptiveVad({
    sensitivity: 80,
    silenceTimeoutMs: 500,
    onsetHoldMs: 40,
    initialNoiseFloorDb: -65,
  });

  // Ambient quiet frames
  let res = vad.processFrame({ dbfs: -66, zcr: 0.08, nowMs: 100, frameMs: 20 });
  assert.equal(res.isSpeaking, false);
  assert.equal(res.event, null);

  // Speech onset frames above threshold
  res = vad.processFrame({ dbfs: -38, zcr: 0.12, nowMs: 120, frameMs: 20 });
  assert.equal(res.event, 'speech_start'); // Strong speech triggers rapidly
  assert.equal(res.isSpeaking, true);

  // Brief micro-pause (200ms < 500ms hangover) should keep isSpeaking=true
  res = vad.processFrame({ dbfs: -65, zcr: 0.08, nowMs: 320, frameMs: 20 });
  assert.equal(res.isSpeaking, true);
  assert.equal(res.event, null);

  // Silence exceeding 500ms triggers speech_end
  res = vad.processFrame({ dbfs: -65, zcr: 0.08, nowMs: 650, frameMs: 20 });
  assert.equal(res.isSpeaking, false);
  assert.equal(res.event, 'speech_end');
});

test('AdaptiveVad triggers barge_in when user speaks over AI playback', () => {
  const vad = new AdaptiveVad({
    sensitivity: 80,
    bargeInHoldMs: 80,
    initialNoiseFloorDb: -62,
  });

  const f1 = vad.processFrame({ dbfs: -30, zcr: 0.15, nowMs: 100, frameMs: 40, aiSpeaking: true });
  assert.equal(f1.bargeInTriggered, false);

  const f2 = vad.processFrame({ dbfs: -30, zcr: 0.15, nowMs: 140, frameMs: 40, aiSpeaking: true });
  assert.equal(f2.bargeInTriggered, true);
  assert.equal(f2.event, 'barge_in');
  assert.equal(f2.isSpeaking, true);
});

test('AdaptiveVad noise calibration updates noise floor from ambient samples', () => {
  const vad = new AdaptiveVad({ initialNoiseFloorDb: -70 });
  vad.startCalibration();
  for (const db of [-58, -56, -55, -54, -52]) {
    vad.processFrame({ dbfs: db, zcr: 0.05, nowMs: 50, frameMs: 20 });
  }
  const calibrated = vad.finishCalibration();
  assert.ok(calibrated >= -56 && calibrated <= -53);
});

test('encodeWavPcm16 produces a valid 16kHz RIFF/WAVE header and downsampled payload', () => {
  const samples = new Float32Array(4800); // 100ms @ 48kHz
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
  }
  const wav = encodeWavPcm16(samples, 48000, 16000);
  const header = String.fromCharCode(wav[0], wav[1], wav[2], wav[3]);
  const wave = String.fromCharCode(wav[8], wav[9], wav[10], wav[11]);
  assert.equal(header, 'RIFF');
  assert.equal(wave, 'WAVE');
  // 1600 samples * 2 bytes + 44 header = 3244 bytes
  assert.equal(wav.length, 44 + 1600 * 2);
});
