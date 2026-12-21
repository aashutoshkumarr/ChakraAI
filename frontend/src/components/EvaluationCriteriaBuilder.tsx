import React, { useMemo, useState } from 'react';
import { Plus, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import type { EvaluationCriterion } from '../types/interview';

export const BASE_CRITERIA_LIBRARY: EvaluationCriterion[] = [
  {
    id: 'technical_accuracy',
    label: 'Technical Accuracy',
    weight: 28,
    enabled: true,
    description: 'Correctness of concepts, algorithms, data structures & APIs.',
  },
  {
    id: 'problem_solving',
    label: 'Problem Solving & Trade-offs',
    weight: 24,
    enabled: true,
    description: 'Edge-case reasoning, bottlenecks & rejected alternatives.',
  },
  {
    id: 'communication',
    label: 'Communication & Structure',
    weight: 20,
    enabled: true,
    description: 'Structured step-by-step clarity.',
  },
  {
    id: 'answer_relevance',
    label: 'Answer Relevance & Focus',
    weight: 14,
    enabled: true,
    description: 'Direct alignment with the question & JD skills.',
  },
  {
    id: 'completeness',
    label: 'Depth, Metrics & Completeness',
    weight: 14,
    enabled: true,
    description: 'Real examples, quantified scale/latency numbers & reliability.',
  },
  {
    id: 'architecture_scalability',
    label: 'System Design & Scalability',
    weight: 20,
    enabled: false,
    description: 'Sharding, caching, queues, failover & peak-load scaling.',
  },
  {
    id: 'security_reliability',
    label: 'Security & Reliability',
    weight: 20,
    enabled: false,
    description: 'Auth/RBAC, injection defense, retries, timeouts & idempotency.',
  },
  {
    id: 'ai_fluency',
    label: 'AI Fluency & Evals',
    weight: 20,
    enabled: false,
    description: 'RAG grounding, token/latency optimization, guardrails & evals.',
  },
  {
    id: 'ownership_impact',
    label: 'Ownership & Impact',
    weight: 20,
    enabled: false,
    description: 'End-to-end accountability, stakeholder alignment & measurable KPIs.',
  },
];

export const CRITERIA_PRESETS: Array<{
  id: string;
  label: string;
  enableIds: Record<string, number>;
}> = [
  {
    id: 'balanced',
    label: 'Official Balanced',
    enableIds: {
      technical_accuracy: 28,
      problem_solving: 24,
      communication: 20,
      answer_relevance: 14,
      completeness: 14,
    },
  },
  {
    id: 'ai_engineer',
    label: 'AI / LLM Rubric',
    enableIds: {
      technical_accuracy: 22,
      ai_fluency: 28,
      problem_solving: 20,
      communication: 15,
      completeness: 15,
    },
  },
  {
    id: 'system_sre',
    label: 'Architecture & SRE',
    enableIds: {
      architecture_scalability: 30,
      security_reliability: 24,
      technical_accuracy: 20,
      problem_solving: 16,
      communication: 10,
    },
  },
  {
    id: 'behavioral',
    label: 'Ownership & Behavioral',
    enableIds: {
      ownership_impact: 32,
      communication: 28,
      problem_solving: 20,
      answer_relevance: 20,
    },
  },
];

interface Props {
  criteria: EvaluationCriterion[];
  onChange: (next: EvaluationCriterion[]) => void;
  compact?: boolean;
}

export const EvaluationCriteriaBuilder: React.FC<Props> = ({ criteria, onChange, compact = false }) => {
  const [customLabel, setCustomLabel] = useState('');
  const [customKeywords, setCustomKeywords] = useState('');
  const [customWeight, setCustomWeight] = useState(20);

  const activeWeightSum = useMemo(
    () => criteria.filter((c) => c.enabled).reduce((acc, c) => acc + Math.max(1, c.weight), 0),
    [criteria]
  );

  const applyPreset = (presetMap: Record<string, number>) => {
    const updated = criteria.map((c) => {
      if (c.id in presetMap) {
        return { ...c, enabled: true, weight: presetMap[c.id] };
      }
      return { ...c, enabled: false };
    });
    onChange(updated);
  };

  const toggleCriterion = (id: string) => {
    const enabledCount = criteria.filter((c) => c.enabled).length;
    onChange(
      criteria.map((c) => {
        if (c.id !== id) return c;
        if (c.enabled && enabledCount <= 1) return c;
        return { ...c, enabled: !c.enabled, weight: c.weight > 0 ? c.weight : 15 };
      })
    );
  };

  const updateWeight = (id: string, weight: number) => {
    onChange(criteria.map((c) => (c.id === id ? { ...c, weight: Math.max(5, Math.min(60, weight)) } : c)));
  };

  const handleAddCustom = () => {
    const label = customLabel.trim();
    if (!label) return;
    const cid =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || `custom_${Date.now()}`;
    if (criteria.some((c) => c.id === cid)) return;
    const kws = customKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    onChange([
      ...criteria,
      {
        id: cid,
        label,
        weight: customWeight,
        enabled: true,
        description: kws.length ? `Evaluates mentions of: ${kws.join(', ')}` : 'Custom evaluation rubric dimension.',
        keywords: kws,
        is_custom: true,
      },
    ]);
    setCustomLabel('');
    setCustomKeywords('');
  };

  const removeCustom = (id: string) => {
    onChange(criteria.filter((c) => c.id !== id));
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span className="text-xs font-bold text-[var(--secondary)]">
            Evaluation Criteria &amp; Rubric Weights
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
          <Sparkles className="h-2.5 w-2.5" /> {criteria.filter((c) => c.enabled).length} Active
        </span>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-1.5">
        {CRITERIA_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.enableIds)}
            className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Checkboxes + Weight Sliders */}
      <div className={`grid gap-2 ${compact ? 'sm:grid-cols-2' : ''}`}>
        {criteria.map((c) => {
          const normPct =
            c.enabled && activeWeightSum > 0 ? Math.round((c.weight / activeWeightSum) * 100) : 0;
          return (
            <div
              key={c.id}
              className={`rounded-xl border px-3 py-2 text-xs transition ${
                c.enabled
                  ? 'border-[var(--primary)]/50 bg-[var(--bg-card)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-card)]/60 opacity-75'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="flex min-w-0 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={() => toggleCriterion(c.id)}
                    className="h-3.5 w-3.5 accent-[var(--primary)]"
                  />
                  <span className="truncate font-semibold text-[var(--secondary)]">{c.label}</span>
                </label>
                <div className="flex shrink-0 items-center gap-1.5">
                  {c.enabled && (
                    <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--primary)]">
                      {normPct}%
                    </span>
                  )}
                  {c.is_custom && (
                    <button
                      type="button"
                      onClick={() => removeCustom(c.id)}
                      title="Remove custom criterion"
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              {c.enabled && (
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="range"
                    min={5}
                    max={50}
                    step={1}
                    value={c.weight}
                    onChange={(e) => updateWeight(c.id, Number(e.target.value))}
                    className="h-1 flex-1 accent-[var(--primary)]"
                  />
                  <span className="w-8 text-right font-mono text-[10px] text-[var(--text-muted)]">
                    w:{c.weight}
                  </span>
                </div>
              )}
              {!compact && c.description && (
                <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{c.description}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Custom Criterion */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-2.5">
        <input
          value={customLabel}
          onChange={(e) => setCustomLabel(e.target.value)}
          placeholder="Custom criterion (e.g. SQL Optimization)"
          className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
        />
        <input
          value={customKeywords}
          onChange={(e) => setCustomKeywords(e.target.value)}
          placeholder="Keywords (comma separated: index, explain, join)"
          className="min-w-[180px] flex-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
        />
        <input
          type="number"
          min={5}
          max={50}
          value={customWeight}
          onChange={(e) => setCustomWeight(Number(e.target.value) || 20)}
          title="Weight"
          className="w-14 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1.5 text-xs text-[var(--secondary)]"
        />
        <button
          type="button"
          onClick={handleAddCustom}
          disabled={!customLabel.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-45"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>
    </div>
  );
};
