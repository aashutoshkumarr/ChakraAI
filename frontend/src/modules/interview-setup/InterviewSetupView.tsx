import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  Bot,
  Briefcase,
  Calendar,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  FileText,
  Layers,
  Mic,
  MicOff,
  Network,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { ChakraLogo } from '../../components/ChakraLogo';
import {
  BASE_CRITERIA_LIBRARY,
  CRITERIA_PRESETS,
  EvaluationCriteriaBuilder,
} from '../../components/EvaluationCriteriaBuilder';
import { addScheduledAlarm, formatLeadLabel } from '../../services/alarmService';
import type {
  EvaluationCriterion,
  InterviewMode,
  InterviewRecord,
  InterviewType,
  JobDescriptionRecord,
  ResumeRecord,
} from '../../types/interview';
import { apiClient } from '../../services/apiClient';

interface Props {
  resumes: ResumeRecord[];
  jds: JobDescriptionRecord[];
  onCreated: (iv: InterviewRecord) => void;
}

type BlueprintCategory =
  | 'All'
  | 'Engineering'
  | 'AI & Data'
  | 'Design & Product'
  | 'Leadership & Behavioral'
  | 'Quality & Security';

const ROLE_BLUEPRINTS: Array<{
  role: string;
  company: string;
  category: Exclude<BlueprintCategory, 'All'>;
  type: InterviewType;
  difficulty: string;
  experience: string;
  tagline: string;
  presetId: string;
}> = [
  {
    role: 'AI Engineer',
    company: 'Chakra Labs',
    category: 'AI & Data',
    type: 'technical',
    difficulty: 'hard',
    experience: 'mid',
    tagline: 'RAG, LoRA, evals & latency',
    presetId: 'ai_engineer',
  },
  {
    role: 'Data Scientist',
    company: 'Chakra AI',
    category: 'AI & Data',
    type: 'technical',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'ML modeling, drift & SQL',
    presetId: 'ai_engineer',
  },
  {
    role: 'Business & Data Analyst',
    company: 'Chakra Analytics',
    category: 'AI & Data',
    type: 'technical',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Funnels, SQL, KPIs & cohorts',
    presetId: 'balanced',
  },
  {
    role: 'Full Stack Engineer',
    company: 'Chakra Tech',
    category: 'Engineering',
    type: 'mixed',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'UI, APIs & databases',
    presetId: 'balanced',
  },
  {
    role: 'Frontend Architect',
    company: 'Chakra Web',
    category: 'Engineering',
    type: 'technical',
    difficulty: 'medium',
    experience: 'senior',
    tagline: 'React, Web Vitals & a11y',
    presetId: 'balanced',
  },
  {
    role: 'DevOps SRE Lead',
    company: 'Chakra Cloud',
    category: 'Engineering',
    type: 'system_design',
    difficulty: 'hard',
    experience: 'senior',
    tagline: 'K8s, SLOs & rollbacks',
    presetId: 'system_sre',
  },
  {
    role: 'Forward Deployed Engineer',
    company: 'Enterprise AI',
    category: 'Engineering',
    type: 'system_design',
    difficulty: 'medium',
    experience: 'senior',
    tagline: 'Customer integrations & APIs',
    presetId: 'system_sre',
  },
  {
    role: 'Mobile Engineer',
    company: 'Chakra Apps',
    category: 'Engineering',
    type: 'technical',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Offline sync, UI & state',
    presetId: 'balanced',
  },
  {
    role: 'UI / UX Designer',
    company: 'Chakra Studio',
    category: 'Design & Product',
    type: 'mixed',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Flows, design systems & UX',
    presetId: 'balanced',
  },
  {
    role: 'AI Product Manager',
    company: 'Chakra Labs',
    category: 'Design & Product',
    type: 'behavioral',
    difficulty: 'medium',
    experience: 'senior',
    tagline: 'Metrics, ROI & HITL UX',
    presetId: 'behavioral',
  },
  {
    role: 'Engineering Manager',
    company: 'Chakra Core',
    category: 'Leadership & Behavioral',
    type: 'behavioral',
    difficulty: 'hard',
    experience: 'senior',
    tagline: 'People, delivery & strategy',
    presetId: 'behavioral',
  },
  {
    role: 'Behavioral & STAR Coach',
    company: 'Chakra Tech',
    category: 'Leadership & Behavioral',
    type: 'behavioral',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Conflict, ownership & impact',
    presetId: 'behavioral',
  },
  {
    role: 'Security Engineer',
    company: 'Chakra Shield',
    category: 'Quality & Security',
    type: 'technical',
    difficulty: 'hard',
    experience: 'senior',
    tagline: 'AppSec, auth & threat models',
    presetId: 'system_sre',
  },
  {
    role: 'QA / SDET Lead',
    company: 'Chakra Quality',
    category: 'Quality & Security',
    type: 'technical',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Automation, load & CI gates',
    presetId: 'balanced',
  },
  {
    role: 'Customer Experience Engineer',
    company: 'Chakra Cloud',
    category: 'Quality & Security',
    type: 'technical',
    difficulty: 'medium',
    experience: 'mid',
    tagline: 'Debugging, escalations & RCA',
    presetId: 'balanced',
  },
];

const BLUEPRINT_CATEGORIES: BlueprintCategory[] = [
  'All',
  'Engineering',
  'AI & Data',
  'Design & Product',
  'Leadership & Behavioral',
  'Quality & Security',
];

const ROUND_OPTIONS: Array<{
  id: InterviewType;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'technical',
    label: 'Technical & Coding',
    desc: 'Algorithms, APIs & live debugging',
    icon: <Code2 className="h-4 w-4" />,
  },
  {
    id: 'system_design',
    label: 'System Design',
    desc: 'Scale, caching & architecture',
    icon: <Network className="h-4 w-4" />,
  },
  {
    id: 'behavioral',
    label: 'STAR Behavioral',
    desc: 'Leadership, conflict & ownership',
    icon: <Users className="h-4 w-4" />,
  },
  {
    id: 'mixed',
    label: 'Mixed Full Loop',
    desc: 'Projects + architecture + behavioral',
    icon: <Layers className="h-4 w-4" />,
  },
];

export const InterviewSetupView: React.FC<Props> = ({ resumes, jds, onCreated }) => {
  const [mode, setMode] = useState<InterviewMode>('mock');
  const [interviewType, setInterviewType] = useState<InterviewType>('technical');
  const [role, setRole] = useState('Full Stack Engineer');
  const [company, setCompany] = useState('Chakra Tech');
  const [difficulty, setDifficulty] = useState('medium');
  const [experience, setExperience] = useState('mid');
  const [resumeId, setResumeId] = useState<string>(resumes[0]?.id || '');
  const [jdId, setJdId] = useState<string>(jds[0]?.id || '');
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);

  // Official Chakra AI Customizable Evaluation Criteria
  const [blueprintCategory, setBlueprintCategory] = useState<BlueprintCategory>('All');
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>(() =>
    BASE_CRITERIA_LIBRARY.map((c) => ({ ...c }))
  );

  // Optional Schedule & Alarm Lead Timer
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAtInput, setScheduledAtInput] = useState<string>(() => {
    const d = new Date(Date.now() + 15 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [alarmLeadSec, setAlarmLeadSec] = useState<number>(300);
  const [customLeadMins, setCustomLeadMins] = useState<number>(5);
  const [scheduledConfirm, setScheduledConfirm] = useState<{
    iv: InterviewRecord;
    whenLabel: string;
    leadSec: number;
  } | null>(null);

  // Live Mic Readiness Check
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const micCleanupRef = useRef<(() => void) | null>(null);

  const didInitResumeRef = useRef(resumes.length > 0);
  const didInitJdRef = useRef(jds.length > 0);

  useEffect(() => {
    if (!didInitResumeRef.current && resumes.length > 0) {
      didInitResumeRef.current = true;
      setResumeId(resumes[0].id);
    }
  }, [resumes]);

  useEffect(() => {
    if (!didInitJdRef.current && jds.length > 0) {
      didInitJdRef.current = true;
      setJdId(jds[0].id);
    }
  }, [jds]);

  useEffect(() => {
    return () => micCleanupRef.current?.();
  }, []);

  const selectedResume = useMemo(
    () => resumes.find((r) => r.id === resumeId) || null,
    [resumes, resumeId]
  );
  const selectedJd = useMemo(() => jds.find((j) => j.id === jdId) || null, [jds, jdId]);

  const skillPreview = useMemo(() => {
    const rSkills = selectedResume?.extracted_data.skills || [];
    const jSkills = selectedJd?.extracted_data.required_skills || [];
    const rSet = new Set(rSkills.map((s) => s.toLowerCase()));
    const matching = jSkills.filter((s) => rSet.has(s.toLowerCase()));
    const gaps = jSkills.filter((s) => !rSet.has(s.toLowerCase()));
    return {
      rSkills,
      matching,
      gaps,
      projectsCount: selectedResume?.extracted_data.projects?.length || 0,
      certsCount: selectedResume?.extracted_data.certifications?.length || 0,
      qualsCount: selectedResume?.extracted_data.qualifications?.length || 0,
    };
  }, [selectedResume, selectedJd]);

  const toggleMicCheck = async () => {
    if (micTesting) {
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      setMicTesting(false);
      setMicLevel(0);
      return;
    }
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        setMicLevel(Math.min(100, Math.round((sum / (data.length * 105)) * 100)));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      micCleanupRef.current = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      };
      setMicTesting(true);
    } catch (err: any) {
      setMicError(err?.message || 'Microphone permission denied');
    }
  };

  const applyBlueprint = (bp: (typeof ROLE_BLUEPRINTS)[number]) => {
    setRole(bp.role);
    setCompany(bp.company);
    setInterviewType(bp.type);
    setDifficulty(bp.difficulty);
    setExperience(bp.experience);
    const preset = CRITERIA_PRESETS.find((p) => p.id === bp.presetId);
    if (preset) {
      setCriteria((prev) =>
        prev.map((c) =>
          c.id in preset.enableIds
            ? { ...c, enabled: true, weight: preset.enableIds[c.id] }
            : { ...c, enabled: false }
        )
      );
    }
  };

  const visibleBlueprints = useMemo(
    () =>
      blueprintCategory === 'All'
        ? ROLE_BLUEPRINTS
        : ROLE_BLUEPRINTS.filter((bp) => bp.category === blueprintCategory),
    [blueprintCategory]
  );

  const setDelayPreset = (secondsFromNow: number) => {
    const d = new Date(Date.now() + secondsFromNow * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    setScheduledAtInput(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    micCleanupRef.current?.();
    setBusy(true);
    setScheduledConfirm(null);
    try {
      const iv = await apiClient.createInterview({
        mode,
        interview_type: interviewType,
        role,
        company,
        difficulty,
        experience_level: experience,
        resume_id: resumeId || null,
        jd_id: jdId || null,
        recording_consent: consent,
        evaluation_criteria: criteria,
      });

      if (scheduleEnabled) {
        const parsedMs = new Date(scheduledAtInput).getTime();
        const startMs = Number.isFinite(parsedMs) && parsedMs > Date.now() ? parsedMs : Date.now() + 60 * 1000;
        const effectiveLeadSec = alarmLeadSec === -1 ? Math.max(10, customLeadMins * 60) : alarmLeadSec;
        addScheduledAlarm({
          kind: 'interview',
          title: `${role || 'AI Interview'} — ${company || 'Chakra'}`,
          subtitle: `${ROUND_OPTIONS.find((r) => r.id === interviewType)?.label || interviewType}`,
          scheduledAt: startMs,
          alarmLeadSec: effectiveLeadSec,
          soundEnabled: true,
          interviewId: iv.id,
        });
        setScheduledConfirm({
          iv,
          whenLabel: new Date(startMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          leadSec: effectiveLeadSec,
        });
        return;
      }

      onCreated(iv);
    } finally {
      setBusy(false);
    }
  };

  const estimatedMinutes = difficulty === 'hard' ? '25–35 min' : difficulty === 'easy' ? '12–18 min' : '18–25 min';

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-x-clip">
      <AmbientBackdrop />
      <div className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {/* Header + 1-Click Role Blueprints */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)]/90 px-3 py-1 text-[11px] font-semibold text-[var(--primary)] shadow-2xs">
              <Sparkles className="h-3 w-3" />
              <span>Chakra AI Interview Studio</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--secondary)] sm:text-3xl">
              Design Your Custom AI Interview
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Pick a role blueprint or tailor round depth, Resume/JD focus, and voice coaching mode.
            </p>
          </div>
        </div>

        {/* Category Filter Tabs + Quick Role Preset Strip */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {BLUEPRINT_CATEGORIES.map((cat) => {
              const count =
                cat === 'All'
                  ? ROLE_BLUEPRINTS.length
                  : ROLE_BLUEPRINTS.filter((b) => b.category === cat).length;
              const isSelected = blueprintCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setBlueprintCategory(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-white shadow-2xs'
                      : 'border-[var(--border-soft)] bg-[var(--bg-card)]/90 text-[var(--secondary)] hover:border-[var(--primary)]'
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-main)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {visibleBlueprints.map((bp) => {
              const active = role === bp.role && interviewType === bp.type;
              return (
                <button
                  key={bp.role}
                  type="button"
                  onClick={() => applyBlueprint(bp)}
                  className={`group rounded-2xl border p-3.5 text-left transition backdrop-blur-xs ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--bg-card)] ring-2 ring-[var(--primary-soft)] shadow-xs'
                      : 'border-[var(--border-soft)] bg-[var(--bg-card)]/90 hover:-translate-y-0.5 hover:border-[var(--accent)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[var(--secondary)]">{bp.role}</span>
                    {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />}
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">{bp.tagline}</p>
                  <span className="mt-1.5 inline-block rounded-md bg-[var(--bg-main)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {bp.category}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.2fr_0.95fr] lg:items-start">
          {/* Left Column: Configuration Studio */}
          <div className="space-y-6 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-sm backdrop-blur-xs">
            {/* Coaching vs Live Mode */}
            <div>
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                1. Interview Mode
              </span>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['mock', 'live'] as InterviewMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      mode === m
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[var(--secondary)]">
                        {m === 'mock' ? 'Mock Coaching Mode' : 'Live Assessment Mode'}
                      </span>
                      {m === 'mock' ? (
                        <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                      ) : (
                        <Target className="h-4 w-4 text-[var(--primary)]" />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {m === 'mock'
                        ? 'Encouraging hints, guided nudges, and practice feedback.'
                        : 'Objective structured probing without mid-interview hints.'}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Role & Company */}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
                  <Briefcase className="h-3.5 w-3.5 text-[var(--primary)]" /> Target Role
                </span>
                <input
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                />
              </label>
              <label className="space-y-1.5 text-sm">
                <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
                  <Compass className="h-3.5 w-3.5 text-[var(--primary)]" /> Company
                </span>
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                />
              </label>
            </div>

            {/* Visual Round Cards */}
            <div>
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                2. Select Interview Round
              </span>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {ROUND_OPTIONS.map((opt) => {
                  const active = interviewType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInterviewType(opt.id)}
                      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                          : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          active
                            ? 'bg-[var(--primary)] text-white'
                            : 'bg-[var(--bg-card)] text-[var(--primary)]'
                        }`}
                      >
                        {opt.icon}
                      </span>
                      <div>
                        <div className="text-xs font-bold text-[var(--secondary)]">{opt.label}</div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty & Experience Segmented Pills */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[var(--secondary)]">
                  Difficulty
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-1">
                  {(['easy', 'medium', 'hard'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
                        difficulty === lvl
                          ? 'bg-[var(--bg-card)] text-[var(--primary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[var(--secondary)]">
                  Experience Level
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-1">
                  {(
                    [
                      ['junior', 'Junior'],
                      ['mid', 'Mid-Level'],
                      ['senior', 'Senior'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setExperience(val)}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        experience === val
                          ? 'bg-[var(--bg-card)] text-[var(--primary)] shadow-2xs ring-1 ring-[var(--border-soft)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Resume & JD Selectors */}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
                  <FileText className="h-3.5 w-3.5 text-[var(--primary)]" /> Attach Resume
                </span>
                <select
                  value={resumeId}
                  onChange={(e) => setResumeId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                >
                  <option value="">None (General questions)</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.filename}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="flex items-center gap-1.5 font-medium text-[var(--secondary)]">
                  <Cpu className="h-3.5 w-3.5 text-[var(--primary)]" /> Attach Job Description
                </span>
                <select
                  value={jdId}
                  onChange={(e) => setJdId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                >
                  <option value="">None</option>
                  {jds.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} ({j.company || 'Company'})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Official Chakra AI Customizable Evaluation Criteria */}
            <EvaluationCriteriaBuilder criteria={criteria} onChange={setCriteria} compact />
          </div>

          {/* Right Column: Live Session Blueprint + Mic Check + Launch */}
          <div className="flex flex-col gap-5 lg:sticky lg:top-20">
            {/* Dark Chakra Preview Card */}
            <div className="overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-b from-[#0E162B] to-[#080D1A] p-6 text-white shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ChakraLogo size={20} />
                  <span className="text-xs font-semibold tracking-wide text-sky-300">
                    LIVE INTERVIEW BLUEPRINT
                  </span>
                </div>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-slate-200">
                  {estimatedMinutes}
                </span>
              </div>

              <h2 className="mt-4 text-xl font-bold text-white">
                {role || 'Software Engineer'}
              </h2>
              <p className="text-xs text-slate-300">
                {company || 'Chakra Tech'} ·{' '}
                {ROUND_OPTIONS.find((r) => r.id === interviewType)?.label} ·{' '}
                <span className="capitalize">{difficulty}</span> ({experience})
              </p>

              {/* Animated Mini Waveform Accent */}
              <div className="my-4 flex h-8 items-center gap-1 rounded-xl bg-white/5 px-3">
                {[30, 55, 42, 78, 92, 60, 84, 48, 70, 38, 65, 90, 52, 74, 40, 62, 44, 30].map(
                  (h, i) => (
                    <span
                      key={i}
                      className="wave-bar flex-1 rounded-full bg-gradient-to-t from-blue-500 to-sky-300 opacity-85"
                      style={{ height: `${h}%`, animationDelay: `${i * 0.08}s` }}
                    />
                  )
                )}
              </div>

              {/* AI Focus Plan Preview */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <Bot className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>
                    {mode === 'mock'
                      ? 'Adaptive coaching with hints + real-time follow-ups'
                      : 'Strict rubric evaluation without mid-session hints'}
                  </span>
                </div>

                {selectedResume && (
                  <div className="rounded-xl bg-white/5 p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      Resume Signals Attached ({selectedResume.filename})
                    </div>
                    <p className="mt-1 text-[11px] text-slate-200">
                      {skillPreview.projectsCount} projects · {skillPreview.qualsCount} qualifications ·{' '}
                      {skillPreview.certsCount} certifications
                    </p>
                    {skillPreview.matching.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {skillPreview.matching.slice(0, 5).map((sk) => (
                          <span
                            key={sk}
                            className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300"
                          >
                            ✓ {sk}
                          </span>
                        ))}
                      </div>
                    )}
                    {skillPreview.gaps.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {skillPreview.gaps.slice(0, 4).map((sk) => (
                          <span
                            key={sk}
                            className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
                          >
                            Probe: {sk}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Mic Check + Consent + Launch */}
            <div className="space-y-4 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-5 shadow-sm backdrop-blur-xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--secondary)]">Pre-Flight Mic Check</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Verify your voice input before entering the room
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleMicCheck}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    micTesting
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--secondary)] hover:border-[var(--primary)]'
                  }`}
                >
                  {micTesting ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-[var(--primary)]" />}
                  <span>{micTesting ? 'Stop Test' : 'Test Mic'}</span>
                </button>
              </div>

              <div className="space-y-1">
                <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-main)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--success)] transition-all duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
                {micError && <p className="text-[11px] text-rose-600">{micError}</p>}
              </div>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2.5 text-xs text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--success)]" />
                <span>I consent to voice transcription, optional camera/screen recording, and rubric evaluation.</span>
              </label>

              {/* Schedule Interview & Alarm Lead Timer */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-[var(--secondary)]">
                  <span className="flex items-center gap-1.5">
                    <AlarmClock className="h-4 w-4 text-[var(--primary)]" /> Schedule Interview &amp; Set Alarm
                  </span>
                  <input
                    type="checkbox"
                    checked={scheduleEnabled}
                    onChange={(e) => setScheduleEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                </label>
                {scheduleEnabled && (
                  <div className="space-y-2 pt-1 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {[
                        ['+30s (Test)', 30],
                        ['+1 min', 60],
                        ['+5 min', 300],
                        ['+15 min', 900],
                      ].map(([lbl, sec]) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => setDelayPreset(Number(sec))}
                          className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="space-y-1">
                        <span className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <Calendar className="h-3 w-3" /> Start Time
                        </span>
                        <input
                          type="datetime-local"
                          step="1"
                          value={scheduledAtInput}
                          onChange={(e) => setScheduledAtInput(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] text-[var(--secondary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <AlarmClock className="h-3 w-3" /> Ring Alarm Before
                        </span>
                        <select
                          value={alarmLeadSec}
                          onChange={(e) => setAlarmLeadSec(Number(e.target.value))}
                          className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] text-[var(--secondary)]"
                        >
                          <option value={10}>10 sec before</option>
                          <option value={20}>20 sec before</option>
                          <option value={60}>1 min before</option>
                          <option value={300}>5 min before</option>
                          <option value={600}>10 min before</option>
                          <option value={900}>15 min before</option>
                          <option value={1800}>30 min before</option>
                          <option value={-1}>Custom minutes...</option>
                        </select>
                      </label>
                    </div>
                    {alarmLeadSec === -1 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">Custom minutes before start:</span>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={customLeadMins}
                          onChange={(e) => setCustomLeadMins(Math.max(1, Number(e.target.value) || 1))}
                          className="w-16 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {scheduledConfirm && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <span>
                    Scheduled for <strong>{scheduledConfirm.whenLabel}</strong> · Alarm{' '}
                    <strong>{formatLeadLabel(scheduledConfirm.leadSec)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onCreated(scheduledConfirm.iv)}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    Enter Room Now
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] py-3.5 text-sm font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {scheduleEnabled ? <AlarmClock className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {busy
                  ? 'Preparing Interview...'
                  : scheduleEnabled
                    ? 'Schedule Interview & Set Alarm'
                    : 'Launch Voice Interview Room'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
