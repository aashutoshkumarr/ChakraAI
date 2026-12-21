import type {
  CandidateProfile,
  EvaluationCriterion,
  InterviewRecord,
  InterviewReport,
  JobDescriptionRecord,
  JobSearchResponse,
  ResumeInterviewerQuestion,
  ResumeInterviewerStartResponse,
  ResumeInterviewerTurnResponse,
  ResumeRecord,
  ResumeUpdateAdvice,
  TranscriptMessage,
} from '../types/interview';

const TOKEN_KEY = 'chakra-jwt-token';
const USER_KEY = 'chakra-auth-user';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role?: string;
}

export interface AuthResponse {
  access_token: string;
  user: AuthUser;
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem(TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const apiClient = {
  getStoredToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },

  getStoredUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  },

  setAuthSession(res: AuthResponse) {
    localStorage.setItem(TOKEN_KEY, res.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    if (res.user?.name) {
      localStorage.setItem('chakra-meeting-name', res.user.name);
    }
  },

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },

  async register(name: string, email: string, password: string): Promise<AuthResponse> {
    const res = await request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    apiClient.setAuthSession(res);
    return res;
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    apiClient.setAuthSession(res);
    return res;
  },

  getMe() {
    return request<{ user: AuthUser; preferences: Record<string, unknown> }>('/api/v1/auth/me');
  },

  getHealth() {
    return request<{ ok: boolean; app: string; serverKeys: { gemini: boolean; openai: boolean } }>(
      '/api/v1/health'
    );
  },

  listResumes() {
    return request<ResumeRecord[]>('/api/v1/documents/resumes');
  },

  uploadResumeFile(file: File) {
    const form = new FormData();
    form.append('file', file);
    return request<ResumeRecord>('/api/v1/documents/resumes/upload', { method: 'POST', body: form });
  },

  createResumeText(filename: string, text: string) {
    return request<ResumeRecord>('/api/v1/documents/resumes/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, text }),
    });
  },

  listJds() {
    return request<JobDescriptionRecord[]>('/api/v1/documents/jds');
  },

  createJd(title: string, company: string, text: string) {
    return request<JobDescriptionRecord>('/api/v1/documents/jds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, company, text }),
    });
  },

  matchProfile(resume_id: string | null, jd_id: string | null, role: string) {
    return request<CandidateProfile>('/api/v1/documents/match-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume_id, jd_id, role }),
    });
  },

  suggestResumeUpdates(payload: {
    resume_id: string | null;
    jd_id: string | null;
    resume_text?: string;
    jd_text?: string;
    role?: string;
    company?: string;
  }) {
    return request<ResumeUpdateAdvice>('/api/v1/documents/resume-updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  searchJobs(payload: {
    resume_id: string | null;
    resume_text?: string;
    role_query?: string;
    location?: string;
  }) {
    return request<JobSearchResponse>('/api/v1/documents/search-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  startResumeInterviewer(payload: {
    resume_id: string | null;
    jd_id: string | null;
    resume_text?: string;
    jd_text?: string;
    role?: string;
    company?: string;
  }) {
    return request<ResumeInterviewerStartResponse>('/api/v1/documents/resume-interviewer/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  submitResumeInterviewerTurn(payload: {
    resume_id: string | null;
    jd_id: string | null;
    resume_text?: string;
    jd_text?: string;
    role?: string;
    questions: ResumeInterviewerQuestion[];
    current_question_id: string | null;
    history: { role: string; content: string }[];
    candidate_answer: string;
  }) {
    return request<ResumeInterviewerTurnResponse>('/api/v1/documents/resume-interviewer/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  listInterviews() {
    return request<InterviewRecord[]>('/api/v1/interviews');
  },

  createInterview(payload: {
    mode: string;
    interview_type: string;
    role: string;
    company: string;
    difficulty: string;
    experience_level: string;
    resume_id: string | null;
    jd_id: string | null;
    recording_consent: boolean;
    evaluation_criteria?: EvaluationCriterion[];
  }) {
    return request<InterviewRecord>('/api/v1/interviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  recalculateReport(interviewId: string, evaluation_criteria: EvaluationCriterion[]) {
    return request<{ interview_id: string; report: InterviewReport }>(
      `/api/v1/interviews/${interviewId}/evaluate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evaluation_criteria }),
      }
    );
  },

  getInterview(interviewId: string) {
    return request<{
      interview: InterviewRecord;
      messages: TranscriptMessage[];
      report: InterviewReport | null;
    }>(`/api/v1/interviews/${interviewId}`);
  },

  finishInterview(interviewId: string) {
    return request<{ interview_id: string; state: string; report: InterviewReport }>(
      `/api/v1/interviews/${interviewId}/finish`,
      { method: 'POST' }
    );
  },

  listReports() {
    return request<InterviewReport[]>('/api/v1/reports');
  },
};
