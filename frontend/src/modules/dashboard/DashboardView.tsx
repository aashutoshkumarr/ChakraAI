import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  LogIn,
  Mic,
  Minus,
  Monitor,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
  User,
  Video,
} from 'lucide-react';
import { ChakraLogo } from '../../components/ChakraLogo';
import type { AuthUser } from '../../services/apiClient';
import type { InterviewRecord, InterviewReport, InterviewType } from '../../types/interview';

interface Props {
  interviews: InterviewRecord[];
  reports: InterviewReport[];
  currentUser?: AuthUser | null;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
  onStartNew: () => void;
  onQuickStartRole: (role: string, interviewType: InterviewType) => Promise<void>;
  onGoDocuments: () => void;
  onOpenInterview: (iv: InterviewRecord) => void;
  onViewReport: (r: InterviewReport) => void;
}

const PILLARS = [
  {
    title: 'Mirror your hiring process to real work',
    description:
      'Spin up realistic multi-file engineering, system design, and debugging tasks personalized directly from your Resume and Job Description.',
    badge: 'Resume + JD Context',
  },
  {
    title: 'Candidates love Chakra',
    description:
      'High-sensitivity AudioWorklet VAD and instant barge-in let candidates speak naturally, interrupt mid-sentence, and share their screen & camera seamlessly.',
    badge: 'Natural Voice UX',
  },
  {
    title: 'Flag suspicious behavior',
    description:
      'Live camera verification, screen-share monitoring, and 720p30 composite recording keep assessments transparent and reviewable with consent.',
    badge: 'Integrity Signals',
  },
  {
    title: 'Build your next-gen team',
    description:
      'Evaluate problem solving, architectural trade-offs, and AI fluency with adaptive follow-up questions that probe deeper on every answer.',
    badge: '8 AI Engines',
  },
  {
    title: 'Rigor and fairness',
    description:
      'Chakra is evaluated against structured rubrics so scores match human experts and never penalize speech speed, accent, or microphone pitch.',
    badge: '6-Axis Rubric',
  },
];

const ROLE_CARDS: Array<{
  title: string;
  subtitle: string;
  tag: string;
  role: string;
  type: InterviewType;
}> = [
  {
    title: 'AI Engineer',
    subtitle: 'Build an AI feature in a real codebase',
    tag: 'Technical',
    role: 'AI Engineer',
    type: 'technical',
  },
  {
    title: 'Forward Deployed Engineer',
    subtitle: 'Scope and ship a customer integration',
    tag: 'Architecture',
    role: 'Forward Deployed Engineer',
    type: 'system_design',
  },
  {
    title: 'Customer Experience Engineer',
    subtitle: 'Debug a customer-facing AI workflow',
    tag: 'Full Stack',
    role: 'Customer Experience Engineer',
    type: 'technical',
  },
  {
    title: 'AI Product Manager',
    subtitle: 'Prototype and prioritize with AI',
    tag: 'Behavioral',
    role: 'AI Product Manager',
    type: 'behavioral',
  },
];

const FAQS = [
  {
    q: 'How is Chakra different from other AI interviewers?',
    a: 'Chakra runs a real-time, event-driven voice pipeline with Web Audio AudioWorklet VAD, instant barge-in cancellation tokens, and 8 orchestrated engines (LLM, Context, Memory, Question, Follow-up, Resume, JD, and Rubric Evaluation) rather than a static text chatbot.',
  },
  {
    q: 'How does Chakra evaluate a candidate?',
    a: 'After your session ends, the Evaluation Engine scores your actual transcript across Technical Accuracy, Communication, Problem Solving, Answer Relevance, and Completeness into a 100-point report with concrete strengths and improvements.',
  },
  {
    q: 'How do you ensure evaluations are consistent, fair and accurate?',
    a: 'Every score is grounded in question rubrics and transcript evidence. Voice speed, accent, and microphone pitch never penalize competence, and Mock Coaching vs. Live Assessment modes remain cleanly separated.',
  },
  {
    q: 'Can I bring my own questions, Resume, and Job Description?',
    a: 'Yes. Upload your Resume (PDF, DOCX, or TXT) and target Job Description in the Resume & JD workspace to correlate matching skills, flag unverified JD requirements, and tailor every question.',
  },
  {
    q: 'Can candidates record camera and screen during the interview?',
    a: 'Yes. Inside the Voice Room, candidates can enable live webcam Picture-in-Picture, share their screen, and record a composite 720p30 video mixing screen, camera, and audio.',
  },
  {
    q: 'Which browsers and AI providers work best?',
    a: 'Google Chrome and Microsoft Edge provide built-in Web Speech recognition and synthesis alongside our AudioWorklet VAD. You can also connect Google Gemini or OpenAI-compatible APIs in Settings, or use the zero-setup built-in engine.',
  },
];

const WAVE_BARS = [18, 28, 42, 65, 88, 52, 96, 74, 100, 62, 82, 46, 70, 36, 54, 28, 18];

export const DashboardView: React.FC<Props> = ({
  interviews,
  reports,
  currentUser,
  onOpenAuth,
  onStartNew,
  onQuickStartRole,
  onGoDocuments,
  onOpenInterview,
  onViewReport,
}) => {
  const [activePillar, setActivePillar] = useState(0);
  const [pillarProgress, setPillarProgress] = useState(35);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [launchingRole, setLaunchingRole] = useState<string | null>(null);
  const showcaseRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const el = showcaseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const passed = Math.min(scrollable, Math.max(0, -rect.top));
      const pct = passed / scrollable;
      const exactStep = pct * PILLARS.length;
      const idx = Math.min(PILLARS.length - 1, Math.floor(exactStep));
      const withinStep = idx === PILLARS.length - 1 && pct >= 0.99 ? 100 : Math.round((exactStep - idx) * 100);
      setActivePillar(idx);
      setPillarProgress(Math.max(12, withinStep));
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const jumpToPillar = (idx: number) => {
    setActivePillar(idx);
    setPillarProgress(50);
    const el = showcaseRef.current;
    if (!el) return;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    if (scrollable <= 10) return;
    const targetTop = el.getBoundingClientRect().top + window.scrollY + ((idx + 0.35) / PILLARS.length) * scrollable;
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  const handleLaunch = async (role: string, type: InterviewType) => {
    setLaunchingRole(role);
    try {
      await onQuickStartRole(role, type);
    } finally {
      setLaunchingRole(null);
    }
  };

  return (
    <div className="w-full bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-950">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 680"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.38] dark:opacity-[0.14]"
          fill="none"
        >
          <defs>
            <pattern id="plusGrid" width="26" height="26" patternUnits="userSpaceOnUse">
              <path d="M13 9v8M9 13h8" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
            </pattern>
            <radialGradient id="plusMaskGrad" cx="56%" cy="38%" r="48%">
              <stop offset="0%" stopColor="white" stopOpacity="0.95" />
              <stop offset="65%" stopColor="white" stopOpacity="0.45" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <mask id="plusMask">
              <rect width="1200" height="680" fill="url(#plusMaskGrad)" />
            </mask>
          </defs>
          <rect width="1200" height="680" fill="url(#plusGrid)" mask="url(#plusMask)" />
        </svg>

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.88fr_1.12fr] lg:py-20">
          {/* Left Hero Copy */}
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <Sparkles className="h-3 w-3 text-[#245BDB]" />
              Real-time Agentic Voice Interviewer
            </div>

            <h1 className="font-editorial text-6xl leading-[1.02] font-normal tracking-tight text-slate-950 sm:text-7xl dark:text-white">
              Meet
              <span className="mt-1 flex items-center gap-4">
                <ChakraLogo size={58} className="shrink-0" />
                <span>Chakra</span>
              </span>
            </h1>

            <p className="max-w-md text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
              An agentic interviewer that spins up a voice room with a real-world problem, observes how candidates work and evaluates judgment, critical thinking &amp; AI fluency.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleLaunch('AI Engineer', 'technical')}
                className="rounded-full bg-[#0B0F17] px-6 py-3 text-sm font-medium text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#245BDB] hover:shadow-md dark:bg-white dark:text-slate-950 dark:hover:bg-sky-200"
              >
                {launchingRole === 'AI Engineer' ? 'Starting...' : 'Try Chakra Live'}
              </button>
              <button
                type="button"
                onClick={onStartNew}
                className="rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-900 shadow-xs transition hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                Configure Interview
              </button>
              {!currentUser && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#245BDB]/30 bg-sky-50/80 px-5 py-3 text-sm font-semibold text-[#245BDB] transition hover:-translate-y-0.5 hover:border-[#245BDB] hover:bg-sky-100/70 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Sign In</span>
                </button>
              )}
            </div>

            <div className="pt-6">
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Engineered for natural voice conversations &amp; technical evaluations
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#245BDB]" /> AudioWorklet VAD
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-[#16A34A]" /> Instant Barge-In
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[#245BDB]" /> Resume + JD AI
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Video className="h-3.5 w-3.5 text-[#245BDB]" /> 720p Recording
                </span>
              </div>
            </div>
          </div>

          {/* Right Layered Interview Preview */}
          <div className="relative mx-auto w-full max-w-2xl py-4">
            {/* Soft sky-blue glow card behind upper-right */}
            <div className="pointer-events-none absolute top-0 right-10 hidden h-56 w-80 rounded-2xl border border-sky-200/70 bg-gradient-to-br from-sky-100 via-cyan-200/75 to-sky-300/60 sm:block dark:border-sky-800/40 dark:from-sky-900/40 dark:to-cyan-900/30" />

            {/* Dark IDE Canvas cleanly offset to the right of the white card */}
            <div className="hidden lg:flex absolute top-24 right-0 bottom-0 left-[235px] flex-col justify-between rounded-2xl border border-slate-800 bg-[#05070B] py-4 pr-5 pl-[118px] shadow-2xl">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-emerald-400">
                    ● 30 minutes
                  </span>
                  <span className="font-mono text-slate-400">interview_canvas.ts</span>
                </div>
                <div className="mt-5 space-y-2 font-mono text-[11px] leading-relaxed text-slate-400">
                  <div className="flex gap-3">
                    <span className="text-slate-600">1</span>
                    <span className="text-slate-500">{'// Real-time agentic session'}</span>
                  </div>
                  <div className="flex gap-3">
                    <span className="text-slate-600">2</span>
                    <span>{'const ctx = await context.build();'}</span>
                  </div>
                  <div className="flex gap-3">
                    <span className="text-slate-600">3</span>
                    <span>{'const vad = new AdaptiveVad({'}</span>
                  </div>
                  <div className="flex gap-3">
                    <span className="text-slate-600">4</span>
                    <span className="pl-3 text-sky-400">{'sensitivity: 78,'}</span>
                  </div>
                  <div className="flex gap-3">
                    <span className="text-slate-600">5</span>
                    <span className="pl-3 text-emerald-400">{'bargeIn: true'}</span>
                  </div>
                  <div className="flex gap-3">
                    <span className="text-slate-600">6</span>
                    <span>{'});'}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-[10px] text-slate-500">
                <span>WebSocket: Connected</span>
                <span className="text-emerald-400">Rubric Active ✓</span>
              </div>
            </div>

            {/* Foreground White Floating Card */}
            <div
              onClick={() => handleLaunch('AI Engineer', 'technical')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleLaunch('AI Engineer', 'technical');
              }}
              className="float-slow relative z-10 mx-auto w-full max-w-[330px] cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_24px_65px_rgba(15,23,42,0.16)] transition duration-200 hover:shadow-[0_28px_70px_rgba(36,91,219,0.2)] lg:mx-0 dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <ChakraLogo size={15} />
                <span>Chakra</span>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                You have access to the candidate workspace. Several bugs are blocking users. Plan your fix before you write any code.
              </p>

              <div className="mt-3 flex flex-col items-end">
                <span className="mb-1 text-[10px] font-medium text-slate-400">✦ Candidate</span>
                <span className="rounded-xl bg-[#93D5FA] px-3.5 py-1.5 text-xs font-medium text-slate-900 shadow-2xs">
                  Yes, I&apos;m ready
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <ChakraLogo size={15} />
                <span>Chakra</span>
              </div>
              <p className="mt-1 text-[12.5px] text-slate-700 dark:text-slate-300">
                Let&apos;s spin up your voice room
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="flex h-32 items-center justify-center gap-[3px] rounded-xl bg-[#05070B] px-3">
                  {WAVE_BARS.map((h, i) => (
                    <span
                      key={i}
                      className="wave-bar w-[2px] rounded-full bg-slate-200"
                      style={{ height: `${h * 0.68}%`, animationDelay: `${i * 0.07}s` }}
                    />
                  ))}
                </div>
                <div className="relative flex h-32 flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-sky-50 via-slate-100 to-blue-100 dark:from-slate-800 dark:to-slate-900">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-700 shadow-sm ring-4 ring-white/60 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-700/40">
                    <User className="h-6 w-6" />
                  </div>
                  <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-medium text-slate-700 shadow-2xs dark:bg-slate-950/75 dark:text-slate-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    Cam &amp; Screen
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
                <span className="flex items-center gap-2">
                  <ChakraLogo size={14} />
                  <span>Listening...</span>
                </span>
                <span className="flex items-center gap-2 text-slate-500">
                  <Mic className="h-3.5 w-3.5" />
                  <Monitor className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SCROLL-DRIVEN 50/50 STICKY SHOWCASE ("Hire for the agentic era") */}
      <section ref={showcaseRef} className="relative border-b border-slate-100 lg:h-[260vh] dark:border-slate-800">
        <div className="relative grid lg:sticky lg:top-[61px] lg:h-[calc(100dvh-61px)] lg:grid-cols-2">
          {/* Left Interactive Pillars */}
          <div className="flex flex-col justify-between bg-white px-6 py-12 sm:px-12 lg:px-16 lg:py-14 dark:bg-slate-950">
            <h2 className="font-editorial text-4xl font-normal tracking-tight text-slate-950 sm:text-5xl dark:text-white">
              Hire for the agentic era
            </h2>

            <div className="my-6 space-y-4">
              {PILLARS.map((pillar, idx) => {
                const isActive = idx === activePillar;
                return (
                  <div key={pillar.title}>
                    <button
                      type="button"
                      onClick={() => jumpToPillar(idx)}
                      className={`font-editorial text-left text-xl transition duration-200 sm:text-2xl ${
                        isActive
                          ? 'text-slate-950 dark:text-white'
                          : 'text-slate-400 hover:text-slate-700 dark:text-slate-600 dark:hover:text-slate-300'
                      }`}
                    >
                      {pillar.title}
                    </button>
                    {isActive && (
                      <div className="mt-2.5 max-w-md space-y-3">
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {pillar.description}
                        </p>
                        <div className="h-[2px] w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-slate-950 transition-[width] duration-150 dark:bg-sky-400"
                            style={{ width: `${pillarProgress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {PILLARS.map((p, idx) => (
                <button
                  key={p.title}
                  type="button"
                  aria-label={`Jump to ${p.title}`}
                  onClick={() => jumpToPillar(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === activePillar ? 'w-6 bg-slate-900 dark:bg-sky-400' : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                  }`}
                />
              ))}
              <span className="ml-2 text-[11px] font-medium text-slate-400">
                0{activePillar + 1} / 0{PILLARS.length}
              </span>
            </div>
          </div>

          {/* Right Dynamic Scroll-Driven Visual Panel */}
          <div className="relative flex min-h-[420px] items-center justify-center overflow-hidden p-8">
            {/* Stage 0: Sky Blue — Multi-file IDE + Resume/JD */}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-sky-100 via-cyan-200 to-blue-300 p-8 transition-all duration-500 ease-out ${
                activePillar === 0
                  ? 'translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-3 scale-[0.97] opacity-0'
              }`}
            >
              <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#090E17] p-5 text-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3 text-xs text-slate-400">
                  <span className="flex items-center gap-2 font-mono text-sky-300">
                    <Terminal className="h-3.5 w-3.5" /> repo/activity-feed
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Matched: React, Redis
                  </span>
                </div>
                <div className="mt-4 space-y-2 font-mono text-xs text-slate-300">
                  <div className="text-slate-500">{'// Personalized from Candidate Resume + JD'}</div>
                  <div>{'export async function handleFeedSync() {'}</div>
                  <div className="pl-4 text-sky-300">{'const cached = await redis.get("feed:latest");'}</div>
                  <div className="pl-4 text-emerald-300">{'if (cached) return JSON.parse(cached);'}</div>
                  <div>{'}'}</div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">Gap Probe: Docker</span>
                  <span className="rounded-md bg-slate-800 px-2.5 py-1 text-slate-300">System Scaling</span>
                </div>
              </div>
            </div>

            {/* Stage 1: Emerald/Mint — Candidates Love Chakra Voice UX */}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-emerald-100 via-teal-200 to-cyan-200 p-8 transition-all duration-500 ease-out ${
                activePillar === 1
                  ? 'translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-3 scale-[0.97] opacity-0'
              }`}
            >
              <div className="w-full max-w-sm rounded-2xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span className="flex items-center gap-2">
                    <ChakraLogo size={18} /> Real-Time Voice Room
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] text-emerald-700">
                    Barge-In Ready
                  </span>
                </div>
                <div className="mt-5 flex h-24 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4">
                  {WAVE_BARS.map((h, i) => (
                    <span
                      key={i}
                      className="wave-bar w-1 rounded-full bg-gradient-to-t from-emerald-400 to-cyan-300"
                      style={{ height: `${h * 0.72}%`, animationDelay: `${i * 0.06}s` }}
                    />
                  ))}
                </div>
                <p className="mt-4 text-xs leading-relaxed text-slate-600">
                  &ldquo;Voice sensitivity feels effortless — interrupting mid-sentence works just like a live engineer.&rdquo;
                </p>
              </div>
            </div>

            {/* Stage 2: Warm Amber/Rose — Flag Suspicious Behavior */}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-amber-100 via-orange-100 to-rose-200 p-8 transition-all duration-500 ease-out ${
                activePillar === 2
                  ? 'translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-3 scale-[0.97] opacity-0'
              }`}
            >
              <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" /> Session Integrity
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    720p30 Recorded
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span className="text-slate-600">Candidate Camera PiP</span>
                    <span className="font-semibold text-emerald-600">Verified Live</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span className="text-slate-600">Screen Share Stream</span>
                    <span className="font-semibold text-emerald-600">Captured</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span className="text-slate-600">Audio + Video Mix</span>
                    <span className="font-semibold text-slate-800">Consent Logged</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Stage 3: Royal Blue — Build Your Next-Gen Team */}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-blue-100 via-indigo-200 to-sky-300 p-8 transition-all duration-500 ease-out ${
                activePillar === 3
                  ? 'translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-3 scale-[0.97] opacity-0'
              }`}
            >
              <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/80 bg-white/95 p-6 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">Candidate Scorecard</span>
                  <span className="rounded-lg bg-[#245BDB] px-2.5 py-1 text-xs font-bold text-white">
                    88 / 100
                  </span>
                </div>
                {[
                  ['Technical Accuracy', 90],
                  ['Problem Solving', 86],
                  ['Communication', 88],
                  ['Answer Relevance', 92],
                ].map(([label, val]) => (
                  <div key={String(label)} className="space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{label}</span>
                      <span className="font-mono font-bold text-slate-900">{val}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#245BDB]" style={{ width: `${val}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Stage 4: Soft Periwinkle Isometric Chakra Stack */}
            <div
              className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#BDB2FF] via-[#A99AF8] to-[#8F80EC] p-8 transition-all duration-500 ease-out ${
                activePillar === 4
                  ? 'translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none translate-y-3 scale-[0.97] opacity-0'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 600 600"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
                fill="none"
              >
                <path d="M-40 120 C120 40, 260 200, 420 110 C540 40, 620 160, 660 120" stroke="white" strokeWidth="14" />
                <path d="M-60 320 C100 220, 240 420, 420 310 C540 240, 620 360, 660 320" stroke="white" strokeWidth="14" />
                <path d="M-20 500 C160 400, 300 560, 480 460 C580 410, 640 490, 680 470" stroke="white" strokeWidth="14" />
              </svg>

              <div className="relative flex h-80 w-72 flex-col items-center justify-center">
                {[0, 1, 2, 3].map((layer) => (
                  <div
                    key={layer}
                    className="absolute h-36 w-36 rounded-2xl border border-white/65 bg-white/12 shadow-[0_8px_32px_rgba(255,255,255,0.16)] backdrop-blur-[2px]"
                    style={{
                      transform: `translateY(${(layer - 1.5) * 44}px) rotateX(58deg) rotateZ(45deg)`,
                    }}
                  >
                    {layer === 0 && (
                      <div className="flex h-full w-full items-center justify-center -rotate-45">
                        <ChakraLogo size={54} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Centered straddling floating CTA pill */}
          <button
            type="button"
            onClick={() => handleLaunch('Full Stack Engineer', 'technical')}
            className="absolute bottom-5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-lg transition hover:scale-105 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950 text-white dark:bg-white dark:text-slate-950">
              <Play className="h-3 w-3 fill-current" />
            </span>
            <span>Try live voice demo</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
          </button>
        </div>
      </section>

      {/* 3. "Try a Chakra interview" 4-CARD ROLE LAUNCHER */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="text-center">
          <h2 className="font-editorial text-4xl font-normal tracking-tight text-slate-950 sm:text-5xl dark:text-white">
            Try a Chakra interview
          </h2>
          <p className="mt-2.5 text-sm text-slate-500 dark:text-slate-400">
            Pick a role below to launch a live voice session immediately.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_CARDS.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={() => handleLaunch(card.role, card.type)}
              className="group relative flex h-64 flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B0F17] p-5 text-left shadow-md transition duration-200 hover:-translate-y-1.5 hover:border-sky-500/40 hover:shadow-xl"
            >
              <div className="chakra-card-dots pointer-events-none absolute inset-0 transition-opacity duration-300 group-hover:opacity-100" />
              <svg
                viewBox="0 0 240 160"
                className="pointer-events-none absolute top-0 left-0 w-full opacity-45 transition-opacity duration-300 group-hover:opacity-75"
                fill="none"
              >
                <circle cx="120" cy="0" r="36" stroke="#38BDF8" strokeDasharray="2 5" strokeWidth="1.3" />
                <circle cx="120" cy="0" r="62" stroke="#38BDF8" strokeDasharray="2 5" strokeWidth="1.2" />
                <circle cx="120" cy="0" r="88" stroke="#38BDF8" strokeDasharray="2 5" strokeWidth="1.1" />
                <circle cx="120" cy="0" r="114" stroke="#38BDF8" strokeDasharray="2 6" strokeWidth="1" />
              </svg>
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-slate-200/15 to-transparent" />

              <div className="relative z-10 flex items-center justify-between">
                <span className="rounded-full border border-slate-700/80 bg-slate-900/75 px-2.5 py-0.5 text-[10px] font-medium text-sky-300">
                  {card.tag}
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-sky-300" />
              </div>

              <div className="relative z-10">
                <div className="font-editorial text-xl font-medium text-white group-hover:text-sky-300">
                  {launchingRole === card.role ? 'Starting...' : card.title}
                </div>
                <p className="mt-1 text-xs leading-snug text-slate-400">{card.subtitle}</p>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStartNew}
            className="rounded-full bg-[#0B0F17] px-6 py-2.5 text-xs font-medium text-white transition hover:bg-[#245BDB] dark:bg-white dark:text-slate-950"
          >
            Start Custom Interview
          </button>
          <button
            type="button"
            onClick={onGoDocuments}
            className="rounded-full border border-slate-200 bg-white px-6 py-2.5 text-xs font-medium text-slate-900 shadow-xs transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            Upload Resume &amp; JD
          </button>
        </div>
      </section>

      {/* Recent Interviews & Reports Strip */}
      {(interviews.length > 0 || reports.length > 0) && (
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Mic className="h-4 w-4 text-[#245BDB]" /> Recent Interviews ({interviews.length})
              </h3>
              <div className="space-y-2.5">
                {interviews.slice(0, 4).map((iv) => (
                  <div
                    key={iv.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {iv.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {iv.mode.toUpperCase()} · {iv.interview_type} ·{' '}
                        <span className="font-medium text-[#245BDB]">{iv.state}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenInterview(iv)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#245BDB] hover:text-[#245BDB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Play className="h-3.5 w-3.5" /> Resume
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-[#245BDB]" /> Evaluation Reports ({reports.length})
              </h3>
              {reports.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Click <strong>Finish &amp; Report</strong> inside a session to view your rubric scorecard.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {reports.slice(0, 4).map((rep, idx) => (
                    <div
                      key={rep.interview_id || idx}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {rep.title || rep.role || 'Interview Report'}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Tech {rep.technical_accuracy}% · Comm {rep.communication}%
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onViewReport(rep)}
                        className="shrink-0 rounded-lg bg-[#245BDB] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                      >
                        {rep.overall_score}/100
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4. HOW CHAKRA EVALUATES & ADAPTS (3-Column Highlights) */}
      <section className="border-t border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs transition hover:border-sky-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#245BDB]">
                01 · Voice Intelligence
              </div>
              <h3 className="font-editorial mt-2 text-2xl font-normal text-slate-950 dark:text-white">
                Zero-delay interruption
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Dedicated AudioWorklet VAD tracks your room noise floor and cancels stale AI audio chunks instantaneously when you speak.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs transition hover:border-sky-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#245BDB]">
                02 · Resume + JD Context
              </div>
              <h3 className="font-editorial mt-2 text-2xl font-normal text-slate-950 dark:text-white">
                Deeply personalized rounds
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Correlates your resume skills and projects against target JD requirements, probing unverified gaps without assuming mastery.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs transition hover:border-sky-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#16A34A]">
                03 · Evidence-Backed Report
              </div>
              <h3 className="font-editorial mt-2 text-2xl font-normal text-slate-950 dark:text-white">
                Fair 6-axis scoring
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Generates a structured 100-point report across Technical Accuracy, Problem Solving, Clarity, Relevance, and Completeness.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FREQUENTLY ASKED QUESTIONS */}
      <section className="relative overflow-hidden border-t border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-950">
        {/* Full-height left & right '+' constellation flanks (no aspect-ratio letterboxing) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-75 dark:opacity-35"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 26 26'%3E%3Cpath d='M13 9v8M9 13h8' stroke='%2394A3B8' stroke-width='1.15' stroke-linecap='round' stroke-opacity='0.45'/%3E%3C/svg%3E\")",
            backgroundSize: '26px 26px',
            maskImage:
              'linear-gradient(to right, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.5) 22%, rgba(0,0,0,0.04) 36%, rgba(0,0,0,0.04) 64%, rgba(0,0,0,0.5) 78%, rgba(0,0,0,0.95) 100%)',
            WebkitMaskImage:
              'linear-gradient(to right, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.5) 22%, rgba(0,0,0,0.04) 36%, rgba(0,0,0,0.04) 64%, rgba(0,0,0,0.5) 78%, rgba(0,0,0,0.95) 100%)',
          }}
        />

        <div className="relative z-10 mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <h2 className="font-editorial text-center text-4xl font-normal tracking-tight text-slate-950 sm:text-5xl dark:text-white">
            Frequently Asked Questions
          </h2>

          <div className="mt-12 divide-y divide-slate-200 border-b border-slate-200 bg-white/80 backdrop-blur-[1px] dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/80">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span className="text-base font-normal text-slate-800 sm:text-[17px] dark:text-slate-200">
                      {item.q}
                    </span>
                    <span className="shrink-0 text-slate-400">
                      {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </span>
                  </button>
                  {isOpen && (
                    <p className="mt-3 pr-8 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Closing CTA Banner */}
          <div className="mt-14 flex flex-col items-center justify-between gap-5 rounded-2xl border border-[#E4EAF4] bg-[#F5F8FF] px-6 py-7 text-center sm:flex-row sm:text-left dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3.5">
              <ChakraLogo size={32} className="shrink-0" />
              <div>
                <h3 className="font-editorial text-2xl font-normal text-[#142B52] dark:text-white">
                  Ready to start your voice interview?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Launch a personalized mock round in seconds with instant rubric feedback.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleLaunch('Full Stack Engineer', 'technical')}
                className="rounded-full bg-[#0B0F17] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#245BDB] dark:bg-white dark:text-slate-950"
              >
                Try Chakra Live
              </button>
              <button
                type="button"
                onClick={onStartNew}
                className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-medium text-slate-800 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                Configure
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. CLEAN PRODUCT FOOTER */}
      <footer className="border-t border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <ChakraLogo size={18} />
            <span className="font-semibold text-slate-800 dark:text-slate-200">Chakra AI</span>
            <span>· Real-Time Agentic Voice Interview Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={onStartNew} className="hover:text-slate-900 dark:hover:text-white">
              Configure Interview
            </button>
            <button type="button" onClick={onGoDocuments} className="hover:text-slate-900 dark:hover:text-white">
              Resume &amp; JD
            </button>
            {onOpenAuth && (
              <button
                type="button"
                onClick={() => onOpenAuth(currentUser ? 'register' : 'login')}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                {currentUser ? `Signed in (${currentUser.name})` : 'Sign In / Create Account'}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleLaunch('Full Stack Engineer', 'technical')}
              className="font-semibold text-[#245BDB] hover:underline"
            >
              Launch Voice Room →
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
