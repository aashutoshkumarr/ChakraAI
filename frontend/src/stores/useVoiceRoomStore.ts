import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { cleanAiText } from '../utils/textClean';
import { AudioEngine } from '../services/audioEngine';
import { InterviewMediaEngine } from '../services/mediaRecorderEngine';
import { SpeechOutputEngine, SpeechRecognitionEngine } from '../services/speechEngine';
import { InterviewWsClient } from '../services/wsClient';
import type {
  InterviewRecord,
  InterviewReport,
  InterviewState,
  RecordingClip,
  TranscriptMessage,
  VoiceSettings,
  VoiceTelemetry,
} from '../types/interview';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Independent Voice Room state store — completely decoupled from Dashboard/Setup state.
 * Synchronizes with the server-authoritative WebSocket State Machine, AudioWorklet VAD,
 * Barge-In cancellation tokens, and Camera/Screen composite recording.
 */
export function useVoiceRoomStore(settings: VoiceSettings, serverKeys: { gemini: boolean; openai: boolean }) {
  const [interview, setInterview] = useState<InterviewRecord | null>(null);
  const [serverState, setServerState] = useState<InterviewState>('READY');
  const [wsStatus, setWsStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [voiceActive, setVoiceActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isHearingSpeech, setIsHearingSpeech] = useState(false);
  const [caption, setCaption] = useState('Click Start Voice or type below to begin your interview.');
  const [captionInterim, setCaptionInterim] = useState(false);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [telemetry, setTelemetry] = useState<VoiceTelemetry>({
    dbfs: -90,
    noiseFloorDb: -58,
    triggerDb: -50,
    normalizedLevel: 0,
    isSpeaking: false,
  });
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recDuration, setRecDuration] = useState('00:00');
  const [recordings, setRecordings] = useState<RecordingClip[]>([]);

  const audioRef = useRef<AudioEngine | null>(null);
  const sttRef = useRef<SpeechRecognitionEngine | null>(null);
  const ttsRef = useRef<SpeechOutputEngine | null>(null);
  const mediaRef = useRef<InterviewMediaEngine | null>(null);
  const wsRef = useRef<InterviewWsClient | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const serverKeysRef = useRef(serverKeys);
  serverKeysRef.current = serverKeys;
  const voiceActiveRef = useRef(voiceActive);
  voiceActiveRef.current = voiceActive;
  const attachedIdRef = useRef<string | null>(null);
  const activeGenerationRef = useRef(0);
  const commitTimerRef = useRef<number | null>(null);
  const lastSpeechEndRef = useRef(0);
  const sttBlockedRef = useRef(false);
  const tempRecStreamRef = useRef<MediaStream | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  if (!audioRef.current) audioRef.current = new AudioEngine(settings);
  if (!sttRef.current) sttRef.current = new SpeechRecognitionEngine(settings.lang);
  if (!ttsRef.current) ttsRef.current = new SpeechOutputEngine();
  if (!mediaRef.current) mediaRef.current = new InterviewMediaEngine();

  useEffect(() => {
    audioRef.current?.updateConfig(settings);
    sttRef.current?.setLanguage(settings.lang);
    ttsRef.current?.setConfig({
      voiceURI: settings.voiceURI,
      rate: settings.rate,
      pitch: settings.pitch,
      muted: settings.ttsMuted,
    });
  }, [settings]);

  const submitUserTurn = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (commitTimerRef.current) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    ttsRef.current?.stop(false);
    audioRef.current?.setAiSpeaking(false);
    audioRef.current?.clearCapturedAudio();
    sttRef.current?.clearBuffers();

    setCaption(`You: ${clean}`);
    setCaptionInterim(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}`,
        turn_id: prev.length + 1,
        role: 'user',
        content: clean,
        created_at: new Date().toISOString(),
      },
    ]);

    const s = settingsRef.current;
    wsRef.current?.send('transcript.final', {
      text: clean,
      provider: s.provider,
      api_key: s.apiKey || undefined,
      model: s.model || undefined,
      base_url: s.baseUrl || undefined,
    });
  }, []);

  const transcribeCapturedAudio = useCallback(async () => {
    const wav = audioRef.current?.consumeCapturedWav();
    if (!wav) return;
    const s = settingsRef.current;
    const keys = serverKeysRef.current;
    const hasKey = Boolean(
      keys.openai || keys.gemini || ((s.provider === 'openai' || s.provider === 'gemini') && s.apiKey)
    );
    if (!hasKey) {
      if (sttBlockedRef.current) {
        setCaption('Browser STT unavailable here. Use Chrome/Edge or add a Gemini/OpenAI key in Settings.');
      }
      return;
    }

    setCaption('Transcribing your voice...');
    setCaptionInterim(true);
    try {
      const res = await fetch('/api/v1/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: uint8ToBase64(wav),
          mimeType: 'audio/wav',
          lang: s.lang,
          provider: s.provider === 'gemini' || s.provider === 'openai' ? s.provider : undefined,
          apiKey: s.apiKey || undefined,
          baseUrl: s.baseUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Transcription failed');
      if (data.text) submitUserTurn(data.text);
      else setCaption('Listening...');
    } catch (err: any) {
      notify(`STT Error: ${err.message}`);
    }
  }, [notify, submitUserTurn]);

  useEffect(() => {
    const audio = audioRef.current!;
    const stt = sttRef.current!;
    const tts = ttsRef.current!;
    const media = mediaRef.current!;

    const onMetrics = (e: Event) => setTelemetry((e as CustomEvent<VoiceTelemetry>).detail);
    const onSpeechStart = () => {
      if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
      setIsHearingSpeech(true);
    };
    const onBargeIn = () => {
      tts.stop(true);
      audio.setAiSpeaking(false);
      stt.setPausedForAi(false);
      stt.clearBuffers();
      setIsHearingSpeech(true);
      wsRef.current?.send('audio.barge_in');
      notify('Interrupted AI — listening');
    };
    const onSpeechEnd = () => {
      setIsHearingSpeech(false);
      lastSpeechEndRef.current = performance.now();
      if (settingsRef.current.pttMode) return;
      if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = window.setTimeout(() => {
        const flushed = stt.flushTranscript();
        if (flushed) {
          audio.clearCapturedAudio();
          submitUserTurn(flushed);
        } else {
          transcribeCapturedAudio();
        }
      }, 220);
    };
    const onTranscript = (e: Event) => {
      const { text, hasFinal } = (e as CustomEvent<{ text: string; hasFinal: boolean }>).detail;
      setCaption(text);
      setCaptionInterim(true);
      if (hasFinal && !settingsRef.current.pttMode && !audio.lastMetrics.isSpeaking) {
        if (performance.now() - lastSpeechEndRef.current < 450) {
          const flushed = stt.flushTranscript();
          if (flushed) submitUserTurn(flushed);
        } else {
          if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
          commitTimerRef.current = window.setTimeout(() => {
            if (!audio.lastMetrics.isSpeaking) {
              const flushed = stt.flushTranscript();
              if (flushed) submitUserTurn(flushed);
            }
          }, 360);
        }
      }
    };
    const onSttError = (e: Event) => {
      const { error } = (e as CustomEvent<{ error: string }>).detail;
      if (error === 'network' || error === 'not-allowed') sttBlockedRef.current = true;
    };
    const onUnsupported = () => {
      sttBlockedRef.current = true;
    };
    const onTtsEnd = (e: Event) => {
      const genId = (e as CustomEvent<{ generationId?: number }>).detail?.generationId;
      audio.setAiSpeaking(false);
      stt.setPausedForAi(false);
      wsRef.current?.send('ai.playback_ended', { generation_id: genId });
    };

    const onCamChange = (e: Event) => {
      const { active, stream } = (e as CustomEvent).detail;
      setCameraActive(active);
      setCameraStream(stream);
    };
    const onScreenChange = (e: Event) => {
      const { active, stream } = (e as CustomEvent).detail;
      setScreenActive(active);
      setScreenStream(stream);
    };
    const onRecStart = () => {
      setIsRecording(true);
      setRecDuration('00:00');
    };
    const onRecTick = (e: Event) => setRecDuration((e as CustomEvent<string>).detail);
    const onRecReady = (e: Event) => {
      if (tempRecStreamRef.current) {
        for (const t of tempRecStreamRef.current.getTracks()) t.stop();
        tempRecStreamRef.current = null;
      }
      setIsRecording(false);
      const clip = (e as CustomEvent<RecordingClip>).detail;
      setRecordings((prev) => [clip, ...prev]);
      notify(`Recording saved (${clip.durationText})`);
    };

    audio.addEventListener('metrics', onMetrics);
    audio.addEventListener('speechstart', onSpeechStart);
    audio.addEventListener('bargein', onBargeIn);
    audio.addEventListener('speechend', onSpeechEnd);
    stt.addEventListener('transcript', onTranscript);
    stt.addEventListener('error', onSttError);
    stt.addEventListener('unsupported', onUnsupported);
    tts.addEventListener('end', onTtsEnd);
    media.addEventListener('camerachange', onCamChange);
    media.addEventListener('screenchange', onScreenChange);
    media.addEventListener('recordingstart', onRecStart);
    media.addEventListener('recordingtick', onRecTick);
    media.addEventListener('recordingready', onRecReady);

    return () => {
      audio.removeEventListener('metrics', onMetrics);
      audio.removeEventListener('speechstart', onSpeechStart);
      audio.removeEventListener('bargein', onBargeIn);
      audio.removeEventListener('speechend', onSpeechEnd);
      stt.removeEventListener('transcript', onTranscript);
      stt.removeEventListener('error', onSttError);
      stt.removeEventListener('unsupported', onUnsupported);
      tts.removeEventListener('end', onTtsEnd);
      media.removeEventListener('camerachange', onCamChange);
      media.removeEventListener('screenchange', onScreenChange);
      media.removeEventListener('recordingstart', onRecStart);
      media.removeEventListener('recordingtick', onRecTick);
      media.removeEventListener('recordingready', onRecReady);
      audio.stop();
      stt.stop();
      tts.stop(false);
      media.stopAll();
      wsRef.current?.disconnect();
      attachedIdRef.current = null;
    };
  }, [notify, submitUserTurn, transcribeCapturedAudio]);

  const attachInterview = useCallback(
    async (record: InterviewRecord) => {
      if (attachedIdRef.current === record.id) return;
      attachedIdRef.current = record.id;
      setInterview(record);
      setServerState(record.state);

      try {
        const details = await apiClient.getInterview(record.id);
        setMessages(details.messages);
      } catch {
        setMessages([]);
      }

      wsRef.current?.disconnect();
      const client = new InterviewWsClient(
        (ev) => {
          if (ev.type === 'session.state') {
            if (ev.payload.state) setServerState(ev.payload.state);
          } else if (ev.type === 'response.cancelled') {
            activeGenerationRef.current = ev.payload.generation_id ?? activeGenerationRef.current + 1;
            ttsRef.current?.stop(false);
            audioRef.current?.setAiSpeaking(false);
            sttRef.current?.setPausedForAi(false);
            setServerState(ev.payload.state || 'LISTENING');
          } else if (ev.type === 'response.completed') {
            const genId = ev.payload.generation_id ?? 0;
            if (genId < activeGenerationRef.current) return;
            activeGenerationRef.current = genId;
            const reply = cleanAiText(ev.payload.reply || '');
            if (ev.payload.latency_ms) setLatencyMs(ev.payload.latency_ms);
            if (ev.payload.state) setServerState(ev.payload.state);
            setCaption(reply);
            setCaptionInterim(false);
            setMessages((prev) => [
              ...prev,
              {
                id: `ai-${Date.now()}`,
                turn_id: ev.payload.turn_id ?? prev.length,
                role: 'assistant',
                content: reply,
                latency_ms: ev.payload.latency_ms,
                created_at: new Date().toISOString(),
              },
            ]);

            if (!settingsRef.current.ttsMuted) {
              audioRef.current?.setAiSpeaking(true);
              sttRef.current?.setPausedForAi(true);
              ttsRef.current?.speak(reply, {
                useServerTts: serverKeysRef.current.openai,
                generationId: genId,
              });
            } else {
              wsRef.current?.send('ai.playback_ended', { generation_id: genId });
            }
          } else if (ev.type === 'error') {
            notify(ev.payload.message || 'Session error');
          }
        },
        (status) => setWsStatus(status)
      );
      wsRef.current = client;
      client.connect(record.id);
    },
    [notify]
  );

  const startVoice = useCallback(async () => {
    ttsRef.current?.prime();
    try {
      await audioRef.current?.start();
      audioRef.current?.setMuted(settingsRef.current.pttMode);
      sttRef.current?.setLanguage(settingsRef.current.lang);
      sttRef.current?.start();
      setVoiceActive(true);
      wsRef.current?.send('session.start');
    } catch (err: any) {
      notify(err.message || 'Microphone access failed');
    }
  }, [notify]);

  const requestOpeningQuestion = useCallback(() => {
    ttsRef.current?.prime();
    wsRef.current?.send('session.start');
  }, []);

  const stopVoice = useCallback(async () => {
    sttRef.current?.stop();
    ttsRef.current?.stop(false);
    audioRef.current?.setAiSpeaking(false);
    await audioRef.current?.stop();
    setVoiceActive(false);
    setIsHearingSpeech(false);
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isMuted;
    audioRef.current?.setMuted(next);
    setIsMuted(next);
  }, [isMuted]);

  const interruptAi = useCallback(() => {
    ttsRef.current?.stop(true);
    audioRef.current?.setAiSpeaking(false);
    sttRef.current?.setPausedForAi(false);
    wsRef.current?.send('audio.barge_in');
  }, []);

  const startPttHold = useCallback(() => {
    if (!voiceActiveRef.current) return;
    ttsRef.current?.stop(false);
    audioRef.current?.setAiSpeaking(false);
    audioRef.current?.setMuted(false);
    sttRef.current?.setPausedForAi(false);
    setIsHearingSpeech(true);
  }, []);

  const releasePttHold = useCallback(() => {
    if (!voiceActiveRef.current) return;
    audioRef.current?.setMuted(true);
    setIsHearingSpeech(false);
    window.setTimeout(() => {
      const flushed = sttRef.current?.flushTranscript();
      if (flushed) {
        audioRef.current?.clearCapturedAudio();
        submitUserTurn(flushed);
      } else {
        transcribeCapturedAudio();
      }
    }, 240);
  }, [submitUserTurn, transcribeCapturedAudio]);

  const startRecordingSession = useCallback(async () => {
    let micStream = audioRef.current?.stream || null;
    if (!micStream && navigator.mediaDevices?.getUserMedia) {
      try {
        tempRecStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStream = tempRecStreamRef.current;
      } catch {
        // Record video even if mic permission declined
      }
    }
    await mediaRef.current?.startRecording(micStream);
  }, []);

  const calibrate = useCallback(async () => {
    if (!voiceActiveRef.current) {
      notify('Start Voice first to calibrate room noise.');
      return;
    }
    notify('Calibrating ambient room noise...');
    const floor = await audioRef.current?.calibrateNoiseFloor(1200);
    if (floor !== null && floor !== undefined) notify(`Noise floor locked at ${Math.round(floor)} dB`);
  }, [notify]);

  const finishAndEvaluate = useCallback(async (): Promise<InterviewReport | null> => {
    if (!interview) return null;
    await stopVoice();
    mediaRef.current?.stopAll();
    const res = await apiClient.finishInterview(interview.id);
    setServerState('REPORT_GENERATED');
    return res.report;
  }, [interview, stopVoice]);

  return {
    interview,
    serverState,
    wsStatus,
    voiceActive,
    isMuted,
    isHearingSpeech,
    caption,
    captionInterim,
    messages,
    telemetry,
    latencyMs,
    toast,
    cameraActive,
    screenActive,
    cameraStream,
    screenStream,
    isRecording,
    recDuration,
    recordings,
    audioEngine: audioRef.current,
    ttsEngine: ttsRef.current,
    mediaEngine: mediaRef.current,
    attachInterview,
    startVoice,
    requestOpeningQuestion,
    stopVoice,
    toggleMute,
    interruptAi,
    startPttHold,
    releasePttHold,
    startRecordingSession,
    calibrate,
    submitUserTurn,
    finishAndEvaluate,
    setRecordings,
    notify,
  };
}
