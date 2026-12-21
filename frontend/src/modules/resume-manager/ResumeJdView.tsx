import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  Compass,
  Copy,
  FileCheck2,
  FileUp,
  FolderGit2,
  GraduationCap,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Search,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { ChakraLogo } from '../../components/ChakraLogo';
import { cleanAiText } from '../../utils/textClean';
import { apiClient } from '../../services/apiClient';
import type {
  JobDescriptionRecord,
  JobSearchResponse,
  ResumeInterviewerQuestion,
  ResumeInterviewerStartResponse,
  ResumeRecord,
  ResumeUpdateAdvice,
} from '../../types/interview';

interface Props {
  resumes: ResumeRecord[];
  jds: JobDescriptionRecord[];
  onRefresh: () => Promise<void>;
  onLaunchVoiceInterview?: (opts: {
    resumeId: string | null;
    jdId: string | null;
    role: string;
    company: string;
  }) => Promise<void>;
}

interface InlineInterviewMsg {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  feedback?: string;
  score?: number;
  category?: string;
}

export const ResumeJdView: React.FC<Props> = ({
  resumes,
  jds,
  onRefresh,
  onLaunchVoiceInterview,
}) => {
  const [resumeText, setResumeText] = useState('');
  const [jdTitle, setJdTitle] = useState('Full Stack Software Engineer');
  const [jdCompany, setJdCompany] = useState('Chakra Labs');
  const [jdText, setJdText] = useState('');
  const [selectedResume, setSelectedResume] = useState<string>('');
  const [selectedJd, setSelectedJd] = useState<string>('');

  const [advice, setAdvice] = useState<ResumeUpdateAdvice | null>(null);
  const [adviceError, setAdviceError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [jobRoleQuery, setJobRoleQuery] = useState('');
  const [jobLocation, setJobLocation] = useState('');
  const [jobSearchResult, setJobSearchResult] = useState<JobSearchResponse | null>(null);
  const [searchingJobs, setSearchingJobs] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Embedded Resume & JD AI Interviewer state
  const [ivPlan, setIvPlan] = useState<ResumeInterviewerStartResponse | null>(null);
  const [ivMessages, setIvMessages] = useState<InlineInterviewMsg[]>([]);
  const [ivActiveQuestionId, setIvActiveQuestionId] = useState<string | null>(null);
  const [ivCategoryFilter, setIvCategoryFilter] = useState<string>('All');
  const [ivAnswerInput, setIvAnswerInput] = useState('');
  const [ivBusy, setIvBusy] = useState(false);
  const [ivError, setIvError] = useState<string | null>(null);
  const [ivSpeakAloud, setIvSpeakAloud] = useState(false);
  const [ivListening, setIvListening] = useState(false);
  const [launchingVoice, setLaunchingVoice] = useState(false);

  const ivChatEndRef = useRef<HTMLDivElement | null>(null);
  const speechRecRef = useRef<any>(null);

  useEffect(() => {
    if (!selectedResume && resumes.length > 0) setSelectedResume(resumes[0].id);
  }, [resumes, selectedResume]);

  useEffect(() => {
    if (!selectedJd && jds.length > 0) setSelectedJd(jds[0].id);
  }, [jds, selectedJd]);

  const copySnippet = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const created = await apiClient.uploadResumeFile(file);
      setSelectedResume(created.id);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveResumeText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resumeText.trim()) return;
    setBusy(true);
    try {
      const created = await apiClient.createResumeText('pasted-resume.txt', resumeText);
      setSelectedResume(created.id);
      setResumeText('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveJd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jdText.trim()) return;
    setBusy(true);
    try {
      const created = await apiClient.createJd(jdTitle, jdCompany, jdText);
      setSelectedJd(created.id);
      setJdText('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeAndAdvise = async () => {
    setBusy(true);
    setAdviceError(null);
    try {
      const result = await apiClient.suggestResumeUpdates({
        resume_id: selectedResume || null,
        jd_id: selectedJd || null,
        resume_text: resumeText.trim() || undefined,
        jd_text: jdText.trim() || undefined,
        role: jdTitle,
        company: jdCompany,
      });
      setAdvice(result);
    } catch (err: any) {
      setAdviceError(err?.message || 'Select or paste a Resume and Job Description first.');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchJobs = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchingJobs(true);
    setJobError(null);
    try {
      const result = await apiClient.searchJobs({
        resume_id: selectedResume || null,
        resume_text: resumeText.trim() || undefined,
        role_query: jobRoleQuery.trim() || undefined,
        location: jobLocation.trim() || undefined,
      });
      setJobSearchResult(result);
    } catch (err: any) {
      setJobError(err?.message || 'Could not search jobs right now.');
    } finally {
      setSearchingJobs(false);
    }
  };

  useEffect(() => {
    ivChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [ivMessages.length]);

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.stop();
      } catch {
        // Ignore
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  const speakText = (text: string) => {
    if (!ivSpeakAloud || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/\*\*/g, '').replace(/[#`]/g, '');
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = 1.03;
    window.speechSynthesis.speak(utter);
  };

  const handleStartResumeInterviewer = async () => {
    setIvBusy(true);
    setIvError(null);
    try {
      const res = await apiClient.startResumeInterviewer({
        resume_id: selectedResume || null,
        jd_id: selectedJd || null,
        resume_text: resumeText.trim() || undefined,
        jd_text: jdText.trim() || undefined,
        role: jdTitle,
        company: jdCompany,
      });
      setIvPlan(res);
      setIvCategoryFilter('All');
      setIvActiveQuestionId(res.questions[0]?.id || null);
      setIvMessages([
        {
          id: `iv-open-${Date.now()}`,
          role: 'assistant',
          content: res.opening_message,
          category: res.questions[0]?.category,
        },
      ]);
      speakText(res.opening_message);
    } catch (err: any) {
      setIvError(err?.message || 'Select or paste a Resume and Job Description first.');
    } finally {
      setIvBusy(false);
    }
  };

  const handleSelectQuestionPrompt = (q: ResumeInterviewerQuestion) => {
    setIvActiveQuestionId(q.id);
    const promptMsg = `Let's focus on ${q.category}:\n\n${q.question}`;
    setIvMessages((prev) => [
      ...prev,
      {
        id: `iv-pick-${Date.now()}`,
        role: 'assistant',
        content: promptMsg,
        category: q.category,
      },
    ]);
    speakText(q.question);
  };

  const handleSendInterviewerAnswer = async (overrideText?: string) => {
    const answer = (overrideText ?? ivAnswerInput).trim();
    if (!answer || !ivPlan) return;
    if (!overrideText) setIvAnswerInput('');

    const userMsg: InlineInterviewMsg = {
      id: `iv-user-${Date.now()}`,
      role: 'user',
      content: answer,
    };
    const nextHistory = [...ivMessages, userMsg];
    setIvMessages(nextHistory);
    setIvBusy(true);
    setIvError(null);

    try {
      const res = await apiClient.submitResumeInterviewerTurn({
        resume_id: selectedResume || null,
        jd_id: selectedJd || null,
        resume_text: resumeText.trim() || undefined,
        jd_text: jdText.trim() || undefined,
        role: ivPlan.role,
        questions: ivPlan.questions,
        current_question_id: ivActiveQuestionId,
        history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        candidate_answer: answer,
      });
      if (res.next_question_id) setIvActiveQuestionId(res.next_question_id);
      setIvMessages((prev) => [
        ...prev,
        {
          id: `iv-ai-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          feedback: res.feedback,
          score: res.turn_score,
          category: res.active_category,
        },
      ]);
      speakText(res.reply);
    } catch (err: any) {
      setIvError(err?.message || 'Could not evaluate response right now.');
    } finally {
      setIvBusy(false);
    }
  };

  const toggleVoiceDictation = () => {
    if (ivListening) {
      try {
        speechRecRef.current?.stop();
      } catch {
        // Ignore
      }
      setIvListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIvError('Browser speech recognition is unavailable here — type your answer below or use Chrome/Edge.');
      return;
    }
    const rec = new SpeechRec();
    speechRecRef.current = rec;
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (evt: any) => {
      let full = '';
      for (let i = 0; i < evt.results.length; i += 1) {
        full += `${evt.results[i][0]?.transcript || ''} `;
      }
      setIvAnswerInput(full.trim());
    };
    rec.onend = () => setIvListening(false);
    rec.onerror = () => setIvListening(false);
    try {
      rec.start();
      setIvListening(true);
      setIvError(null);
    } catch {
      setIvListening(false);
    }
  };

  const matchResult = advice?.profile || null;
  const ivCategories = ivPlan
    ? ['All', ...Array.from(new Set(ivPlan.questions.map((q) => q.category)))]
    : ['All'];
  const filteredIvQuestions = ivPlan
    ? ivCategoryFilter === 'All'
      ? ivPlan.questions
      : ivPlan.questions.filter((q) => q.category === ivCategoryFilter)
    : [];

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-hidden">
      <AmbientBackdrop />
      <div className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--secondary)]">
          Resume Intelligence, AI Update Advisor &amp; Job Finder
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Upload your resume and target JD — Chakra AI tells you what to update in your resume and searches live relevant jobs with direct apply links.
        </p>
      </div>

      {/* Resume & JD Inputs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
              <FileUp className="h-4 w-4 text-[var(--primary)]" /> Candidate Resume
            </h2>
            <label className="cursor-pointer rounded-lg border border-[var(--border-soft)] bg-[var(--primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--primary)] hover:opacity-90">
              Upload PDF / DOCX / TXT
              <input type="file" accept=".pdf,.docx,.txt,.md" className="hidden" onChange={handleFileUpload} />
            </label>
          </div>

          <form onSubmit={handleSaveResumeText} className="space-y-3">
            <textarea
              rows={4}
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Or paste resume text (e.g. Skills: React, Python, PostgreSQL, Redis...)"
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={busy || !resumeText.trim()}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-40"
            >
              Parse &amp; Save Resume
            </button>
          </form>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Saved Resumes ({resumes.length})
            </div>
            {resumes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedResume(r.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  selectedResume === r.id
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-[var(--secondary)]">
                  <span>{r.filename}</span>
                  {selectedResume === r.id && <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />}
                </div>
                <div className="mt-1 text-[var(--text-muted)]">
                  Skills: {r.extracted_data.skills.join(', ') || 'None detected'}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
          <h2 className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
            <Briefcase className="h-4 w-4 text-[var(--primary)]" /> Target Job Description
          </h2>

          <form onSubmit={handleSaveJd} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                value={jdTitle}
                onChange={(e) => setJdTitle(e.target.value)}
                placeholder="Role Title"
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
              />
              <input
                value={jdCompany}
                onChange={(e) => setJdCompany(e.target.value)}
                placeholder="Company"
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
              />
            </div>
            <textarea
              rows={4}
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Paste job requirements (e.g. React, TypeScript, FastAPI, PostgreSQL, Docker, AWS...)"
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={busy || !jdText.trim()}
              className="rounded-lg bg-[var(--secondary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40 dark:bg-[var(--primary)]"
            >
              Analyze &amp; Save JD
            </button>
          </form>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Saved JDs ({jds.length})
            </div>
            {jds.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => setSelectedJd(j.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  selectedJd === j.id
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                    : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-[var(--secondary)]">
                  <span>
                    {j.title} {j.company ? `@ ${j.company}` : ''}
                  </span>
                  {selectedJd === j.id && <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />}
                </div>
                <div className="mt-1 text-[var(--text-muted)]">
                  Required: {j.extracted_data.required_skills.join(', ') || 'General'}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 1: Skill Correlation + AI Resume Update Advisor */}
      <div className="space-y-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
              <Sparkles className="h-4 w-4 text-[var(--primary)]" /> Skill Correlation &amp; AI Resume Update Advisor
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Select or paste your Resume and JD above — AI pinpoints exact resume updates, missing keywords, summary rewrites, and bullet templates.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAnalyzeAndAdvise}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            {busy ? 'Analyzing...' : 'Analyze & Suggest Updates'}
          </button>
        </div>

        {adviceError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {adviceError}
          </div>
        )}

        {advice && matchResult && (
          <div className="space-y-5">
            {/* Top ATS Score + Skill Match Summary */}
            <div className="grid gap-4 md:grid-cols-4">
              <div className="flex flex-col justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  JD Readiness Score
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold text-[var(--primary)]">{advice.ats_score}%</span>
                  <span className="text-xs text-[var(--text-muted)]">match</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border-soft)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)]"
                    style={{ width: `${advice.ats_score}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--success-soft)] p-4">
                <div className="text-xs font-semibold text-[var(--success)]">Matching Skills</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {matchResult.matching_skills.length > 0 ? (
                    matchResult.matching_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-md bg-[var(--bg-card)] px-2 py-0.5 text-xs font-medium text-[var(--success)]"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">None overlapped yet</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-soft)] bg-amber-50 p-4 dark:bg-amber-500/10">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  Missing / Add to Resume
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {matchResult.missing_or_unverified_skills.length > 0 ? (
                    matchResult.missing_or_unverified_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-md bg-[var(--bg-card)] px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">All JD skills matched</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--primary-soft)] p-4">
                <div className="text-xs font-semibold text-[var(--primary)]">Interview Focus Topics</div>
                <ul className="mt-2 space-y-1 text-xs text-[var(--secondary)]">
                  {matchResult.focus_topics.map((t, i) => (
                    <li key={i}>• {t}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tailored Summary Rewrite */}
            <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--secondary)]">
                  Recommended Tailored Resume Summary
                </span>
                <button
                  type="button"
                  onClick={() => copySnippet('summary', advice.improved_summary)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                >
                  <Copy className="h-3 w-3" />
                  {copiedId === 'summary' ? 'Copied' : 'Copy Summary'}
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-main)]">{advice.improved_summary}</p>
            </div>

            {/* Actionable Resume Update Checklist + Bullet Templates */}
            <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  What to Update in Your Resume
                </h4>
                {advice.updates.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3.5 text-xs"
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--secondary)]">{item.title}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          {item.section}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            item.priority === 'high'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : item.priority === 'medium'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                          }`}
                        >
                          {item.priority}
                        </span>
                      </div>
                    </div>
                    {item.reason && <p className="text-[11px] text-[var(--text-muted)]">{item.reason}</p>}
                    <p className="mt-1.5 rounded-lg bg-[var(--bg-card)] px-3 py-2 text-[var(--text-main)]">
                      <strong className="text-[var(--primary)]">Update tip:</strong> {item.suggestion}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Suggested JD-Aligned Bullet Points
                </h4>
                {advice.suggested_bullets.map((bullet, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3.5 text-xs"
                  >
                    <p className="leading-relaxed text-[var(--text-main)]">• {bullet}</p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => copySnippet(`bullet-${idx}`, bullet)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedId === `bullet-${idx}` ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Embedded Resume & JD AI Interviewer (Projects, Experience, Qualifications & Certifications) */}
      <div className="space-y-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 p-6 shadow-2xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
              <MessageSquare className="h-4 w-4 text-[var(--primary)]" /> Resume &amp; JD AI Interviewer
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Examines your uploaded Resume and JD to grill you on your <strong>Projects, Work Experience, Qualifications, Certifications, and Skill Gaps</strong> right here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !ivSpeakAloud;
                setIvSpeakAloud(next);
                if (!next) window.speechSynthesis?.cancel();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                ivSpeakAloud
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--secondary)]'
              }`}
              title="Read AI questions aloud"
            >
              {ivSpeakAloud ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{ivSpeakAloud ? 'Voice On' : 'Read Aloud'}</span>
            </button>

            {onLaunchVoiceInterview && (
              <button
                type="button"
                disabled={launchingVoice}
                onClick={async () => {
                  setLaunchingVoice(true);
                  try {
                    const matchedJd = jds.find((j) => j.id === selectedJd);
                    await onLaunchVoiceInterview({
                      resumeId: selectedResume || null,
                      jdId: selectedJd || null,
                      role: matchedJd?.title || jdTitle,
                      company: matchedJd?.company || jdCompany,
                    });
                  } finally {
                    setLaunchingVoice(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2 text-xs font-semibold text-[var(--secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
              >
                <Mic className="h-3.5 w-3.5 text-[var(--primary)]" />
                {launchingVoice ? 'Launching...' : 'Open Full Voice Room'}
              </button>
            )}

            <button
              type="button"
              onClick={handleStartResumeInterviewer}
              disabled={ivBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {ivBusy && !ivPlan
                ? 'Preparing Interview...'
                : ivPlan
                  ? 'Refresh Questions'
                  : 'Start Resume & JD Interview'}
            </button>
          </div>
        </div>

        {ivError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {ivError}
          </div>
        )}

        {ivPlan && (
          <div className="grid gap-5 lg:grid-cols-[1fr_1.15fr]">
            {/* Left: Extracted Highlights + Category Questions */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--secondary)]">
                    <FolderGit2 className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>Projects ({ivPlan.extracted_highlights.projects.length})</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {ivPlan.extracted_highlights.projects[0] || 'Core stack projects probed'}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--secondary)]">
                    <Briefcase className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>Experience ({ivPlan.extracted_highlights.experience.length})</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {ivPlan.extracted_highlights.experience[0] ||
                      (ivPlan.extracted_highlights.years_experience
                        ? `${ivPlan.extracted_highlights.years_experience}+ yrs detected`
                        : 'Hands-on ownership probed')}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--secondary)]">
                    <GraduationCap className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>Qualifications ({ivPlan.extracted_highlights.qualifications.length})</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {ivPlan.extracted_highlights.qualifications[0] || 'CS & engineering fundamentals'}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--secondary)]">
                    <Award className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>Certifications ({ivPlan.extracted_highlights.certifications.length})</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {ivPlan.extracted_highlights.certifications[0] || 'Production & security depth'}
                  </p>
                </div>
              </div>

              {/* Filter by Question Category */}
              <div className="flex flex-wrap gap-1.5">
                {ivCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setIvCategoryFilter(cat)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      ivCategoryFilter === cat
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                        : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--secondary)] hover:border-[var(--primary)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {filteredIvQuestions.map((q) => {
                  const active = q.id === ivActiveQuestionId;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleSelectQuestionPrompt(q)}
                      className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                          : 'border-[var(--border-soft)] bg-[var(--bg-main)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary)]">
                          {q.category}
                        </span>
                        <span className="truncate text-[10px] text-[var(--text-muted)]">
                          Click to ask →
                        </span>
                      </div>
                      <p className="font-medium leading-relaxed text-[var(--secondary)]">{q.question}</p>
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                        Based on: {q.source_context}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Live AI Interviewer Chat + Voice/Text Composer */}
            <div className="flex h-[460px] flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-main)]">
              <div className="flex items-center justify-between border-b border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
                  <ChakraLogo size={16} />
                  <span>
                    Chakra Interviewer · {ivPlan.role}
                  </span>
                </div>
                <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                  {ivMessages.filter((m) => m.role === 'user').length} answers evaluated
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {ivMessages.map((m) => {
                  const isUser = m.role === 'user';
                  return (
                    <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      {!isUser && m.feedback && (
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {typeof m.score === 'number' && (
                            <span className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-mono font-bold text-[var(--success)]">
                              {m.score}/100
                            </span>
                          )}
                          <span className="text-[var(--text-muted)]">{m.feedback}</span>
                        </div>
                      )}
                      <div
                        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                          isUser
                            ? 'rounded-tr-sm border border-[#C7DAFF] bg-[#EEF4FF] text-[#142B52] dark:border-[var(--primary)]/40 dark:bg-[var(--primary-soft)] dark:text-[var(--secondary)]'
                            : 'rounded-tl-sm border border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--text-main)]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{cleanAiText(m.content)}</p>
                      </div>
                    </div>
                  );
                })}
                {ivBusy && (
                  <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-muted)]">
                    <Sparkles className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                    <span>Evaluating your answer against Resume &amp; JD...</span>
                  </div>
                )}
                <div ref={ivChatEndRef} />
              </div>

              <div className="border-t border-[var(--border-soft)] bg-[var(--bg-card)] p-3">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={ivBusy}
                    onClick={() => handleSendInterviewerAnswer('Give me a hint on how to structure this answer.')}
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                  >
                    Give Hint
                  </button>
                  <button
                    type="button"
                    disabled={ivBusy}
                    onClick={() => handleSendInterviewerAnswer('Next question please.')}
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                  >
                    Next Question
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendInterviewerAnswer();
                  }}
                  className="flex items-end gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-1.5 focus-within:border-[var(--primary)]"
                >
                  <button
                    type="button"
                    onClick={toggleVoiceDictation}
                    title={ivListening ? 'Stop voice dictation' : 'Speak your answer'}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                      ivListening
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-[var(--bg-card)] text-[var(--secondary)] hover:text-[var(--primary)]'
                    }`}
                  >
                    {ivListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  </button>
                  <textarea
                    rows={2}
                    value={ivAnswerInput}
                    onChange={(e) => setIvAnswerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendInterviewerAnswer();
                      }
                    }}
                    placeholder="Type or click mic to answer questions on your projects, experience, qualifications & certifications..."
                    className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1 py-1 text-xs text-[var(--secondary)] outline-none placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={ivBusy || !ivAnswerInput.trim()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-40"
                    title="Submit Answer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 3: AI Job Finder (Live Relevant Jobs & Apply Links) */}
      <div className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-[var(--secondary)]">
              <Compass className="h-4 w-4 text-[var(--primary)]" /> AI Job Finder (Matched to Your Resume)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Searches live open roles matching your resume skills &amp; experience and provides direct Apply links.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearchJobs} className="grid gap-2.5 sm:grid-cols-[1fr_200px_auto]">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={jobRoleQuery}
              onChange={(e) => setJobRoleQuery(e.target.value)}
              placeholder="Optional role override (auto-inferred from resume if empty)"
              className="flex-1 bg-transparent text-xs text-[var(--secondary)] outline-none"
            />
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2">
            <MapPin className="h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={jobLocation}
              onChange={(e) => setJobLocation(e.target.value)}
              placeholder="Location (e.g. Remote, India)"
              className="flex-1 bg-transparent text-xs text-[var(--secondary)] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchingJobs}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            {searchingJobs ? 'Searching Live Jobs...' : 'Find Relevant Jobs'}
          </button>
        </form>

        {jobError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {jobError}
          </div>
        )}

        {jobSearchResult && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span>
                Detected Role: <strong className="text-[var(--secondary)]">{jobSearchResult.inferred_role}</strong>
                {jobSearchResult.detected_skills.length > 0 && (
                  <span> · Resume Skills: {jobSearchResult.detected_skills.slice(0, 6).join(', ')}</span>
                )}
              </span>
              {jobSearchResult.live_sources.length > 0 && (
                <span>Live feeds: {jobSearchResult.live_sources.join(', ')}</span>
              )}
            </div>

            {jobSearchResult.jobs.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {jobSearchResult.jobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-col justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-4 text-xs transition hover:border-[var(--primary)]"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-[var(--secondary)]">{job.title}</h4>
                          <p className="text-[11px] font-medium text-[var(--text-muted)]">{job.company}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--success)]">
                          {job.match_score}% fit
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[10px] text-[var(--text-muted)]">
                        <span className="rounded bg-[var(--bg-card)] px-2 py-0.5">{job.location}</span>
                        {job.job_type && (
                          <span className="rounded bg-[var(--bg-card)] px-2 py-0.5">{job.job_type}</span>
                        )}
                        {job.salary && (
                          <span className="rounded bg-[var(--bg-card)] px-2 py-0.5 text-[var(--success)]">
                            {job.salary}
                          </span>
                        )}
                        <span className="rounded bg-[var(--bg-card)] px-2 py-0.5">{job.source}</span>
                      </div>

                      <p className="text-[11px] text-[var(--text-main)]">{job.why_fit}</p>

                      {job.matched_skills.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {job.matched_skills.map((sk) => (
                            <span
                              key={sk}
                              className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--primary)]"
                            >
                              {sk}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border-soft)] pt-2.5">
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {job.published_at ? `Posted ${job.published_at}` : 'Live listing'}
                      </span>
                      <a
                        href={job.apply_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        Apply Now <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--border-soft)] py-6 text-center text-xs text-[var(--text-muted)]">
                No direct feed matches returned for that exact filter. Use the quick job board searches below or broaden your role/location filter.
              </p>
            )}

            {/* Quick External Job Board Search Links */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-3">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Explore more matches on:
              </span>
              {jobSearchResult.job_boards.map((board) => (
                <a
                  key={board.name}
                  href={board.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-1 text-[11px] font-semibold text-[var(--secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  {board.name} <ArrowUpRight className="h-3 w-3" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
