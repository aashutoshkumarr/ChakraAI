import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CircleDot,
  Code2,
  Copy,
  Download,
  Film,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  NotebookPen,
  Send,
  Sparkles,
  Square,
  Trash2,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { ChakraLogo } from '../../components/ChakraLogo';
import { VoiceOrb } from '../../components/VoiceOrb';
import type { InterviewRecord, InterviewReport, VoiceSettings } from '../../types/interview';
import { useVoiceRoomStore } from '../../stores/useVoiceRoomStore';
import { cleanAiText } from '../../utils/textClean';

type RightTab = 'chat' | 'code' | 'notes' | 'recordings';

type CodeLang = 'Python' | 'TypeScript' | 'SQL' | 'Architecture';

const CODE_TEMPLATES: Record<CodeLang, string> = {
  Python: `def solve(items: list[int], target: int) -> tuple[int, int] | None:\n    seen: dict[int, int] = {}\n    for idx, val in enumerate(items):\n        comp = target - val\n        if comp in seen:\n            return (seen[comp], idx)\n        seen[val] = idx\n    return None\n`,
  TypeScript: `export async function fetchWithTimeout(url: string, ms = 2500): Promise<Response> {\n  const controller = new AbortController();\n  const timer = setTimeout(() => controller.abort(), ms);\n  try {\n    return await fetch(url, { signal: controller.signal });\n  } finally {\n    clearTimeout(timer);\n  }\n}\n`,
  SQL: `SELECT user_id, COUNT(*) AS tx_count, SUM(amount_cents) AS total_cents\nFROM ledger_entries\nWHERE created_at >= NOW() - INTERVAL '7 days'\nGROUP BY user_id\nORDER BY total_cents DESC\nLIMIT 50;\n`,
  Architecture: `Client -> Edge Rate Limiter -> API Gateway -> Worker Queue (Kafka)\n  - Read Path: Redis Cache-Aside (TTL + Jitter) -> Read Replica\n  - Write Path: PostgreSQL ACID + Transactional Outbox -> Consumers\n`,
};

const QUICK_CHAT_PROMPTS = [
  {
    label: 'Clarify constraints',
    text: 'Could you clarify the constraints, scale, and key edge cases you want me to optimize for?',
  },
  {
    label: 'Small hint',
    text: 'Could you give me a small hint on which direction you would like me to explore next?',
  },
  {
    label: 'Next question',
    text: 'I am ready to move on to the next question whenever you are.',
  },
];

const NOTE_SNIPPETS = [
  { label: '+ Approach', text: '\n## Approach & Trade-offs\n- ' },
  { label: '+ Complexity', text: '\n## Time & Space Complexity\n- Time: O()\n- Space: O()\n' },
  { label: '+ Edge Cases', text: '\n## Edge Cases\n- ' },
  { label: '+ Questions', text: '\n## Questions to Ask\n- ' },
];

const VISUAL_STATUS_BADGE: Record<
  'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking',
  { label: string; dotClass: string }
> = {
  idle: { label: 'Ready to Begin', dotClass: 'bg-slate-400' },
  listening: { label: 'Listening...', dotClass: 'bg-emerald-500 animate-pulse' },
  hearing: { label: 'Hearing Speech', dotClass: 'bg-[var(--primary)] animate-ping' },
  thinking: { label: 'Chakra is Thinking...', dotClass: 'bg-amber-500 animate-pulse' },
  speaking: { label: 'Chakra is Speaking', dotClass: 'bg-[var(--accent)] animate-pulse' },
};

function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface Props {
  activeInterview: InterviewRecord | null;
  settings: VoiceSettings;
  serverKeys: { gemini: boolean; openai: boolean };
  onUpdateSettings: (partial: Partial<VoiceSettings>) => void;
  onCreateQuickInterview: () => Promise<void>;
  onReportGenerated: (report: InterviewReport) => void;
}

export const VoiceRoomView: React.FC<Props> = ({
  activeInterview,
  settings,
  serverKeys,
  onUpdateSettings,
  onCreateQuickInterview,
  onReportGenerated,
}) => {
  const store = useVoiceRoomStore(settings, serverKeys);
  const [textInput, setTextInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [notes, setNotes] = useState('');
  const [notesSavedAt, setNotesSavedAt] = useState<string | null>(null);
  const [codeLang, setCodeLang] = useState<CodeLang>('Python');
  const [codeText, setCodeText] = useState<string>(CODE_TEMPLATES.Python);
  const [rightTab, setRightTab] = useState<RightTab>('chat');
  const [finishing, setFinishing] = useState(false);
  const [startingQuick, setStartingQuick] = useState(false);
  const [quickStartError, setQuickStartError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  const { attachInterview, startPttHold, releasePttHold, startRecordingSession } = store;

  useEffect(() => {
    if (activeInterview) {
      attachInterview(activeInterview);
      setElapsedSec(0);
    }
  }, [activeInterview?.id, attachInterview]);

  useEffect(() => {
    if (!activeInterview) return;
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [activeInterview?.id]);

  useEffect(() => {
    let held = false;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && settings.pttMode && store.voiceActive) {
        e.preventDefault();
        if (!held) {
          held = true;
          startPttHold();
        }
      } else if (e.key === 'Escape' && store.serverState === 'AI_SPEAKING') {
        store.interruptAi();
      } else if (e.key.toLowerCase() === 'm' && store.voiceActive) {
        store.toggleMute();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && settings.pttMode && held) {
        held = false;
        releasePttHold();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [settings.pttMode, store.voiceActive, store.serverState, startPttHold, releasePttHold, store]);

  useEffect(() => {
    if (camVideoRef.current) camVideoRef.current.srcObject = store.cameraStream;
  }, [store.cameraStream]);

  useEffect(() => {
    if (screenVideoRef.current) screenVideoRef.current.srcObject = store.screenStream;
  }, [store.screenStream]);

  useEffect(() => {
    if (store.recordings.length > 0) setRightTab('recordings');
  }, [store.recordings.length]);

  useEffect(() => {
    if (!activeInterview) {
      setNotes('');
      setNotesSavedAt(null);
      return;
    }
    try {
      const saved = localStorage.getItem(`chakra-notes-${activeInterview.id}`) ?? '';
      setNotes(saved);
      setNotesSavedAt(saved ? 'Saved' : null);
      const savedCode = localStorage.getItem(`chakra-code-${activeInterview.id}`);
      if (savedCode !== null) setCodeText(savedCode);
      else setCodeText(CODE_TEMPLATES[codeLang]);
    } catch {
      setNotes('');
    }
  }, [activeInterview?.id]);

  useEffect(() => {
    if (rightTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [store.messages.length, store.serverState, rightTab]);

  const notesWordCount = useMemo(() => {
    const trimmed = notes.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [notes]);

  const updateNotes = (value: string) => {
    setNotes(value);
    if (!activeInterview) return;
    try {
      localStorage.setItem(`chakra-notes-${activeInterview.id}`, value);
      setNotesSavedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const insertNoteSnippet = (snippet: string) => {
    const prefix = notes.length > 0 && !notes.endsWith('\n') ? '\n' : '';
    const next = `${notes}${prefix}${snippet.trimStart()}`;
    updateNotes(next);
    requestAnimationFrame(() => notesRef.current?.focus());
  };

  const visualState: 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking' =
    !store.voiceActive && store.serverState === 'READY'
      ? 'idle'
      : store.serverState === 'PROCESSING' || store.serverState === 'AI_RESPONDING'
        ? 'thinking'
        : store.serverState === 'AI_SPEAKING'
          ? 'speaking'
          : store.isHearingSpeech
            ? 'hearing'
            : store.voiceActive
              ? 'listening'
              : 'idle';

  const handleToggleCamera = async () => {
    if (store.cameraActive) {
      store.mediaEngine?.stopCamera();
    } else {
      try {
        await store.mediaEngine?.startCamera(settings.cameraDeviceId);
        store.notify('Camera enabled');
      } catch (err: any) {
        store.notify(err.message || 'Camera unavailable');
      }
    }
  };

  const handleToggleScreen = async () => {
    if (store.screenActive) {
      store.mediaEngine?.stopScreenShare();
    } else {
      try {
        await store.mediaEngine?.startScreenShare();
        store.notify('Screen sharing active');
      } catch {
        // User cancelled
      }
    }
  };

  const handleToggleRecord = async () => {
    if (store.isRecording) {
      store.mediaEngine?.stopRecording();
      return;
    }
    try {
      await startRecordingSession();
      store.notify('Interview recording started');
    } catch (err: any) {
      store.notify(err.message || 'Recording failed');
    }
  };

  const updateCode = (val: string) => {
    setCodeText(val);
    if (!activeInterview) return;
    try {
      localStorage.setItem(`chakra-code-${activeInterview.id}`, val);
    } catch {
      // Ignore quota errors
    }
  };

  const handleSubmitCodeForReview = () => {
    const clean = codeText.trim();
    if (!clean) return;
    store.submitUserTurn(`[Code Submission - ${codeLang}]\n${clean}`);
    setRightTab('chat');
    store.notify(`Sent ${codeLang} code for Chakra AI review`);
  };

  const handleFinish = async () => {
    setFinishing(true);
    try {
      const report = await store.finishAndEvaluate();
      if (report) onReportGenerated(report);
    } finally {
      setFinishing(false);
    }
  };

  const handleCopyTranscript = async () => {
    if (store.messages.length === 0) return;
    const text = store.messages
      .map((m) => `${m.role === 'user' ? 'Candidate' : 'Chakra AI'}: ${m.content}`)
      .join('\n\n');
    await navigator.clipboard.writeText(text);
    store.notify('Transcript copied to clipboard');
  };

  const handleExportTranscript = () => {
    if (store.messages.length === 0 || !activeInterview) return;
    const md = [
      `# ${activeInterview.title}`,
      `Mode: ${activeInterview.mode} | Round: ${activeInterview.interview_type}`,
      '',
      ...store.messages.map((m) => `### ${m.role === 'user' ? 'Candidate' : 'Chakra AI'}\n${m.content}`),
    ].join('\n\n');
    downloadMarkdown(`chakra-transcript-${activeInterview.id.slice(0, 8)}.md`, md);
  };

  const handleCopyNotes = async () => {
    if (!notes.trim()) return;
    await navigator.clipboard.writeText(notes);
    store.notify('Notes copied to clipboard');
  };

  const handleExportNotes = () => {
    if (!notes.trim() || !activeInterview) return;
    const md = [
      `# Interview Notes — ${activeInterview.title}`,
      `Mode: ${activeInterview.mode} | Round: ${activeInterview.interview_type}`,
      '',
      notes,
    ].join('\n');
    downloadMarkdown(`chakra-notes-${activeInterview.id.slice(0, 8)}.md`, md);
  };

  const sendMessageFromChat = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    store.submitUserTurn(trimmed);
    setChatInput('');
  };

  const handleQuickStart = async () => {
    setStartingQuick(true);
    setQuickStartError(null);
    try {
      await onCreateQuickInterview();
    } catch (err: any) {
      setQuickStartError(err?.message || 'Could not start mock interview. Please try again.');
    } finally {
      setStartingQuick(false);
    }
  };

  if (!activeInterview) {
    return (
      <div className="relative flex h-full flex-col items-center justify-center overflow-hidden p-8 text-center">
        <AmbientBackdrop variant="stage" />
        <div className="relative z-10 max-w-md space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-8 shadow-sm backdrop-blur-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)]">
            <ChakraLogo size={26} />
          </div>
          <h2 className="text-xl font-bold text-[var(--secondary)]">No Active Interview Session</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Start a quick mock interview right away or configure your role, Resume, and Job Description first.
          </p>
          {quickStartError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {quickStartError}
            </p>
          )}
          <button
            type="button"
            disabled={startingQuick}
            onClick={handleQuickStart}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            <Mic className="h-4 w-4" />
            {startingQuick ? 'Starting Voice Room...' : 'Quick Start Mock Interview'}
          </button>
        </div>
      </div>
    );
  }

  const statusBadge = VISUAL_STATUS_BADGE[visualState];
  const isAiThinking = store.serverState === 'PROCESSING' || store.serverState === 'AI_RESPONDING';

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[1fr_400px]">
      {/* Left: Voice & Video Stage */}
      <section className="relative flex min-w-0 flex-col items-center justify-between gap-3 overflow-y-auto bg-[var(--bg-main)] p-4 lg:p-6">
        <AmbientBackdrop variant="stage" />
        <div className="relative z-10 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 px-4 py-2.5 text-xs shadow-2xs backdrop-blur-xs">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                store.wsStatus === 'connected' ? 'bg-[var(--success)]' : 'bg-amber-400'
              }`}
            />
            <span className="font-semibold text-[var(--secondary)]">{activeInterview.title}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                activeInterview.mode === 'live'
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                  : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
              }`}
            >
              {activeInterview.mode === 'live' ? 'Live Assessment' : 'Mock Coaching'}
            </span>
            <span className="rounded-full border border-[var(--border-soft)] bg-[var(--primary-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--primary)]">
              {store.serverState}
            </span>
            {store.latencyMs !== null && (
              <span className="font-mono text-[var(--text-muted)]">{store.latencyMs} ms</span>
            )}
            <span className="rounded-full bg-[var(--bg-main)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:
              {String(elapsedSec % 60).padStart(2, '0')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {store.isRecording && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 font-mono font-bold text-rose-700 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                REC {store.recDuration}
              </span>
            )}
            <button
              type="button"
              onClick={handleFinish}
              disabled={finishing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--success)] px-3 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {finishing ? 'Evaluating...' : 'Finish & Report'}
            </button>
          </div>
        </div>

        {/* Visual Stage */}
        <div className="relative z-10 flex w-full max-w-4xl flex-wrap items-center justify-center gap-4">
          {store.screenActive && (
            <div className="relative aspect-video w-80 overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[#142B52] shadow-lg">
              <div className="absolute inset-x-2 top-2 z-10 flex items-center justify-between">
                <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                  SCREEN SHARED
                </span>
                <button
                  type="button"
                  onClick={handleToggleScreen}
                  className="rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] text-white"
                >
                  Stop
                </button>
              </div>
              <video ref={screenVideoRef} autoPlay muted playsInline className="h-full w-full object-contain" />
            </div>
          )}

          <div className="flex flex-col items-center gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-semibold text-[var(--secondary)] shadow-2xs">
              <span className={`h-2 w-2 rounded-full ${statusBadge.dotClass}`} />
              <span>{statusBadge.label}</span>
            </div>

            <VoiceOrb
              visualState={visualState}
              micLevel={store.telemetry.normalizedLevel}
              getSpectrum={() => store.audioEngine?.getVisualizerSpectrum() || null}
              getAiEnergy={(t) => store.ttsEngine?.getSpeakingEnergy(t) || 0}
              compact={store.cameraActive || store.screenActive}
              canvasRefOut={(el) => store.mediaEngine?.setOrbCanvas(el)}
            />
          </div>

          {store.cameraActive && (
            <div className="relative aspect-video w-56 overflow-hidden rounded-2xl border-2 border-[var(--success)] bg-[#142B52] shadow-lg">
              <div className="absolute inset-x-2 top-2 z-10 flex items-center justify-between">
                <span className="rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  CAM LIVE
                </span>
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className="rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] text-white"
                >
                  ✕
                </button>
              </div>
              <video
                ref={camVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full -scale-x-100 object-cover"
              />
            </div>
          )}
        </div>

        <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 px-4 py-3 text-center text-sm shadow-2xs backdrop-blur-xs">
          <p className={store.captionInterim ? 'font-medium text-[var(--primary)]' : 'text-[var(--secondary)]'}>
            {store.caption}
          </p>
        </div>

        {/* Controls Dock */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={!store.voiceActive}
            onClick={store.toggleMute}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-2.5 text-xs font-semibold text-[var(--secondary)] shadow-2xs disabled:opacity-40"
          >
            {store.isMuted ? <MicOff className="h-4 w-4 text-amber-500" /> : <Mic className="h-4 w-4" />}
            {store.isMuted ? 'Unmute' : 'Mute'}
          </button>

          <button
            type="button"
            onClick={store.voiceActive ? store.stopVoice : store.startVoice}
            className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold text-white shadow-md ${
              store.voiceActive
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-[var(--primary)] hover:bg-[var(--primary-hover)]'
            }`}
          >
            <Mic className="h-4 w-4" />
            {store.voiceActive ? 'End Voice' : 'Start Voice'}
          </button>

          {store.serverState === 'AI_SPEAKING' && (
            <button
              type="button"
              onClick={store.interruptAi}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-300"
            >
              <Square className="h-3.5 w-3.5" /> Interrupt
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateSettings({ ttsMuted: !settings.ttsMuted })}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2.5 text-xs font-semibold shadow-2xs ${
              settings.ttsMuted
                ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)]'
            }`}
            title={settings.ttsMuted ? 'Unmute Chakra AI Voice' : 'Mute Chakra AI Voice'}
          >
            {settings.ttsMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{settings.ttsMuted ? 'AI Muted' : 'AI Audio'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ pttMode: !settings.pttMode })}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-2xs ${
              settings.pttMode
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)]'
            }`}
            title="Switch between Hands-Free VAD and Push-to-Talk (Space)"
          >
            {settings.pttMode ? 'Push-to-Talk' : 'Hands-Free'}
          </button>

          <button
            type="button"
            onClick={handleToggleCamera}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-2xs ${
              store.cameraActive
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)]'
            }`}
          >
            {store.cameraActive ? <VideoOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            {store.cameraActive ? 'Cam On' : 'Camera'}
          </button>

          <button
            type="button"
            onClick={handleToggleScreen}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-2xs ${
              store.screenActive
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)]'
            }`}
          >
            <MonitorUp className="h-4 w-4" />
            {store.screenActive ? 'Sharing' : 'Screen'}
          </button>

          <button
            type="button"
            onClick={handleToggleRecord}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-2xs ${
              store.isRecording
                ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)]'
            }`}
          >
            <CircleDot className="h-4 w-4" />
            {store.isRecording ? 'Stop Rec' : 'Record'}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!textInput.trim()) return;
            store.submitUserTurn(textInput);
            setTextInput('');
          }}
          className="relative z-10 flex w-full max-w-2xl items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)]/95 px-4 py-1.5 shadow-2xs backdrop-blur-xs"
        >
          <input
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Or type your answer / code reasoning here..."
            className="flex-1 bg-transparent text-sm text-[var(--secondary)] outline-none"
          />
          <button
            type="submit"
            className="rounded-full bg-[var(--primary)] p-2 text-white hover:bg-[var(--primary-hover)]"
            title="Send Answer"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        <div className="relative z-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)]">
          <span>
            Shortcuts: <kbd className="rounded border border-[var(--border-soft)] px-1 font-mono">M</kbd> Mute
          </span>
          <span>
            <kbd className="rounded border border-[var(--border-soft)] px-1 font-mono">Esc</kbd> Interrupt AI
          </span>
          {settings.pttMode && (
            <span>
              <kbd className="rounded border border-[var(--border-soft)] px-1 font-mono">Space</kbd> Hold to Talk
            </span>
          )}
          {(activeInterview.candidate_profile?.matching_skills?.length || 0) > 0 && (
            <span className="text-[var(--primary)]">
              Focus: {activeInterview.candidate_profile.matching_skills.slice(0, 3).join(', ')}
            </span>
          )}
        </div>
      </section>

      {/* Right: Interview Chat, Notes & Recordings Sidebar (Pure White #FFFFFF) */}
      <aside className="flex min-h-0 flex-col border-l border-[var(--border-soft)] bg-[var(--bg-card)]">
        <div className="grid grid-cols-4 gap-1 border-b border-[var(--border-soft)] bg-[var(--bg-main)] p-2">
          <button
            type="button"
            onClick={() => setRightTab('chat')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              rightTab === 'chat'
                ? 'bg-[var(--bg-card)] text-[var(--secondary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>Chat ({store.messages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('code')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              rightTab === 'code'
                ? 'bg-[var(--bg-card)] text-[var(--secondary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>Code</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('notes')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              rightTab === 'notes'
                ? 'bg-[var(--bg-card)] text-[var(--secondary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
            }`}
          >
            <NotebookPen className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>Notes</span>
            {notes.trim().length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />}
          </button>
          <button
            type="button"
            onClick={() => setRightTab('recordings')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              rightTab === 'recordings'
                ? 'bg-[var(--bg-card)] text-[var(--secondary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
            }`}
          >
            <Film className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>Clips ({store.recordings.length})</span>
          </button>
        </div>

        {rightTab === 'chat' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] px-3.5 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--secondary)]">
                <ChakraLogo size={16} />
                <span>Live Interview Chat</span>
              </div>
              {store.messages.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyTranscript}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTranscript}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                  >
                    <Download className="h-3 w-3" /> .md
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              {store.messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-main)]/70 px-4 py-10 text-center">
                  <ChakraLogo size={28} className="mb-2.5" />
                  <p className="text-xs font-semibold text-[var(--secondary)]">Interview Conversation Ready</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Click <strong>Start Voice</strong> for live mic conversation, or ask Chakra for your opening question right now.
                  </p>
                  <button
                    type="button"
                    onClick={store.requestOpeningQuestion}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--primary-hover)]"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Ask Opening Question
                  </button>
                </div>
              ) : (
                store.messages.map((m) => {
                  const isUser = m.role === 'user';
                  return (
                    <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-medium text-[var(--text-muted)]">
                        {!isUser && <ChakraLogo size={13} />}
                        <span className="font-semibold text-[var(--secondary)]">
                          {isUser ? 'You (Candidate)' : 'Chakra AI'}
                        </span>
                        {m.latency_ms ? <span className="font-mono">· {m.latency_ms} ms</span> : null}
                      </div>
                      <div
                        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                          isUser
                            ? 'rounded-tr-sm border border-[#C7DAFF] bg-[#EEF4FF] text-[#142B52] dark:border-[var(--primary)]/40 dark:bg-[var(--primary-soft)] dark:text-[var(--secondary)]'
                            : 'rounded-tl-sm border border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--text-main)]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.role === 'assistant' ? cleanAiText(m.content) : m.content}</p>
                      </div>
                    </div>
                  );
                })
              )}

              {isAiThinking && (
                <div className="flex flex-col items-start">
                  <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-medium text-[var(--text-muted)]">
                    <ChakraLogo size={13} />
                    <span className="font-semibold text-[var(--secondary)]">Chakra AI</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                    <Sparkles className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                    <span>Thinking...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick chat actions + dedicated message input */}
            <div className="border-t border-[var(--border-soft)] bg-[var(--bg-main)]/70 p-3">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_CHAT_PROMPTS.filter(
                  (chip) => !(activeInterview.mode === 'live' && chip.label === 'Small hint')
                ).map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => sendMessageFromChat(chip.text)}
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessageFromChat(chatInput);
                }}
                className="flex items-end gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-1.5 shadow-2xs focus-within:border-[var(--primary)]"
              >
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessageFromChat(chatInput);
                    }
                  }}
                  placeholder="Message Chakra during the interview... (Enter to send)"
                  className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-1 text-xs text-[var(--secondary)] outline-none placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-40"
                  title="Send chat message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}

        {rightTab === 'code' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] px-3.5 py-2">
              <div className="flex items-center gap-1">
                {(['Python', 'TypeScript', 'SQL', 'Architecture'] as CodeLang[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setCodeLang(lang);
                      if (!codeText.trim() || Object.values(CODE_TEMPLATES).includes(codeText)) {
                        updateCode(CODE_TEMPLATES[lang]);
                      }
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      codeLang === lang
                        ? 'bg-[var(--primary)] text-white'
                        : 'bg-[var(--bg-main)] text-[var(--secondary)] hover:border-[var(--primary)]'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => updateCode(CODE_TEMPLATES[codeLang])}
                className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--secondary)]"
              >
                Template
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-3.5">
              <textarea
                value={codeText}
                onChange={(e) => updateCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const next = `${codeText.slice(0, start)}  ${codeText.slice(end)}`;
                    updateCode(next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 2;
                    });
                  }
                }}
                spellCheck={false}
                placeholder={`Write your ${codeLang} code, SQL query, or architecture diagram here...`}
                className="min-h-0 flex-1 resize-none rounded-xl border border-slate-800 bg-[#0D1324] p-3 font-mono text-xs leading-relaxed text-slate-100 outline-none focus:border-[var(--primary)]"
              />
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {codeText.split('\n').length} lines · Auto-saved
                </span>
                <button
                  type="button"
                  disabled={!codeText.trim()}
                  onClick={handleSubmitCodeForReview}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[var(--primary-hover)] disabled:opacity-45"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Review Code with Chakra</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {rightTab === 'notes' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] px-3.5 py-2">
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--secondary)]">{notesWordCount} words</span>
                {notesSavedAt && (
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--primary)]">
                    Saved {notesSavedAt}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyNotes}
                  disabled={!notes.trim()}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
                <button
                  type="button"
                  onClick={handleExportNotes}
                  disabled={!notes.trim()}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  <Download className="h-3 w-3" /> .md
                </button>
                <button
                  type="button"
                  onClick={() => updateNotes('')}
                  disabled={!notes.trim()}
                  className="inline-flex items-center rounded-md border border-[var(--border-soft)] bg-[var(--bg-main)] p-1 text-[var(--text-muted)] hover:border-rose-300 hover:text-rose-600 disabled:opacity-40"
                  title="Clear notes"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-main)]/60 px-3.5 py-2">
              {NOTE_SNIPPETS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => insertNoteSnippet(s.text)}
                  className="rounded-md border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-3.5">
              <textarea
                ref={notesRef}
                value={notes}
                onChange={(e) => updateNotes(e.target.value)}
                placeholder="Take structured interview notes here...&#10;&#10;• Key requirements & assumptions&#10;• Architecture / algorithm outline&#10;• Time & space complexity&#10;• Edge cases & follow-ups"
                className="min-h-0 flex-1 resize-none rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-xs leading-relaxed text-[var(--secondary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--primary)]"
              />
              <p className="mt-2 text-[10px] text-[var(--text-muted)]">
                Notes auto-save locally per interview session and can be exported to Markdown anytime.
              </p>
            </div>
          </div>
        )}

        {rightTab === 'recordings' && (
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {store.recordings.length === 0 ? (
              <p className="py-12 text-center text-xs text-[var(--text-muted)]">
                Click <strong>Record</strong> to capture camera, screen share, and audio.
              </p>
            ) : (
              store.recordings.map((clip) => (
                <div
                  key={clip.id}
                  className="space-y-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3"
                >
                  <video src={clip.url} controls className="w-full rounded-lg bg-black" />
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>
                      {clip.hadScreen && clip.hadCamera
                        ? 'Screen + Cam'
                        : clip.hadScreen
                          ? 'Screen'
                          : clip.hadCamera
                            ? 'Camera'
                            : 'Voice Orb'}{' '}
                      · {clip.durationText}
                    </span>
                    <span>{(clip.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                  <a
                    href={clip.url}
                    download={clip.filename}
                    className="inline-block rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    Download Video
                  </a>
                </div>
              ))
            )}
          </div>
        )}
      </aside>

      {store.toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[var(--border-soft)] bg-[var(--secondary)] px-4 py-2 text-xs text-white shadow-xl dark:text-slate-900">
          {store.toast}
        </div>
      )}
    </div>
  );
};
