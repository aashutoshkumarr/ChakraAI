import React from 'react';
import { Mic, Sparkles } from 'lucide-react';
import type { VoiceTelemetry } from '../types/interview';

interface Props {
  telemetry: VoiceTelemetry;
  sensitivity: number;
  onSelectSensitivity: (val: number) => void;
  onCalibrate: () => void;
}

const PRESETS = [
  { label: 'Ultra', val: 92 },
  { label: 'High', val: 78 },
  { label: 'Balanced', val: 55 },
  { label: 'Strict', val: 30 },
];

function pct(db: number): number {
  return Math.max(0, Math.min(100, ((db + 85) / 75) * 100));
}

export const SensitivityMeter: React.FC<Props> = ({
  telemetry,
  sensitivity,
  onSelectSensitivity,
  onCalibrate,
}) => {
  return (
    <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-3.5 shadow-2xs">
      {/* Top Row: Live Level + Segmented Sensitivity Control */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">
            <Mic className="h-3.5 w-3.5" />
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">Mic Signal</span>
            <strong className="font-mono text-sm font-bold text-[var(--secondary)]">
              {Math.round(telemetry.dbfs)} dB
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] p-0.5">
            {PRESETS.map((p) => {
              const active = Math.abs(sensitivity - p.val) <= 5;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onSelectSensitivity(p.val)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[var(--bg-card)] text-[var(--primary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onCalibrate}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--primary-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]"
          >
            <Sparkles className="h-3 w-3" />
            <span>Calibrate</span>
          </button>
        </div>
      </div>

      {/* Signal Meter */}
      <div className="relative h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] via-[var(--primary)] to-[var(--success)] transition-[width] duration-75"
          style={{ width: `${pct(telemetry.dbfs)}%` }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-[var(--secondary)]/60"
          style={{ left: `${pct(telemetry.noiseFloorDb)}%` }}
          title="Adaptive Noise Floor"
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.85)]"
          style={{ left: `${pct(telemetry.triggerDb)}%` }}
          title="Speech Trigger Threshold"
        />
      </div>

      {/* Evenly Spaced Telemetry Footer */}
      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-0.5 rounded-full bg-[var(--secondary)]/60" />
          Noise Floor <span className="font-mono text-[var(--secondary)]">{Math.round(telemetry.noiseFloorDb)} dB</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-0.5 rounded-full bg-rose-500" />
          Speech Trigger <span className="font-mono text-[var(--secondary)]">{Math.round(telemetry.triggerDb)} dB</span>
        </span>
      </div>
    </div>
  );
};
