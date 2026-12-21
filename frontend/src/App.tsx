import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, FileText, Home, LogIn, LogOut, Mic, Moon, PlusCircle, Settings, Sun, Users } from 'lucide-react';
import { ChakraLogo } from './components/ChakraLogo';
import { ScheduleAlarmManager } from './components/ScheduleAlarmManager';
import { type AuthUser, apiClient } from './services/apiClient';
import { AuthView } from './modules/auth/AuthView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { InterviewSetupView } from './modules/interview-setup/InterviewSetupView';
import { ResumeJdView } from './modules/resume-manager/ResumeJdView';
import { VoiceRoomView } from './modules/voice-room/VoiceRoomView';
import { MeetingRoomView } from './modules/meeting-room/MeetingRoomView';
import { ReportAnalyticsView } from './modules/analytics/ReportAnalyticsView';
import { SettingsView } from './modules/settings/SettingsView';
import type {
  InterviewRecord,
  InterviewReport,
  InterviewType,
  JobDescriptionRecord,
  ResumeRecord,
  VoiceSettings,
} from './types/interview';

type Tab = 'dashboard' | 'setup' | 'documents' | 'voice-room' | 'meetings' | 'reports' | 'settings' | 'auth';
type PaletteName = 'arctic' | 'teal' | 'violet' | 'corporate';

const VALID_TABS: Tab[] = [
  'dashboard',
  'setup',
  'documents',
  'voice-room',
  'meetings',
  'reports',
  'settings',
  'auth',
];

function resolveInitialTab(meetingCode: string | null): Tab {
  if (meetingCode) return 'meetings';
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as Tab;
  if (VALID_TABS.includes(hash)) return hash;
  const stateTab = window.history.state?.tab as Tab | undefined;
  if (stateTab && VALID_TABS.includes(stateTab)) return stateTab;
  return 'dashboard';
}

const DEFAULT_SETTINGS: VoiceSettings = {
  sensitivity: 78,
  micGain: 1.5,
  silenceTimeoutMs: 850,
  voiceBandpass: true,
  bargeInEnabled: true,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  deviceId: 'default',
  cameraDeviceId: 'default',
  lang: 'en-US',
  voiceURI: '',
  rate: 1.05,
  pitch: 1.0,
  ttsMuted: false,
  pttMode: false,
  provider: 'auto',
  model: '',
  apiKey: '',
  baseUrl: '',
};

export function App() {
  const [meetingTargetCode, setMeetingTargetCode] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('meeting');
    return code ? code.trim() : null;
  });
  const [tab, setTab] = useState<Tab>(() => resolveInitialTab(meetingTargetCode));
  const [historyIdx, setHistoryIdx] = useState<number>(() =>
    typeof window.history.state?.idx === 'number' ? window.history.state.idx : 0
  );
  const historyIdxRef = useRef(historyIdx);
  const tabRef = useRef(tab);
  const reportsRef = useRef<InterviewReport[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('chakra-theme') as 'light' | 'dark') || 'light';
  });
  const [palette, setPalette] = useState<PaletteName>(() => {
    return (localStorage.getItem('chakra-palette') as PaletteName) || 'arctic';
  });
  const [serverKeys, setServerKeys] = useState({ gemini: false, openai: false });
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => apiClient.getStoredUser());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [interviews, setInterviews] = useState<InterviewRecord[]>([]);
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [jds, setJds] = useState<JobDescriptionRecord[]>([]);
  const [reports, setReports] = useState<InterviewReport[]>([]);
  const [activeInterview, setActiveInterview] = useState<InterviewRecord | null>(null);
  const [selectedReport, setSelectedReport] = useState<InterviewReport | null>(null);
  const [settings, setSettings] = useState<VoiceSettings>(() => {
    try {
      const raw = localStorage.getItem('chakra-v2-settings');
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('chakra-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    localStorage.setItem('chakra-palette', palette);
  }, [palette]);

  const updateSettings = useCallback((partial: Partial<VoiceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      localStorage.setItem('chakra-v2-settings', JSON.stringify(next));
      return next;
    });
  }, []);

  const selectActiveInterview = useCallback((iv: InterviewRecord | null) => {
    setActiveInterview(iv);
    if (iv) {
      localStorage.setItem('chakra-active-interview-id', iv.id);
    } else {
      localStorage.removeItem('chakra-active-interview-id');
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const [h, ivs, resList, jdList, repList] = await Promise.all([
      apiClient.getHealth().catch(() => ({ ok: true, serverKeys: { gemini: false, openai: false } })),
      apiClient.listInterviews().catch(() => []),
      apiClient.listResumes().catch(() => []),
      apiClient.listJds().catch(() => []),
      apiClient.listReports().catch(() => []),
    ]);
    setServerKeys(h.serverKeys);
    setInterviews(ivs);
    setResumes(resList);
    setJds(jdList);
    setReports(repList);
    setActiveInterview((prev) => {
      if (prev) return ivs.find((x) => x.id === prev.id) ?? prev;
      if (ivs.length === 0) return null;
      const savedId = localStorage.getItem('chakra-active-interview-id');
      return (
        (savedId ? ivs.find((x) => x.id === savedId) : undefined) ??
        ivs.find((x) => x.state !== 'COMPLETED' && x.state !== 'REPORT_GENERATED' && x.state !== 'CANCELLED') ??
        ivs[0]
      );
    });
  }, []);

  useEffect(() => {
    refreshAll();
    if (apiClient.getStoredToken()) {
      apiClient
        .getMe()
        .then((res) => {
          if (res?.user) setCurrentUser(res.user);
        })
        .catch(() => {
          apiClient.logout();
          setCurrentUser(null);
        });
    }
  }, [refreshAll]);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    reportsRef.current = reports;
  }, [reports]);

  // Seed initial history entry & sync browser Back/Forward step-by-step
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.hash) {
      url.hash = `#${tabRef.current}`;
    }
    const existing = window.history.state;
    if (!existing || !existing.tab) {
      window.history.replaceState(
        {
          tab: tabRef.current,
          reportId: null,
          meetingCode: meetingTargetCode,
          idx: historyIdxRef.current,
        },
        '',
        url.toString()
      );
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { tab?: Tab; reportId?: string | null; idx?: number } | null;
      let nextTab = state?.tab;
      if (!nextTab || !VALID_TABS.includes(nextTab)) {
        const hashTab = window.location.hash.replace(/^#\/?/, '').trim() as Tab;
        if (VALID_TABS.includes(hashTab)) nextTab = hashTab;
        else if (new URLSearchParams(window.location.search).get('meeting')) nextTab = 'meetings';
        else nextTab = 'dashboard';
      }
      tabRef.current = nextTab;
      setTab(nextTab);

      if (typeof state?.idx === 'number') {
        historyIdxRef.current = state.idx;
        setHistoryIdx(state.idx);
      } else {
        historyIdxRef.current = Math.max(0, historyIdxRef.current - 1);
        setHistoryIdx(historyIdxRef.current);
      }

      if (nextTab === 'reports') {
        if (state?.reportId) {
          const found = reportsRef.current.find((r) => r.interview_id === state.reportId) ?? null;
          if (found) setSelectedReport(found);
        } else if (state?.reportId === null) {
          setSelectedReport(null);
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [meetingTargetCode]);

  const navigateTab = useCallback(
    (nextTab: Tab, options?: { report?: InterviewReport | null }) => {
      const hasReportChange =
        options?.report !== undefined &&
        nextTab === 'reports' &&
        (options.report?.interview_id ?? null) !== (selectedReport?.interview_id ?? null);

      if (nextTab === tabRef.current && !hasReportChange) {
        return;
      }

      if (options?.report !== undefined) {
        setSelectedReport(options.report);
      }
      tabRef.current = nextTab;
      setTab(nextTab);

      const curIdx =
        typeof window.history.state?.idx === 'number'
          ? Math.max(historyIdxRef.current, window.history.state.idx)
          : historyIdxRef.current;
      const nextIdx = curIdx + 1;
      historyIdxRef.current = nextIdx;
      setHistoryIdx(nextIdx);

      const url = new URL(window.location.href);
      if (nextTab !== 'meetings') {
        url.searchParams.delete('meeting');
      }
      url.hash = `#${nextTab}`;
      window.history.pushState(
        {
          tab: nextTab,
          reportId: options?.report?.interview_id ?? null,
          idx: nextIdx,
        },
        '',
        url.toString()
      );
    },
    [selectedReport?.interview_id]
  );

  const handleStepBack = useCallback(() => {
    if (historyIdxRef.current > 0) {
      window.history.back();
    } else if (tabRef.current !== 'dashboard') {
      navigateTab('dashboard');
    }
  }, [navigateTab]);

  const handleQuickInterview = async (
    role = 'Full Stack Engineer',
    interviewType: InterviewType = 'technical'
  ) => {
    const safeRole = typeof role === 'string' && role.trim() ? role : 'Full Stack Engineer';
    const safeType: InterviewType =
      typeof interviewType === 'string' && interviewType.trim() ? interviewType : 'technical';
    const iv = await apiClient.createInterview({
      mode: 'mock',
      interview_type: safeType,
      role: safeRole,
      company: 'Chakra Tech',
      difficulty: 'medium',
      experience_level: 'mid',
      resume_id: resumes[0]?.id || null,
      jd_id: jds[0]?.id || null,
      recording_consent: true,
    });
    selectActiveInterview(iv);
    await refreshAll();
    navigateTab('voice-room');
  };

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Home', icon: <Home className="h-3.5 w-3.5" /> },
    { id: 'setup', label: 'Setup', icon: <PlusCircle className="h-3.5 w-3.5" /> },
    { id: 'documents', label: 'Resume & JD', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'voice-room', label: 'Voice Room', icon: <Mic className="h-3.5 w-3.5" /> },
    { id: 'meetings', label: 'Meetings', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className={`flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] ${
        tab === 'voice-room' || tab === 'meetings' ? 'h-dvh overflow-hidden' : 'min-h-dvh'
      }`}
    >
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex shrink-0 items-center gap-2">
            {(historyIdx > 0 || tab !== 'dashboard') && (
              <button
                type="button"
                onClick={handleStepBack}
                title="Go Back One Step"
                aria-label="Go back one step"
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTab('dashboard')}
              className="flex shrink-0 items-center gap-2 text-left"
            >
              <ChakraLogo size={24} />
              <span className="text-base font-bold tracking-tight text-slate-950 dark:text-white">
                Chakra<span className="font-normal text-slate-500">AI</span>
              </span>
              <span className="inline-block h-3 w-2.5 rounded-[2px] bg-[#16A34A]" aria-hidden="true" />
            </button>
          </div>

          <nav className="flex items-center gap-0.5 overflow-x-auto">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => navigateTab(n.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
                  tab === n.id
                    ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white'
                }`}
              >
                {n.icon}
                <span>{n.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <ScheduleAlarmManager
              onJoinMeetingCode={(code) => {
                setMeetingTargetCode(code);
                navigateTab('meetings');
              }}
              onOpenInterviewId={async (ivId) => {
                const found = interviews.find((i) => i.id === ivId);
                if (found) {
                  selectActiveInterview(found);
                  navigateTab('voice-room');
                  return;
                }
                const fetched = await apiClient.getInterview(ivId).catch(() => null);
                if (fetched?.interview) {
                  selectActiveInterview(fetched.interview);
                  await refreshAll();
                  navigateTab('voice-room');
                }
              }}
            />
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title="Toggle Light / Dark Theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            {currentUser ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white pl-2.5 pr-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#245BDB] text-[10px] font-bold text-white">
                  {(currentUser.name || 'U').slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[90px] truncate font-semibold text-slate-800 sm:inline dark:text-slate-200">
                  {currentUser.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    apiClient.logout();
                    setCurrentUser(null);
                    selectActiveInterview(null);
                    refreshAll();
                  }}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-full p-1 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  navigateTab('auth');
                }}
                className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-2xs transition hover:border-[#245BDB] hover:text-[#245BDB] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleQuickInterview()}
              className="hidden whitespace-nowrap rounded-full bg-[#0B0F17] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#245BDB] sm:inline-flex dark:bg-white dark:text-slate-950 dark:hover:bg-sky-200"
            >
              Try Chakra
            </button>
          </div>
        </div>
      </header>

      <main className={tab === 'voice-room' || tab === 'meetings' ? 'min-h-0 flex-1 overflow-hidden' : 'flex-1'}>
        {tab === 'dashboard' && (
          <DashboardView
            interviews={interviews}
            reports={reports}
            currentUser={currentUser}
            onOpenAuth={(m = 'login') => {
              setAuthMode(m);
              navigateTab('auth');
            }}
            onStartNew={() => navigateTab('setup')}
            onQuickStartRole={(role, type) => handleQuickInterview(role, type)}
            onGoDocuments={() => navigateTab('documents')}
            onOpenInterview={(iv) => {
              selectActiveInterview(iv);
              navigateTab('voice-room');
            }}
            onViewReport={(r) => {
              navigateTab('reports', { report: r });
            }}
          />
        )}
        {tab === 'auth' && (
          <AuthView
            initialMode={authMode}
            onAuthenticated={async (user) => {
              setCurrentUser(user);
              selectActiveInterview(null);
              await refreshAll();
              navigateTab('dashboard');
            }}
            onContinueGuest={() => navigateTab('dashboard')}
          />
        )}
        {tab === 'setup' && (
          <InterviewSetupView
            resumes={resumes}
            jds={jds}
            onCreated={async (iv) => {
              selectActiveInterview(iv);
              await refreshAll();
              navigateTab('voice-room');
            }}
          />
        )}
        {tab === 'documents' && (
          <ResumeJdView
            resumes={resumes}
            jds={jds}
            onRefresh={refreshAll}
            onLaunchVoiceInterview={async ({ resumeId, jdId, role, company }) => {
              const iv = await apiClient.createInterview({
                mode: 'mock',
                interview_type: 'mixed',
                role: role || 'Full Stack Engineer',
                company: company || 'Chakra Tech',
                difficulty: 'medium',
                experience_level: 'mid',
                resume_id: resumeId || null,
                jd_id: jdId || null,
                recording_consent: true,
              });
              selectActiveInterview(iv);
              await refreshAll();
              navigateTab('voice-room');
            }}
          />
        )}
        {tab === 'voice-room' && (
          <VoiceRoomView
            activeInterview={activeInterview}
            settings={settings}
            serverKeys={serverKeys}
            onUpdateSettings={updateSettings}
            onCreateQuickInterview={() => handleQuickInterview()}
            onReportGenerated={async (rep) => {
              await refreshAll();
              navigateTab('reports', { report: rep });
            }}
          />
        )}
        {tab === 'meetings' && <MeetingRoomView initialMeetingCode={meetingTargetCode} />}
        {tab === 'reports' && (
          <ReportAnalyticsView
            reports={reports}
            selectedReport={selectedReport}
            onSelectReport={(r) => navigateTab('reports', { report: r })}
            onReportUpdated={(updated) => {
              setSelectedReport(updated);
              setReports((prev) =>
                prev.map((r) => (r.interview_id === updated.interview_id ? updated : r))
              );
            }}
          />
        )}
        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdate={updateSettings}
            palette={palette}
            onChangePalette={setPalette}
          />
        )}
      </main>
    </div>
  );
}

export default App;
