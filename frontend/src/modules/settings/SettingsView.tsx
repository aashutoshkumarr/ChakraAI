import React, { useEffect, useState } from 'react';
import { Bot, Mic, Palette, Sliders, Volume2 } from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import type { VoiceSettings } from '../../types/interview';

type PaletteName = 'arctic' | 'teal' | 'violet' | 'corporate';

interface Props {
  settings: VoiceSettings;
  onUpdate: (partial: Partial<VoiceSettings>) => void;
  palette?: PaletteName;
  onChangePalette?: (p: PaletteName) => void;
}

function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-4 py-3 text-left transition hover:border-[var(--accent)]"
    >
      <div>
        <div className="text-sm font-medium text-[var(--secondary)]">{label}</div>
        <div className="text-xs text-[var(--text-muted)]">{hint}</div>
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[var(--primary)]' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

const SENSITIVITY_PRESETS = [
  { label: 'Ultra (92%)', val: 92 },
  { label: 'High (78%)', val: 78 },
  { label: 'Balanced (55%)', val: 55 },
  { label: 'Strict (30%)', val: 30 },
];

export const SettingsView: React.FC<Props> = ({
  settings,
  onUpdate,
  palette = 'arctic',
  onChangePalette,
}) => {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.().then((devs) => {
      setMics(devs.filter((d) => d.kind === 'audioinput'));
      setCams(devs.filter((d) => d.kind === 'videoinput'));
    });
    const loadVoices = () => setVoices(window.speechSynthesis?.getVoices?.() || []);
    loadVoices();
    if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-hidden">
      <AmbientBackdrop />
      <div className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--secondary)]">
          Audio &amp; AI Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Customize your microphone sensitivity, camera device, voice output, and AI model connection.
        </p>
      </div>

      {onChangePalette && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-6 py-4 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <Palette className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <div className="text-sm font-semibold text-[var(--secondary)]">Workspace Color Palette</div>
              <div className="text-xs text-[var(--text-muted)]">Switch theme accent colors across pages</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['arctic', 'Arctic Blue'],
                ['teal', 'Teal & White'],
                ['violet', 'Soft Violet'],
                ['corporate', 'Corporate Blue'],
              ] as [PaletteName, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangePalette(key)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  palette === key
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--text-main)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Section 1: Devices & Sensitivity */}
      <section className="space-y-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-soft)] pb-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
            <Mic className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--secondary)]">
              Microphone, Camera &amp; Sensitivity
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Tune how quickly Chakra detects your voice and ignores room noise.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-[var(--secondary)]">Microphone Input</span>
            <select
              value={settings.deviceId}
              onChange={(e) => onUpdate({ deviceId: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="default">Default System Microphone</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label || `Mic ${m.deviceId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-[var(--secondary)]">Camera Input</span>
            <select
              value={settings.cameraDeviceId}
              onChange={(e) => onUpdate({ cameraDeviceId: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="default">Default System Camera</option>
              {cams.map((c) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label || `Camera ${c.deviceId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
              <Sliders className="h-3.5 w-3.5 text-[var(--primary)]" /> Sensitivity Presets
            </span>
            <span className="text-[var(--text-muted)]">Current: {settings.sensitivity}%</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SENSITIVITY_PRESETS.map((p) => (
              <button
                key={p.val}
                type="button"
                onClick={() => onUpdate({ sensitivity: p.val })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  Math.abs(settings.sensitivity - p.val) <= 5
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--text-main)] hover:border-[var(--accent)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between font-medium text-[var(--secondary)]">
              <span>VAD Sensitivity</span>
              <span className="font-mono text-[var(--primary)]">{settings.sensitivity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.sensitivity}
              onChange={(e) => onUpdate({ sensitivity: Number(e.target.value) })}
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between font-medium text-[var(--secondary)]">
              <span>Mic Preamp Gain</span>
              <span className="font-mono text-[var(--primary)]">{settings.micGain.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.1}
              value={settings.micGain}
              onChange={(e) => onUpdate({ micGain: Number(e.target.value) })}
              className="w-full accent-[var(--primary)]"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between font-medium text-[var(--secondary)]">
              <span>Silence Hangover</span>
              <span className="font-mono text-[var(--primary)]">{settings.silenceTimeoutMs} ms</span>
            </div>
            <input
              type="range"
              min={400}
              max={2000}
              step={50}
              value={settings.silenceTimeoutMs}
              onChange={(e) => onUpdate({ silenceTimeoutMs: Number(e.target.value) })}
              className="w-full accent-[var(--primary)]"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleSwitch
            checked={settings.bargeInEnabled}
            onChange={(v) => onUpdate({ bargeInEnabled: v })}
            label="Instant Barge-In"
            hint="Interrupt AI naturally whenever you start speaking"
          />
          <ToggleSwitch
            checked={settings.voiceBandpass}
            onChange={(v) => onUpdate({ voiceBandpass: v })}
            label="Voice Frequency Filter"
            hint="Isolate 240–3600 Hz speech band from room hum"
          />
          <ToggleSwitch
            checked={settings.ttsMuted}
            onChange={(v) => onUpdate({ ttsMuted: v })}
            label="Captions-Only Mode"
            hint="Mute spoken AI voice and read replies in captions"
          />
          <ToggleSwitch
            checked={settings.pttMode}
            onChange={(v) => onUpdate({ pttMode: v })}
            label="Push-to-Talk Mode"
            hint="Hold Spacebar while speaking instead of hands-free"
          />
        </div>
      </section>

      {/* Section 2: AI Brain & Voice */}
      <section className="space-y-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-soft)] pb-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--secondary)]">
              AI Model &amp; Voice Output
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Choose the interviewer model, speech voice, and speaking pace.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-[var(--secondary)]">LLM Provider</span>
            <select
              value={settings.provider}
              onChange={(e) => onUpdate({ provider: e.target.value as VoiceSettings['provider'] })}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="auto">Auto (Server Key → Built-in Fallback)</option>
              <option value="built-in">Built-in Chakra Engine</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI / Compatible</option>
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
              <Volume2 className="h-3.5 w-3.5 text-[var(--primary)]" /> AI Voice (TTS)
            </span>
            <select
              value={settings.voiceURI}
              onChange={(e) => onUpdate({ voiceURI: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="">Auto-select natural voice</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-[var(--secondary)]">
              Client API Key <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </span>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => onUpdate({ apiKey: e.target.value })}
              placeholder="Paste Gemini or OpenAI key..."
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            />
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-[var(--secondary)]">
              Model Override <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </span>
            <input
              value={settings.model}
              onChange={(e) => onUpdate({ model: e.target.value })}
              placeholder="e.g. gemini-2.5-flash or gpt-4o-mini"
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            />
          </label>
        </div>
      </section>
      </div>
    </div>
  );
};
