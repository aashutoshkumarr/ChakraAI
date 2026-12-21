import { AudioEngine } from './audio-engine.js';
import { SpeechRecognitionEngine, SpeechOutputEngine } from './speech-engine.js';
import { AiBrainRouter, PERSONAS } from './ai-brain.js';
import { ChakraVisualizer } from './visualizer.js';
import { InterviewMediaEngine } from './media-recorder-engine.js';

const STORAGE_KEY = 'chakra-voice-settings-v1';

const DEFAULT_SETTINGS = {
  theme: 'dark',
  personaId: 'interviewer',
  sensitivity: 78,
  micGain: 1.4,
  silenceTimeoutMs: 850,
  voiceBandpass: true,
  bargeInEnabled: true,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  deviceId: 'default',
  cameraDeviceId: 'default',
  provider: 'built-in',
  model: '',
  apiKey: '',
  baseUrl: '',
  customSystemPrompt: '',
  lang: 'en-US',
  voiceURI: '',
  rate: 1.05,
  pitch: 1.0,
  ttsMuted: false,
  pttMode: false,
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

const settings = loadSettings();
let serverKeys = { gemini: false, openai: false };
let sessionActive = false;
let appState = 'idle'; // 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking'
let history = [];
let pendingCommitTimer = null;
let lastSpeechEndAt = 0;
let lastSttWarnAt = 0;
let pttHeld = false;
let isProcessingTurn = false;

// DOM Elements
const els = {
  workspace: document.querySelector('.workspace'),
  personaSubtitle: document.getElementById('personaSubtitle'),
  noiseFloorValue: document.getElementById('noiseFloorValue'),
  triggerThresholdValue: document.getElementById('triggerThresholdValue'),
  latencyValue: document.getElementById('latencyValue'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  transcriptToggleBtn: document.getElementById('transcriptToggleBtn'),
  messageCountBadge: document.getElementById('messageCountBadge'),
  settingsBtn: document.getElementById('settingsBtn'),
  modeChips: document.querySelectorAll('.mode-chip'),
  stateBadge: document.getElementById('stateBadge'),
  stateLabel: document.getElementById('stateLabel'),
  orbCanvas: document.getElementById('orbCanvas'),
  currentDbfs: document.getElementById('currentDbfs'),
  meterFill: document.getElementById('meterFill'),
  floorMarker: document.getElementById('floorMarker'),
  triggerMarker: document.getElementById('triggerMarker'),
  presetBtns: document.querySelectorAll('.preset-btn[data-sens]'),
  quickCalibrateBtn: document.getElementById('quickCalibrateBtn'),
  captionText: document.getElementById('captionText'),
  muteBtn: document.getElementById('muteBtn'),
  muteLabel: document.getElementById('muteLabel'),
  sessionBtn: document.getElementById('sessionBtn'),
  sessionBtnLabel: document.getElementById('sessionBtnLabel'),
  interruptBtn: document.getElementById('interruptBtn'),
  pttToggleBtn: document.getElementById('pttToggleBtn'),
  pttLabel: document.getElementById('pttLabel'),
  textForm: document.getElementById('textForm'),
  textInput: document.getElementById('textInput'),
  providerStatusLabel: document.getElementById('providerStatusLabel'),
  transcriptList: document.getElementById('transcriptList'),
  copyTranscriptBtn: document.getElementById('copyTranscriptBtn'),
  exportTranscriptBtn: document.getElementById('exportTranscriptBtn'),
  clearTranscriptBtn: document.getElementById('clearTranscriptBtn'),
  settingsDialog: document.getElementById('settingsDialog'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  settingsForm: document.getElementById('settingsForm'),
  calibrateDialogBtn: document.getElementById('calibrateDialogBtn'),
  micSelect: document.getElementById('micSelect'),
  cameraSelect: document.getElementById('cameraSelect'),
  recBadge: document.getElementById('recBadge'),
  recTimerLabel: document.getElementById('recTimerLabel'),
  stageVisualRow: document.getElementById('stageVisualRow'),
  screenPreviewCard: document.getElementById('screenPreviewCard'),
  screenPreviewVideo: document.getElementById('screenPreviewVideo'),
  stopScreenInlineBtn: document.getElementById('stopScreenInlineBtn'),
  cameraPreviewCard: document.getElementById('cameraPreviewCard'),
  cameraPreviewVideo: document.getElementById('cameraPreviewVideo'),
  stopCamInlineBtn: document.getElementById('stopCamInlineBtn'),
  cameraBtn: document.getElementById('cameraBtn'),
  cameraBtnLabel: document.getElementById('cameraBtnLabel'),
  screenBtn: document.getElementById('screenBtn'),
  screenBtnLabel: document.getElementById('screenBtnLabel'),
  recordBtn: document.getElementById('recordBtn'),
  recordBtnLabel: document.getElementById('recordBtnLabel'),
  tabConversationBtn: document.getElementById('tabConversationBtn'),
  tabRecordingsBtn: document.getElementById('tabRecordingsBtn'),
  recordingCountBadge: document.getElementById('recordingCountBadge'),
  transcriptHeaderBar: document.getElementById('transcriptHeaderBar'),
  recordingsList: document.getElementById('recordingsList'),
  sensitivityRange: document.getElementById('sensitivityRange'),
  sensReadout: document.getElementById('sensReadout'),
  gainRange: document.getElementById('gainRange'),
  gainReadout: document.getElementById('gainReadout'),
  silenceRange: document.getElementById('silenceRange'),
  silenceReadout: document.getElementById('silenceReadout'),
  bargeInToggle: document.getElementById('bargeInToggle'),
  bandpassToggle: document.getElementById('bandpassToggle'),
  echoToggle: document.getElementById('echoToggle'),
  noiseSuppToggle: document.getElementById('noiseSuppToggle'),
  providerSelect: document.getElementById('providerSelect'),
  modelInput: document.getElementById('modelInput'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  baseUrlInput: document.getElementById('baseUrlInput'),
  customPromptInput: document.getElementById('customPromptInput'),
  langSelect: document.getElementById('langSelect'),
  voiceSelect: document.getElementById('voiceSelect'),
  rateRange: document.getElementById('rateRange'),
  rateReadout: document.getElementById('rateReadout'),
  pitchRange: document.getElementById('pitchRange'),
  pitchReadout: document.getElementById('pitchReadout'),
  ttsMuteToggle: document.getElementById('ttsMuteToggle'),
  toastRegion: document.getElementById('toastRegion'),
};

// Core Engines
const audioEngine = new AudioEngine(settings);
const sttEngine = new SpeechRecognitionEngine({ lang: settings.lang });
const ttsEngine = new SpeechOutputEngine();
const aiBrain = new AiBrainRouter();
const visualizer = new ChakraVisualizer(els.orbCanvas);
const mediaEngine = new InterviewMediaEngine();
mediaEngine.setOrbCanvas(els.orbCanvas);
let tempRecordMicStream = null;

visualizer.bindSources({
  getSpectrum: () => audioEngine.getVisualizerSpectrum(),
  getAiEnergy: (t) => ttsEngine.getSpeakingEnergy(t),
});
visualizer.start();

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 2800);
}

function setAppState(nextState, customLabel = null) {
  appState = nextState;
  visualizer.setState(nextState);
  els.stateBadge.dataset.state = nextState;

  const labels = {
    idle: 'Ready to Talk',
    listening: settings.pttMode && !pttHeld ? 'Push-to-Talk Ready (Hold Space)' : 'Listening...',
    hearing: 'Hearing Speech...',
    thinking: 'Chakra Thinking...',
    speaking: settings.bargeInEnabled ? 'Chakra Speaking (Speak to interrupt)' : 'Chakra Speaking...',
  };
  els.stateLabel.textContent = customLabel || labels[nextState] || 'Ready';
  els.interruptBtn.hidden = nextState !== 'speaking';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
}

function dbfsToPercent(db) {
  // Map [-85, -10] dBFS to [0, 100]%
  return Math.max(0, Math.min(100, ((db + 85) / 75) * 100));
}

function updateProviderBadge() {
  const p = settings.provider;
  let label = 'Built-in Chakra AI';
  if (p === 'gemini') {
    label = settings.apiKey || serverKeys.gemini ? 'Google Gemini API' : 'Gemini (No Key → Local)';
  } else if (p === 'openai') {
    label = settings.apiKey || serverKeys.openai ? 'OpenAI-Compatible API' : 'OpenAI (No Key → Local)';
  } else if (p === 'ollama') {
    label = 'Ollama Local';
  }
  els.providerStatusLabel.textContent = `Engine: ${label}`;
}

function updatePersonaUI() {
  const persona = PERSONAS[settings.personaId] || PERSONAS.interviewer;
  els.personaSubtitle.textContent = persona.name;
  els.modeChips.forEach((chip) => {
    const active = chip.dataset.persona === persona.id;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-selected', String(active));
  });
}

function updateSensitivityPresetsUI() {
  els.presetBtns.forEach((btn) => {
    const val = Number(btn.dataset.sens);
    btn.classList.toggle('active', Math.abs(val - settings.sensitivity) <= 5);
  });
}

function syncSettingsForm() {
  els.sensitivityRange.value = String(settings.sensitivity);
  els.sensReadout.textContent = `${settings.sensitivity}%`;
  els.gainRange.value = String(settings.micGain);
  els.gainReadout.textContent = `${Number(settings.micGain).toFixed(1)}×`;
  els.silenceRange.value = String(settings.silenceTimeoutMs);
  els.silenceReadout.textContent = `${settings.silenceTimeoutMs} ms`;
  els.bargeInToggle.checked = settings.bargeInEnabled;
  els.bandpassToggle.checked = settings.voiceBandpass;
  els.echoToggle.checked = settings.echoCancellation;
  els.noiseSuppToggle.checked = settings.noiseSuppression;
  els.providerSelect.value = settings.provider;
  els.modelInput.value = settings.model;
  els.apiKeyInput.value = settings.apiKey;
  els.baseUrlInput.value = settings.baseUrl;
  els.customPromptInput.value = settings.customSystemPrompt;
  els.langSelect.value = settings.lang;
  els.rateRange.value = String(settings.rate);
  els.rateReadout.textContent = `${Number(settings.rate).toFixed(2)}×`;
  els.pitchRange.value = String(settings.pitch);
  els.pitchReadout.textContent = Number(settings.pitch).toFixed(2);
  els.ttsMuteToggle.checked = settings.ttsMuted;
  updateSensitivityPresetsUI();
}

function populateVoices() {
  const voices = ttsEngine.getVoices();
  els.voiceSelect.innerHTML = '<option value="">Auto-select best natural voice</option>';
  for (const v of voices) {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.voiceURI === settings.voiceURI) {
      opt.selected = true;
    }
    els.voiceSelect.appendChild(opt);
  }
}

async function populateMicrophones() {
  try {
    const devices = await audioEngine.listInputDevices();
    els.micSelect.innerHTML = '<option value="default">Default System Microphone</option>';
    for (const dev of devices) {
      const opt = document.createElement('option');
      opt.value = dev.deviceId;
      opt.textContent = dev.label || `Microphone (${dev.deviceId.slice(0, 6)})`;
      if (dev.deviceId === settings.deviceId) {
        opt.selected = true;
      }
      els.micSelect.appendChild(opt);
    }
  } catch {
    // Ignore enumeration error before permission
  }
}

async function populateCameras() {
  try {
    const cams = await mediaEngine.listCameraDevices();
    els.cameraSelect.innerHTML = '<option value="default">Default System Camera</option>';
    for (const cam of cams) {
      const opt = document.createElement('option');
      opt.value = cam.deviceId;
      opt.textContent = cam.label || `Camera (${cam.deviceId.slice(0, 6)})`;
      if (cam.deviceId === settings.cameraDeviceId) {
        opt.selected = true;
      }
      els.cameraSelect.appendChild(opt);
    }
  } catch {
    // Ignore
  }
}

function updateMediaStageLayout() {
  const hasAny = mediaEngine.hasCamera || mediaEngine.hasScreen;
  els.stageVisualRow.classList.toggle('has-media', hasAny);
  window.setTimeout(() => visualizer.resize(), 40);
}

function setRightPanelTab(tabName) {
  const showRecs = tabName === 'recordings';
  els.tabConversationBtn.classList.toggle('active', !showRecs);
  els.tabConversationBtn.setAttribute('aria-selected', String(!showRecs));
  els.tabRecordingsBtn.classList.toggle('active', showRecs);
  els.tabRecordingsBtn.setAttribute('aria-selected', String(showRecs));

  els.transcriptHeaderBar.hidden = showRecs;
  els.transcriptList.hidden = showRecs;
  els.recordingsList.hidden = !showRecs;
}

function renderRecordingsList() {
  const recs = mediaEngine.recordings;
  els.recordingCountBadge.textContent = String(recs.length);
  if (recs.length === 0) {
    els.recordingsList.innerHTML =
      '<div class="empty-transcript"><p>Click <strong>Record</strong> to capture your camera, shared screen, and interview audio as a downloadable video.</p></div>';
    return;
  }

  els.recordingsList.innerHTML = '';
  for (const item of recs) {
    const card = document.createElement('article');
    card.className = 'recording-card';

    const video = document.createElement('video');
    video.controls = true;
    video.preload = 'metadata';
    video.src = item.url;

    const meta = document.createElement('div');
    meta.className = 'recording-meta';
    const modeLabel =
      item.hadScreen && item.hadCamera
        ? 'Screen + Cam'
        : item.hadScreen
          ? 'Screen Share'
          : item.hadCamera
            ? 'Camera'
            : 'Voice Orb';
    const mb = (item.sizeBytes / (1024 * 1024)).toFixed(2);
    meta.innerHTML = `<span>${modeLabel} • ${item.durationText}</span><span>${item.createdAt} • ${mb} MB</span>`;

    const actions = document.createElement('div');
    actions.className = 'recording-actions';

    const dl = document.createElement('a');
    dl.className = 'recording-download';
    dl.href = item.url;
    dl.download = item.filename;
    dl.textContent = 'Download Video';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      URL.revokeObjectURL(item.url);
      mediaEngine.recordings = mediaEngine.recordings.filter((r) => r.id !== item.id);
      renderRecordingsList();
    });

    actions.append(dl, delBtn);
    card.append(video, meta, actions);
    els.recordingsList.appendChild(card);
  }
}

function renderCaption(text, isInterim = false) {
  els.captionText.className = isInterim ? 'caption-interim' : '';
  els.captionText.textContent = text;
}

function appendMessage(role, content, meta = {}) {
  const empty = els.transcriptList.querySelector('.empty-transcript');
  if (empty) empty.remove();

  const item = {
    role,
    content,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    latencyMs: meta.latencyMs ?? null,
    provider: meta.provider ?? null,
  };
  history.push(item);
  els.messageCountBadge.textContent = String(history.length);

  const card = document.createElement('article');
  card.className = `msg-card ${role}`;

  const metaRow = document.createElement('div');
  metaRow.className = 'msg-meta';

  const roleEl = document.createElement('span');
  roleEl.className = 'msg-role';
  roleEl.textContent = role === 'user' ? 'You' : 'Chakra AI';

  const rightMeta = document.createElement('span');
  rightMeta.textContent = item.latencyMs ? `${item.timestamp} • ${item.latencyMs} ms` : item.timestamp;

  metaRow.append(roleEl, rightMeta);

  const bodyEl = document.createElement('p');
  bodyEl.className = 'msg-body';
  bodyEl.textContent = content;

  card.append(metaRow, bodyEl);
  els.transcriptList.appendChild(card);
  els.transcriptList.scrollTop = els.transcriptList.scrollHeight;
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getTtsOptions() {
  const hasOpenAi = serverKeys.openai || (settings.provider === 'openai' && Boolean(settings.apiKey));
  return {
    useServerTts: hasOpenAi,
    apiKey: settings.provider === 'openai' ? settings.apiKey : '',
    baseUrl: settings.provider === 'openai' ? settings.baseUrl : '',
    voice: 'alloy',
  };
}

function hasAudioTranscribeKey() {
  return Boolean(
    serverKeys.openai ||
      serverKeys.gemini ||
      ((settings.provider === 'openai' || settings.provider === 'gemini') && settings.apiKey)
  );
}

async function transcribeCapturedAudio() {
  const wavBytes = audioEngine.consumeCapturedWav();
  if (!wavBytes) return;

  if (!hasAudioTranscribeKey()) {
    if (sttBrowserBlocked) {
      renderCaption('Browser STT is blocked here. Add a Gemini/OpenAI key in Settings or open in Chrome/Edge.', false);
    }
    return;
  }

  setAppState('thinking', 'Transcribing speech...');
  renderCaption('Transcribing your voice...', true);
  try {
    const res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: uint8ToBase64(wavBytes),
        mimeType: 'audio/wav',
        lang: settings.lang,
        provider: settings.provider === 'gemini' || settings.provider === 'openai' ? settings.provider : undefined,
        apiKey: settings.apiKey || undefined,
        baseUrl: settings.baseUrl || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401 || res.status === 429) {
        serverKeys.openai = false;
        renderCaption(
          'OpenAI key quota/auth unavailable here. Open http://127.0.0.1:3000 in Google Chrome or Edge for free built-in voice STT, or add a Gemini key in Settings.',
          false
        );
      }
      throw new Error(data.error || 'Audio transcription failed');
    }
    const text = String(data.text || '').trim();
    if (text) {
      await processUserTurn(text);
    } else {
      setAppState(sessionActive ? 'listening' : 'idle');
      renderCaption('Heard sound, but no clear words detected — try speaking closer to the mic.', false);
    }
  } catch (err) {
    showToast(`Transcription error: ${err.message}`);
    setAppState(sessionActive ? 'listening' : 'idle');
  }
}

let sttBrowserBlocked = false;

async function processUserTurn(rawText) {
  const text = String(rawText || '').trim();
  if (!text || isProcessingTurn) return;

  isProcessingTurn = true;
  if (pendingCommitTimer) {
    window.clearTimeout(pendingCommitTimer);
    pendingCommitTimer = null;
  }

  ttsEngine.stop(false);
  audioEngine.setAiSpeaking(false);
  audioEngine.clearCapturedAudio();
  sttEngine.clearBuffers();

  appendMessage('user', text);
  renderCaption(`You: ${text}`, false);
  setAppState('thinking');

  const t0 = performance.now();
  try {
    const useServerProxy =
      (settings.provider === 'gemini' && !settings.apiKey && serverKeys.gemini) ||
      (settings.provider === 'openai' && !settings.apiKey && serverKeys.openai);

    const { reply } = await aiBrain.respond({
      userText: text,
      history: history.slice(0, -1),
      personaId: settings.personaId,
      customSystemPrompt: settings.customSystemPrompt,
      provider: settings.provider,
      apiKey: settings.apiKey,
      model: settings.model,
      baseUrl: settings.baseUrl,
      useServerProxy,
    });

    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    els.latencyValue.textContent = `${latencyMs} ms`;

    const cleanReply = reply || "I'm ready — could you say that again?";
    appendMessage('assistant', cleanReply, { latencyMs });
    renderCaption(cleanReply, false);

    if (!settings.ttsMuted && ttsEngine.isSupported) {
      setAppState('speaking');
      audioEngine.setAiSpeaking(true);
      sttEngine.setPausedForAi(true);
      ttsEngine.speak(cleanReply, getTtsOptions());
    } else {
      setAppState(sessionActive ? 'listening' : 'idle');
    }
  } catch (err) {
    showToast(`AI Error: ${err.message}`);
    setAppState(sessionActive ? 'listening' : 'idle');
  } finally {
    isProcessingTurn = false;
  }
}

async function startSession() {
  ttsEngine.prime();
  try {
    await audioEngine.start();
    await populateMicrophones();

    if (settings.pttMode) {
      audioEngine.setMuted(!pttHeld);
    } else {
      audioEngine.setMuted(false);
    }

    sttEngine.setLanguage(settings.lang);
    sttEngine.start();

    sessionActive = true;
    els.sessionBtn.classList.add('active');
    els.sessionBtnLabel.textContent = 'End Voice';
    els.muteBtn.disabled = false;
    setAppState('listening');

    // Greet on a fresh session
    if (history.length === 0) {
      const persona = PERSONAS[settings.personaId] || PERSONAS.interviewer;
      appendMessage('assistant', persona.greeting);
      renderCaption(persona.greeting, false);
      if (!settings.ttsMuted && ttsEngine.isSupported) {
        setAppState('speaking');
        audioEngine.setAiSpeaking(true);
        sttEngine.setPausedForAi(true);
        ttsEngine.speak(persona.greeting, getTtsOptions());
      }
    }
  } catch (err) {
    showToast(err.message || 'Could not access microphone.');
    await stopSession();
  }
}

async function stopSession() {
  sessionActive = false;
  pttHeld = false;
  if (pendingCommitTimer) {
    window.clearTimeout(pendingCommitTimer);
    pendingCommitTimer = null;
  }
  sttEngine.stop();
  ttsEngine.stop(false);
  audioEngine.setAiSpeaking(false);
  await audioEngine.stop();

  els.sessionBtn.classList.remove('active');
  els.sessionBtnLabel.textContent = 'Start Voice';
  els.muteBtn.disabled = true;
  els.muteBtn.classList.remove('is-muted');
  els.muteLabel.textContent = 'Mute';
  els.meterFill.style.width = '0%';
  els.currentDbfs.textContent = '-90 dB';
  setAppState('idle');
}

function handleBargeIn() {
  if (!sessionActive) return;
  ttsEngine.stop(true);
  audioEngine.setAiSpeaking(false);
  sttEngine.setPausedForAi(false);
  sttEngine.clearBuffers();
  setAppState('hearing');
}

// --- AudioEngine Events ---
audioEngine.addEventListener('metrics', (e) => {
  const m = e.detail;
  els.currentDbfs.textContent = `${Math.round(m.dbfs)} dB`;
  els.noiseFloorValue.textContent = `${Math.round(m.noiseFloorDb)} dB`;
  els.triggerThresholdValue.textContent = `${Math.round(m.triggerDb)} dB`;

  els.meterFill.style.width = `${dbfsToPercent(m.dbfs)}%`;
  els.floorMarker.style.left = `${dbfsToPercent(m.noiseFloorDb)}%`;
  els.triggerMarker.style.left = `${dbfsToPercent(m.triggerDb)}%`;

  visualizer.setMicLevel(m.normalizedLevel);
});

audioEngine.addEventListener('speechstart', () => {
  if (!sessionActive || audioEngine.isMuted) return;
  if (pendingCommitTimer) {
    window.clearTimeout(pendingCommitTimer);
    pendingCommitTimer = null;
  }
  if (appState !== 'thinking' && appState !== 'speaking') {
    setAppState('hearing');
  }
});

audioEngine.addEventListener('bargein', () => {
  if (!sessionActive || !settings.bargeInEnabled) return;
  handleBargeIn();
  showToast('Interrupted — listening');
});

audioEngine.addEventListener('speechend', () => {
  if (!sessionActive || audioEngine.isMuted || settings.pttMode) return;
  lastSpeechEndAt = performance.now();

  if (appState === 'hearing') {
    setAppState('listening');
  }

  // Wait briefly for SpeechRecognition's final token, then commit briskly (or fall back to WAV transcription)
  if (pendingCommitTimer) window.clearTimeout(pendingCommitTimer);
  pendingCommitTimer = window.setTimeout(() => {
    const flushed = sttEngine.flushTranscript();
    if (flushed) {
      audioEngine.clearCapturedAudio();
      processUserTurn(flushed);
    } else {
      transcribeCapturedAudio();
    }
  }, 220);
});

// --- STT Events ---
sttEngine.addEventListener('transcript', (e) => {
  if (!sessionActive || audioEngine.isMuted) return;
  const { text, hasFinal } = e.detail;
  renderCaption(text, true);

  if (appState === 'listening') {
    setAppState('hearing');
  }

  // If VAD already fired speech_end very recently and STT just delivered final text, commit immediately.
  // Also schedule a fallback commit if STT finalized while VAD isn't holding speech open (e.g. Strict threshold).
  if (hasFinal && !settings.pttMode && !audioEngine.lastMetrics.isSpeaking) {
    if (performance.now() - lastSpeechEndAt < 450) {
      const flushed = sttEngine.flushTranscript();
      if (flushed) {
        processUserTurn(flushed);
      }
    } else {
      if (pendingCommitTimer) window.clearTimeout(pendingCommitTimer);
      pendingCommitTimer = window.setTimeout(() => {
        if (!audioEngine.lastMetrics.isSpeaking) {
          const flushed = sttEngine.flushTranscript();
          if (flushed) {
            processUserTurn(flushed);
          }
        }
      }, 360);
    }
  }
});

sttEngine.addEventListener('unsupported', (e) => {
  sttBrowserBlocked = true;
  if (!hasAudioTranscribeKey()) {
    showToast(e.detail.message);
  }
});

sttEngine.addEventListener('error', (e) => {
  if (e.detail.fatal) {
    sttBrowserBlocked = true;
    showToast(`Speech recognition blocked (${e.detail.error}). Check microphone permissions.`);
    return;
  }
  if (e.detail.error === 'network') {
    sttBrowserBlocked = true;
  }
  const now = performance.now();
  if (now - lastSttWarnAt > 8000) {
    lastSttWarnAt = now;
    if (e.detail.error === 'network') {
      if (hasAudioTranscribeKey()) {
        showToast('Using server Whisper/Audio transcription (browser cloud STT unavailable).');
      } else {
        showToast('Speech-to-Text network error: browser STT requires internet access.');
      }
    } else if (e.detail.error === 'audio-capture') {
      showToast('Microphone capture error for Speech-to-Text. Check device selection.');
    } else {
      showToast(`Speech recognition notice: ${e.detail.error}`);
    }
  }
});

// --- TTS Events ---
ttsEngine.addEventListener('voicesloaded', populateVoices);

ttsEngine.addEventListener('end', () => {
  audioEngine.setAiSpeaking(false);
  sttEngine.setPausedForAi(false);
  if (sessionActive) {
    setAppState('listening');
  } else {
    setAppState('idle');
  }
});

ttsEngine.addEventListener('interrupted', () => {
  audioEngine.setAiSpeaking(false);
  sttEngine.setPausedForAi(false);
});

// --- UI Event Listeners ---
els.sessionBtn.addEventListener('click', () => {
  if (sessionActive) {
    stopSession();
  } else {
    startSession();
  }
});

els.muteBtn.addEventListener('click', () => {
  if (!sessionActive) return;
  const nextMuted = !audioEngine.isMuted;
  audioEngine.setMuted(nextMuted);
  els.muteBtn.classList.toggle('is-muted', nextMuted);
  els.muteLabel.textContent = nextMuted ? 'Unmute' : 'Mute';
  setAppState(nextMuted ? 'idle' : 'listening', nextMuted ? 'Microphone Muted' : null);
});

els.interruptBtn.addEventListener('click', handleBargeIn);

els.pttToggleBtn.addEventListener('click', () => {
  settings.pttMode = !settings.pttMode;
  saveSettings(settings);
  els.pttToggleBtn.classList.toggle('ptt-active', settings.pttMode);
  els.pttLabel.textContent = settings.pttMode ? 'Push-to-Talk' : 'Hands-Free';

  if (sessionActive) {
    audioEngine.setMuted(settings.pttMode ? !pttHeld : false);
    setAppState('listening');
  }
  showToast(settings.pttMode ? 'Push-to-Talk enabled: hold Space to speak' : 'Hands-Free VAD mode enabled');
});

els.modeChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    settings.personaId = chip.dataset.persona;
    saveSettings(settings);
    updatePersonaUI();
    aiBrain.reset();
    showToast(`Switched to ${PERSONAS[settings.personaId].name}`);
  });
});

els.presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const val = Number(btn.dataset.sens);
    settings.sensitivity = val;
    saveSettings(settings);
    audioEngine.updateConfig({ sensitivity: val });
    syncSettingsForm();
    showToast(`Sensitivity set to ${btn.textContent} (${val}%)`);
  });
});

async function runCalibration() {
  if (!sessionActive) {
    showToast('Start voice session first to calibrate your microphone.');
    return;
  }
  showToast('Calibrating room noise floor for 1.2s — stay quiet...');
  const floor = await audioEngine.calibrateNoiseFloor(1200);
  if (floor !== null) {
    showToast(`Noise floor calibrated to ${Math.round(floor)} dB`);
  }
}

els.quickCalibrateBtn.addEventListener('click', runCalibration);
els.calibrateDialogBtn.addEventListener('click', runCalibration);

els.textForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = els.textInput.value.trim();
  if (!val) return;
  els.textInput.value = '';
  processUserTurn(val);
});

els.themeToggleBtn.addEventListener('click', () => {
  settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
  saveSettings(settings);
  applyTheme(settings.theme);
});

els.transcriptToggleBtn.addEventListener('click', () => {
  const collapsed = els.workspace.classList.toggle('transcript-collapsed');
  els.transcriptToggleBtn.setAttribute('aria-expanded', String(!collapsed));
});

els.copyTranscriptBtn.addEventListener('click', async () => {
  if (history.length === 0) return;
  const text = history
    .map((m) => `[${m.timestamp}] ${m.role === 'user' ? 'You' : 'Chakra AI'}: ${m.content}`)
    .join('\n\n');
  await navigator.clipboard.writeText(text);
  showToast('Transcript copied to clipboard');
});

els.exportTranscriptBtn.addEventListener('click', () => {
  if (history.length === 0) return;
  const md = [
    `# Chakra Voice AI Transcript`,
    `Persona: ${(PERSONAS[settings.personaId] || PERSONAS.interviewer).name}`,
    '',
    ...history.map((m) => `### ${m.role === 'user' ? 'You' : 'Chakra AI'} (${m.timestamp})\n${m.content}`),
  ].join('\n\n');
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `chakra-transcript-${Date.now()}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

els.clearTranscriptBtn.addEventListener('click', () => {
  history = [];
  aiBrain.reset();
  els.messageCountBadge.textContent = '0';
  els.transcriptList.innerHTML =
    '<div class="empty-transcript"><p>Your live voice conversation will appear here with timestamps and turn latencies.</p></div>';
  renderCaption('Transcript cleared. Ready whenever you are.', false);
});

// Settings Dialog
els.settingsBtn.addEventListener('click', async () => {
  await populateMicrophones();
  await populateCameras();
  populateVoices();
  syncSettingsForm();
  els.settingsDialog.showModal();
});

// --- Interview Camera, Screen Share & Recording ---
els.tabConversationBtn.addEventListener('click', () => setRightPanelTab('conversation'));
els.tabRecordingsBtn.addEventListener('click', () => setRightPanelTab('recordings'));

async function toggleCamera() {
  if (mediaEngine.hasCamera) {
    mediaEngine.stopCamera();
    return;
  }
  try {
    await mediaEngine.startCamera(settings.cameraDeviceId);
    await populateCameras();
    showToast('Camera enabled for interview');
  } catch (err) {
    showToast(err.message || 'Could not access camera.');
  }
}

async function toggleScreenShare() {
  if (mediaEngine.hasScreen) {
    mediaEngine.stopScreenShare();
    return;
  }
  try {
    await mediaEngine.startScreenShare();
    showToast('Screen sharing active');
  } catch (err) {
    if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
      showToast(err.message || 'Could not start screen share.');
    }
  }
}

async function toggleRecording() {
  if (mediaEngine.isRecording) {
    mediaEngine.stopRecording();
    return;
  }
  try {
    let micStream = audioEngine.stream;
    if (!micStream && navigator.mediaDevices?.getUserMedia) {
      try {
        tempRecordMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStream = tempRecordMicStream;
      } catch {
        // Proceed recording video even if mic wasn't granted
      }
    }
    await mediaEngine.startRecording({ micStream });
    showToast('Interview recording started');
  } catch (err) {
    showToast(err.message || 'Could not start recording.');
  }
}

els.cameraBtn.addEventListener('click', toggleCamera);
els.stopCamInlineBtn.addEventListener('click', () => mediaEngine.stopCamera());
els.screenBtn.addEventListener('click', toggleScreenShare);
els.stopScreenInlineBtn.addEventListener('click', () => mediaEngine.stopScreenShare());
els.recordBtn.addEventListener('click', toggleRecording);

mediaEngine.addEventListener('camerachange', (e) => {
  const { active, stream } = e.detail;
  els.cameraPreviewVideo.srcObject = stream || null;
  els.cameraPreviewCard.hidden = !active;
  els.cameraBtn.classList.toggle('is-active-media', active);
  els.cameraBtnLabel.textContent = active ? 'Cam On' : 'Camera';
  updateMediaStageLayout();
});

mediaEngine.addEventListener('screenchange', (e) => {
  const { active, stream } = e.detail;
  els.screenPreviewVideo.srcObject = stream || null;
  els.screenPreviewCard.hidden = !active;
  els.screenBtn.classList.toggle('is-active-media', active);
  els.screenBtnLabel.textContent = active ? 'Sharing' : 'Screen';
  updateMediaStageLayout();
});

mediaEngine.addEventListener('recordingstart', () => {
  els.recBadge.hidden = false;
  els.recTimerLabel.textContent = 'REC 00:00';
  els.recordBtn.classList.add('is-recording');
  els.recordBtnLabel.textContent = 'Stop Rec';
});

mediaEngine.addEventListener('recordingtick', (e) => {
  els.recTimerLabel.textContent = `REC ${e.detail.formatted}`;
});

mediaEngine.addEventListener('recordingready', (e) => {
  if (tempRecordMicStream) {
    for (const t of tempRecordMicStream.getTracks()) t.stop();
    tempRecordMicStream = null;
  }
  els.recBadge.hidden = true;
  els.recordBtn.classList.remove('is-recording');
  els.recordBtnLabel.textContent = 'Record';
  renderRecordingsList();
  // Ensure panel is visible and switch to Recordings tab so user can watch/download immediately
  els.workspace.classList.remove('transcript-collapsed');
  els.transcriptToggleBtn.setAttribute('aria-expanded', 'true');
  setRightPanelTab('recordings');
  showToast(`Recording saved (${e.detail.durationText})`);
});

els.closeSettingsBtn.addEventListener('click', () => {
  els.settingsDialog.close();
});

els.settingsDialog.addEventListener('click', (e) => {
  if (e.target === els.settingsDialog) {
    els.settingsDialog.close();
  }
});

// Live settings updates
els.sensitivityRange.addEventListener('input', () => {
  settings.sensitivity = Number(els.sensitivityRange.value);
  els.sensReadout.textContent = `${settings.sensitivity}%`;
  audioEngine.updateConfig({ sensitivity: settings.sensitivity });
  updateSensitivityPresetsUI();
  saveSettings(settings);
});

els.gainRange.addEventListener('input', () => {
  settings.micGain = Number(els.gainRange.value);
  els.gainReadout.textContent = `${settings.micGain.toFixed(1)}×`;
  audioEngine.updateConfig({ micGain: settings.micGain });
  saveSettings(settings);
});

els.silenceRange.addEventListener('input', () => {
  settings.silenceTimeoutMs = Number(els.silenceRange.value);
  els.silenceReadout.textContent = `${settings.silenceTimeoutMs} ms`;
  audioEngine.updateConfig({ silenceTimeoutMs: settings.silenceTimeoutMs });
  saveSettings(settings);
});

els.rateRange.addEventListener('input', () => {
  settings.rate = Number(els.rateRange.value);
  els.rateReadout.textContent = `${settings.rate.toFixed(2)}×`;
  ttsEngine.setConfig({ rate: settings.rate });
  saveSettings(settings);
});

els.pitchRange.addEventListener('input', () => {
  settings.pitch = Number(els.pitchRange.value);
  els.pitchReadout.textContent = settings.pitch.toFixed(2);
  ttsEngine.setConfig({ pitch: settings.pitch });
  saveSettings(settings);
});

els.settingsForm.addEventListener('change', async (e) => {
  const target = e.target;
  settings.bargeInEnabled = els.bargeInToggle.checked;
  settings.voiceBandpass = els.bandpassToggle.checked;
  settings.echoCancellation = els.echoToggle.checked;
  settings.noiseSuppression = els.noiseSuppToggle.checked;
  settings.provider = els.providerSelect.value;
  settings.model = els.modelInput.value.trim();
  settings.apiKey = els.apiKeyInput.value.trim();
  settings.baseUrl = els.baseUrlInput.value.trim();
  settings.customSystemPrompt = els.customPromptInput.value.trim();
  settings.lang = els.langSelect.value;
  settings.voiceURI = els.voiceSelect.value;
  settings.ttsMuted = els.ttsMuteToggle.checked;
  const prevDevice = settings.deviceId;
  const prevCamera = settings.cameraDeviceId;
  settings.deviceId = els.micSelect.value;
  settings.cameraDeviceId = els.cameraSelect.value;

  saveSettings(settings);
  updateProviderBadge();
  ttsEngine.setConfig({
    voiceURI: settings.voiceURI,
    rate: settings.rate,
    pitch: settings.pitch,
    muted: settings.ttsMuted,
  });
  sttEngine.setLanguage(settings.lang);
  audioEngine.updateConfig({
    bargeInEnabled: settings.bargeInEnabled,
    voiceBandpass: settings.voiceBandpass,
    echoCancellation: settings.echoCancellation,
    noiseSuppression: settings.noiseSuppression,
    deviceId: settings.deviceId,
  });

  if (
    sessionActive &&
    (target === els.micSelect || target === els.echoToggle || target === els.noiseSuppToggle) &&
    (prevDevice !== settings.deviceId || target !== els.micSelect)
  ) {
    await audioEngine.restart();
  }

  if (target === els.cameraSelect && prevCamera !== settings.cameraDeviceId && mediaEngine.hasCamera) {
    mediaEngine.stopCamera();
    await mediaEngine.startCamera(settings.cameraDeviceId);
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
  if (els.settingsDialog.open) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (settings.pttMode && sessionActive) {
      if (!pttHeld) {
        pttHeld = true;
        if (appState === 'speaking') handleBargeIn();
        audioEngine.setMuted(false);
        setAppState('hearing', 'Push-to-Talk Active...');
      }
      return;
    }

    if (!e.repeat) {
      if (!sessionActive) {
        startSession();
      } else if (appState === 'speaking') {
        handleBargeIn();
      } else {
        stopSession();
      }
    }
  } else if (e.key.toLowerCase() === 'm' && sessionActive) {
    els.muteBtn.click();
  } else if (e.key === 'Escape' && appState === 'speaking') {
    handleBargeIn();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && settings.pttMode && sessionActive && pttHeld) {
    pttHeld = false;
    audioEngine.setMuted(true);
    setAppState('listening');
    window.setTimeout(() => {
      const flushed = sttEngine.flushTranscript();
      if (flushed) {
        audioEngine.clearCapturedAudio();
        processUserTurn(flushed);
      } else {
        transcribeCapturedAudio();
      }
    }, 240);
  }
});

// Boot initialization
async function init() {
  applyTheme(settings.theme);
  updatePersonaUI();
  updateProviderBadge();
  syncSettingsForm();
  populateVoices();
  if (window.innerWidth <= 780) {
    els.workspace.classList.add('transcript-collapsed');
    els.transcriptToggleBtn.setAttribute('aria-expanded', 'false');
  }
  els.pttToggleBtn.classList.toggle('ptt-active', settings.pttMode);
  els.pttLabel.textContent = settings.pttMode ? 'Push-to-Talk' : 'Hands-Free';

  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = await res.json();
      serverKeys = data.serverKeys || { gemini: false, openai: false };
      updateProviderBadge();
    }
  } catch {
    // Offline/static fallback
  }
}

init();
