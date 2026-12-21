import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  MessageSquareQuote,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import {
  BASE_CRITERIA_LIBRARY,
  EvaluationCriteriaBuilder,
} from '../../components/EvaluationCriteriaBuilder';
import { apiClient } from '../../services/apiClient';
import type { EvaluationCriterion, InterviewReport } from '../../types/interview';

interface Props {
  reports: InterviewReport[];
  selectedReport: InterviewReport | null;
  onSelectReport: (r: InterviewReport) => void;
  onReportUpdated?: (r: InterviewReport) => void;
}

interface RadarAxis {
  label: string;
  shortLabel: string;
  score: number;
}

function getHiringSignal(score: number): {
  label: string;
  badgeClass: string;
  ringColor: string;
} {
  if (score >= 85) {
    return {
      label: 'Strong Hire Signal',
      badgeClass:
        'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
      ringColor: '#16A34A',
    };
  }
  if (score >= 72) {
    return {
      label: 'Hire Signal',
      badgeClass:
        'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
      ringColor: '#245BDB',
    };
  }
  if (score >= 58) {
    return {
      label: 'Lean Hire · Developing',
      badgeClass:
        'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
      ringColor: '#D97706',
    };
  }
  return {
    label: 'Needs Practice',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
    ringColor: '#E11D48',
  };
}

const CompetencyRadar: React.FC<{ axes: RadarAxis[] }> = ({ axes }) => {
  const size = 290;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 92;
  const count = axes.length;

  const pointAt = (idx: number, pct: number) => {
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, pct)) / 100) * maxR;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      angle,
    };
  };

  const rings = [25, 50, 75, 100];
  const dataPoints = axes.map((a, idx) => pointAt(idx, a.score));
  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-64 w-64 select-none overflow-visible sm:h-72 sm:w-72"
      aria-label="5-Axis Competency Radar"
    >
      {/* Concentric pentagon grid rings */}
      {rings.map((pct) => {
        const pts = axes
          .map((_, idx) => {
            const p = pointAt(idx, pct);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={pct}
            points={pts}
            fill="none"
            stroke="var(--border-soft)"
            strokeWidth={pct === 100 ? '1.35' : '1'}
            strokeDasharray={pct === 100 ? undefined : '3 3'}
          />
        );
      })}

      {/* Radial axis spokes */}
      {axes.map((_, idx) => {
        const edge = pointAt(idx, 100);
        return (
          <line
            key={idx}
            x1={cx}
            y1={cy}
            x2={edge.x}
            y2={edge.y}
            stroke="var(--border-soft)"
            strokeWidth="1"
          />
        );
      })}

      {/* Filled radar polygon */}
      <polygon
        points={polygonPoints}
        fill="var(--primary)"
        fillOpacity="0.18"
        stroke="var(--primary)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Vertex dots */}
      {dataPoints.map((p, idx) => (
        <circle
          key={idx}
          cx={p.x}
          cy={p.y}
          r="4.2"
          fill="var(--bg-card)"
          stroke="var(--primary)"
          strokeWidth="2.4"
        />
      ))}

      {/* Axis labels */}
      {axes.map((a, idx) => {
        const labelPos = pointAt(idx, 126);
        const anchor =
          Math.abs(labelPos.x - cx) < 12 ? 'middle' : labelPos.x > cx ? 'start' : 'end';
        return (
          <g key={a.label}>
            <text
              x={labelPos.x}
              y={labelPos.y - 4}
              textAnchor={anchor}
              className="fill-[var(--secondary)] text-[10.5px] font-semibold"
            >
              {a.shortLabel}
            </text>
            <text
              x={labelPos.x}
              y={labelPos.y + 9}
              textAnchor={anchor}
              className="fill-[var(--primary)] font-mono text-[10px] font-bold"
            >
              {a.score}%
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const ReportAnalyticsView: React.FC<Props> = ({
  reports,
  selectedReport,
  onSelectReport,
  onReportUpdated,
}) => {
  const [copied, setCopied] = useState(false);
  const [showRubricEditor, setShowRubricEditor] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcError, setRecalcError] = useState<string | null>(null);
  const report = selectedReport || reports[0] || null;

  const [editableCriteria, setEditableCriteria] = useState<EvaluationCriterion[]>(() =>
    BASE_CRITERIA_LIBRARY.map((c) => ({ ...c }))
  );

  useEffect(() => {
    const savedAll = report?.criteria_breakdown?.all_criteria;
    if (savedAll && savedAll.length > 0) {
      setEditableCriteria(savedAll.map((c) => ({ ...c })));
    } else {
      setEditableCriteria(BASE_CRITERIA_LIBRARY.map((c) => ({ ...c })));
    }
    setRecalcError(null);
  }, [report?.interview_id, report?.criteria_breakdown?.all_criteria]);

  const activeCriteriaList = useMemo(() => {
    const items = report?.criteria_breakdown?.criteria;
    if (items && items.length > 0) return items;
    if (!report) return [];
    return [
      { id: 'technical_accuracy', label: 'Technical Accuracy', weight: 28, normalized_pct: 28, enabled: true, score: report.technical_accuracy, weighted_contribution: Math.round(report.technical_accuracy * 0.28) },
      { id: 'problem_solving', label: 'Problem Solving & Trade-offs', weight: 24, normalized_pct: 24, enabled: true, score: report.problem_solving, weighted_contribution: Math.round(report.problem_solving * 0.24) },
      { id: 'communication', label: 'Communication', weight: 20, normalized_pct: 20, enabled: true, score: report.communication, weighted_contribution: Math.round(report.communication * 0.2) },
      { id: 'answer_relevance', label: 'Answer Relevance', weight: 14, normalized_pct: 14, enabled: true, score: report.answer_relevance, weighted_contribution: Math.round(report.answer_relevance * 0.14) },
      { id: 'completeness', label: 'Completeness & Depth', weight: 14, normalized_pct: 14, enabled: true, score: report.completeness, weighted_contribution: Math.round(report.completeness * 0.14) },
    ];
  }, [report]);

  const turnEvidence = useMemo(
    () => report?.criteria_breakdown?.turn_evidence || [],
    [report?.criteria_breakdown?.turn_evidence]
  );

  const metrics: RadarAxis[] = useMemo(() => {
    if (!report) return [];
    if (activeCriteriaList.length >= 3) {
      return activeCriteriaList.slice(0, 6).map((c) => ({
        label: c.label,
        shortLabel: c.label.split(' ')[0],
        score: c.score,
      }));
    }
    return [
      { label: 'Technical Accuracy', shortLabel: 'Technical', score: report.technical_accuracy },
      { label: 'Communication', shortLabel: 'Clarity', score: report.communication },
      { label: 'Problem Solving', shortLabel: 'Problem Solving', score: report.problem_solving },
      { label: 'Answer Relevance', shortLabel: 'Relevance', score: report.answer_relevance },
      { label: 'Completeness', shortLabel: 'Completeness', score: report.completeness },
    ];
  }, [report, activeCriteriaList]);

  const handleRecalculate = async () => {
    if (!report?.interview_id) return;
    setRecalcBusy(true);
    setRecalcError(null);
    try {
      const res = await apiClient.recalculateReport(report.interview_id, editableCriteria);
      onReportUpdated?.(res.report);
      setShowRubricEditor(false);
    } catch (err: any) {
      setRecalcError(err?.message || 'Failed to recalculate evaluation report');
    } finally {
      setRecalcBusy(false);
    }
  };

  if (!report) {
    return (
      <div className="relative flex min-h-[calc(100dvh-64px)] items-center justify-center overflow-hidden p-8 text-center">
        <AmbientBackdrop variant="analytics" />
        <div className="relative z-10 w-full max-w-3xl rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-10 shadow-xs backdrop-blur-xs">
          <Award className="mx-auto h-10 w-10 text-[var(--primary)]" />
          <h2 className="mt-3 text-lg font-bold text-[var(--secondary)]">No Evaluation Reports Yet</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Finish a voice interview and click <strong>Finish &amp; Report</strong> to generate your detailed 5-axis rubric scorecard.
          </p>
        </div>
      </div>
    );
  }

  const signal = getHiringSignal(report.overall_score);

  const buildReportMarkdown = () =>
    [
      `# Chakra AI — Interview Evaluation Report`,
      `**Title:** ${report.title || 'Interview Session'} | **Role:** ${report.role || 'Candidate'}`,
      `**Overall Score:** ${report.overall_score}/100 (${signal.label})`,
      '',
      `## Summary`,
      report.summary,
      '',
      `## Rubric Breakdown`,
      ...metrics.map((m) => `- **${m.label}:** ${m.score}%`),
      '',
      `## Key Strengths`,
      ...report.strengths.map((s) => `- ${s}`),
      '',
      `## Recommended Improvements`,
      ...report.improvements.map((s) => `- ${s}`),
    ].join('\n');

  const handleCopyReport = async () => {
    await navigator.clipboard.writeText(buildReportMarkdown());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleExportReport = () => {
    const blob = new Blob([buildReportMarkdown()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chakra-report-${(report.interview_id || 'latest').slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-hidden">
      <AmbientBackdrop variant="analytics" />
      <div className="relative z-10 mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--secondary)]">
                Interview Evaluation Report
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${signal.badgeClass}`}
              >
                <Sparkles className="h-3 w-3" /> {signal.label}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {report.title ? `${report.title} · ` : ''}
              {report.confidence_notes}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {reports.length > 1 && (
              <select
                value={report.interview_id || ''}
                onChange={(e) => {
                  const found = reports.find((r) => r.interview_id === e.target.value);
                  if (found) onSelectReport(found);
                }}
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--secondary)]"
              >
                {reports.map((r, i) => (
                  <option key={r.interview_id || i} value={r.interview_id || ''}>
                    {r.title || `Report ${i + 1}`} ({r.overall_score}/100)
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setShowRubricEditor((s) => !s)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                showRubricEditor
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--secondary)] hover:border-[var(--primary)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Edit Rubric Criteria</span>
            </button>
            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--secondary)] hover:border-[var(--primary)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--secondary)] hover:border-[var(--primary)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .md</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {/* Score + Radar + Rubric Bars */}
        <div className="grid gap-6 lg:grid-cols-[240px_1fr_1fr]">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-soft)] bg-[var(--primary-soft)]/90 p-6 text-center backdrop-blur-xs">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              Overall Score
            </span>
            <div className="mt-2 text-5xl font-extrabold text-[var(--secondary)]">
              {report.overall_score}
              <span className="text-xl text-[var(--text-muted)]">/100</span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${report.overall_score}%`, backgroundColor: signal.ringColor }}
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--text-main)]">{report.summary}</p>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-4 shadow-xs backdrop-blur-xs">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              5-Axis Competency Radar
            </div>
            <CompetencyRadar axes={metrics} />
          </div>

          <div className="flex flex-col justify-center space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-xs backdrop-blur-xs">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <span>Evaluated Rubric Criteria</span>
              <span>Weight · Score</span>
            </div>
            {activeCriteriaList.map((c) => (
              <div key={c.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[var(--secondary)]">
                    {c.label}{' '}
                    <span className="text-[10px] text-[var(--text-muted)]">({c.normalized_pct}%)</span>
                  </span>
                  <span className="shrink-0 font-mono font-bold text-[var(--primary)]">{c.score}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--primary)] transition-all"
                    style={{ width: `${c.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Official Chakra AI Rubric Customizer */}
        {showRubricEditor && (
          <div className="space-y-3 rounded-2xl border border-[var(--primary)]/40 bg-[var(--bg-card)]/95 p-5 shadow-sm backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--secondary)]">
                  Customize Evaluation Criteria &amp; Recalculate Score
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Adjust active dimensions, change weights, or add custom criteria — Chakra recalculates directly from the candidate&apos;s recorded answers.
                </p>
              </div>
              <button
                type="button"
                disabled={recalcBusy || !report.interview_id}
                onClick={handleRecalculate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${recalcBusy ? 'animate-spin' : ''}`} />
                <span>{recalcBusy ? 'Recalculating...' : 'Apply & Recalculate'}</span>
              </button>
            </div>
            {recalcError && <p className="text-xs text-rose-600">{recalcError}</p>}
            <EvaluationCriteriaBuilder
              criteria={editableCriteria}
              onChange={setEditableCriteria}
              compact
            />
          </div>
        )}

        {/* Question-by-Question Interview Review */}
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-xs backdrop-blur-xs">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-[var(--secondary)]">
                <MessageSquareQuote className="h-4 w-4 text-[var(--primary)]" />
                Question-by-Question Review
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Each question asked during your session along with your response and interviewer feedback.
              </p>
            </div>
            <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-1 text-[11px] font-semibold text-[var(--secondary)]">
              {turnEvidence.length} Question{turnEvidence.length === 1 ? '' : 's'} Reviewed
            </span>
          </div>

          {turnEvidence.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-main)] p-4 text-xs text-[var(--text-muted)]">
              No responses have been recorded for this session yet. Answer a few interview questions before finishing to review your Q&amp;A feedback here.
            </p>
          ) : (
            <div className="space-y-4">
              {turnEvidence.map((ev) => {
                const humanLabel =
                  ev.verdict === 'Strong Evidence'
                    ? 'Strong Answer'
                    : ev.verdict === 'Solid Response'
                      ? 'Good Answer'
                      : ev.verdict === 'Risky Assumption Flagged'
                        ? 'Review Needed'
                        : 'Needs Detail';
                const verdictColor =
                  ev.verdict === 'Strong Evidence'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : ev.verdict === 'Risky Assumption Flagged' || ev.verdict === 'Insufficient Response'
                      ? 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300'
                      : 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300';
                const cleanNote = ev.note
                  .replace(/Demonstrated concepts:\s*/i, 'Covered ')
                  .replace(/Grounded with metrics:\s*/i, 'Cited metrics: ')
                  .replace(/Opportunity to expand on /i, 'Next step: expand on ')
                  .replace(/\(1 words\)/i, '(1 word)');

                return (
                  <div
                    key={ev.turn_id}
                    className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-main)]/75 p-4 text-xs transition hover:border-[var(--accent)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-bold text-[var(--secondary)]">
                          Q{ev.turn_id} · {ev.topic}
                        </span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${verdictColor}`}>
                          {humanLabel}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {ev.word_count} {ev.word_count === 1 ? 'word' : 'words'}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-[var(--primary)]">
                        {ev.turn_score}
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">/100</span>
                      </span>
                    </div>

                    <div className="mt-3 space-y-2.5">
                      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                        <span className="font-semibold text-[var(--secondary)]">Question: </span>
                        {ev.question}
                      </p>

                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--secondary)]">
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Your Answer
                        </span>
                        {ev.candidate_answer}
                      </div>

                      {(ev.matched_concepts.length > 0 || ev.metrics_cited.length > 0 || ev.misconception) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ev.matched_concepts.map((c) => (
                            <span
                              key={c}
                              className="rounded-md bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                            >
                              {c}
                            </span>
                          ))}
                          {ev.metrics_cited.map((m) => (
                            <span
                              key={m}
                              className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:text-sky-300"
                            >
                              {m}
                            </span>
                          ))}
                          {ev.misconception && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                              <AlertTriangle className="h-3 w-3" /> Technical assumption flagged
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-[11px] leading-relaxed text-[var(--text-main)]">
                        <span className="font-semibold text-[var(--secondary)]">Feedback: </span>
                        {cleanNote}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Strengths & Improvements */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-xs backdrop-blur-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4" /> Key Strengths
            </h3>
            <ul className="space-y-2 text-sm text-[var(--text-main)]">
              {report.strengths.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-xs backdrop-blur-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-600 dark:text-amber-400">
              <TrendingUp className="h-4 w-4" /> Recommended Improvements
            </h3>
            <ul className="space-y-2 text-sm text-[var(--text-main)]">
              {report.improvements.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Multi-Session Score Progression Strip */}
        {reports.length > 1 && (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-5 shadow-xs backdrop-blur-xs">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Interview Session History ({reports.length})
              </span>
              <span className="text-[var(--text-muted)]">Click any session to inspect its scorecard</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
              {reports.slice(0, 8).map((r, idx) => {
                const active = r.interview_id === report.interview_id;
                return (
                  <button
                    key={r.interview_id || idx}
                    type="button"
                    onClick={() => onSelectReport(r)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-semibold text-[var(--secondary)]">
                        {r.title || `Session ${idx + 1}`}
                      </p>
                      <p className="truncate text-[10px] text-[var(--text-muted)]">
                        {r.role || 'Mock Interview'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-[var(--primary)]">
                      {r.overall_score}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
