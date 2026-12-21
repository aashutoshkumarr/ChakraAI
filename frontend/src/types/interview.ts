export type InterviewState =
  | 'CREATED'
  | 'INITIALIZING'
  | 'READY'
  | 'AI_SPEAKING'
  | 'LISTENING'
  | 'PROCESSING'
  | 'AI_RESPONDING'
  | 'COMPLETED'
  | 'EVALUATING'
  | 'REPORT_GENERATED'
  | 'PAUSED'
  | 'INTERRUPTED'
  | 'RECONNECTING'
  | 'FAILED'
  | 'CANCELLED';

export type InterviewMode = 'mock' | 'live';
export type InterviewType = 'technical' | 'system_design' | 'behavioral' | 'mixed';

export interface EvaluationCriterion {
  id: string;
  label: string;
  weight: number;
  enabled: boolean;
  description?: string;
  keywords?: string[];
  is_custom?: boolean;
}

export interface EvaluatedCriterionResult {
  id: string;
  label: string;
  weight: number;
  normalized_pct: number;
  enabled: boolean;
  score: number;
  weighted_contribution: number;
  description?: string;
  keywords?: string[];
  is_custom?: boolean;
}

export interface TurnEvaluationEvidence {
  turn_id: number;
  topic: string;
  question: string;
  candidate_answer: string;
  word_count: number;
  turn_score: number;
  technical_accuracy: number;
  communication: number;
  problem_solving: number;
  answer_relevance: number;
  completeness: number;
  matched_concepts: string[];
  metrics_cited: string[];
  misconception?: string | null;
  verdict: string;
  note: string;
}

export interface CriteriaBreakdown {
  criteria?: EvaluatedCriterionResult[];
  all_criteria?: EvaluationCriterion[];
  turn_evidence?: TurnEvaluationEvidence[];
  total_weight?: number;
}

export interface CandidateProfile {
  role: string;
  company: string;
  matching_skills: string[];
  missing_or_unverified_skills: string[];
  additional_resume_skills: string[];
  relevant_projects: string[];
  focus_topics: string[];
  years_experience?: number | null;
  evaluation_criteria?: EvaluationCriterion[];
}

export interface InterviewRecord {
  id: string;
  title: string;
  mode: InterviewMode;
  interview_type: InterviewType;
  role: string;
  company: string;
  difficulty: string;
  experience_level: string;
  resume_id?: string | null;
  jd_id?: string | null;
  candidate_profile: CandidateProfile;
  state: InterviewState;
  recording_consent: boolean;
  created_at: string;
  completed_at?: string | null;
}

export interface TranscriptMessage {
  id: string;
  turn_id: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  intent?: string | null;
  latency_ms?: number | null;
  created_at: string;
}

export interface InterviewReport {
  interview_id?: string;
  title?: string;
  role?: string;
  company?: string;
  mode?: string;
  created_at?: string;
  overall_score: number;
  technical_accuracy: number;
  communication: number;
  problem_solving: number;
  answer_relevance: number;
  completeness: number;
  confidence_notes: string;
  strengths: string[];
  improvements: string[];
  summary: string;
  criteria_breakdown?: CriteriaBreakdown;
}

export interface ResumeRecord {
  id: string;
  filename: string;
  extracted_data: {
    skills: string[];
    years_experience?: number | null;
    projects: string[];
    experience?: string[];
    qualifications?: string[];
    certifications?: string[];
    summary: string;
  };
  created_at: string;
}

export interface JobDescriptionRecord {
  id: string;
  title: string;
  company: string;
  extracted_data: {
    title: string;
    company: string;
    required_skills: string[];
    min_years?: number | null;
    responsibilities: string[];
  };
  created_at: string;
}

export interface VoiceSettings {
  sensitivity: number;
  micGain: number;
  silenceTimeoutMs: number;
  voiceBandpass: boolean;
  bargeInEnabled: boolean;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  deviceId: string;
  cameraDeviceId: string;
  lang: string;
  voiceURI: string;
  rate: number;
  pitch: number;
  ttsMuted: boolean;
  pttMode: boolean;
  provider: 'auto' | 'built-in' | 'openai' | 'gemini';
  model: string;
  apiKey: string;
  baseUrl: string;
}

export interface VoiceTelemetry {
  dbfs: number;
  noiseFloorDb: number;
  triggerDb: number;
  normalizedLevel: number;
  isSpeaking: boolean;
}

export interface RecordingClip {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  durationText: string;
  createdAt: string;
  filename: string;
  hadScreen: boolean;
  hadCamera: boolean;
}

export interface ResumeUpdateItem {
  priority: 'high' | 'medium' | 'low' | string;
  section: string;
  title: string;
  reason: string;
  suggestion: string;
}

export interface ResumeUpdateAdvice {
  profile: CandidateProfile;
  ats_score: number;
  improved_summary: string;
  updates: ResumeUpdateItem[];
  suggested_bullets: string[];
  provider: string;
}

export interface JobMatchItem {
  id: string;
  title: string;
  company: string;
  location: string;
  job_type: string;
  salary: string;
  source: string;
  apply_url: string;
  match_score: number;
  matched_skills: string[];
  missing_skills: string[];
  why_fit: string;
  published_at: string;
}

export interface JobSearchResponse {
  inferred_role: string;
  query_used: string;
  detected_skills: string[];
  live_sources: string[];
  jobs: JobMatchItem[];
  job_boards: { name: string; url: string }[];
}

export interface ResumeInterviewerQuestion {
  id: string;
  category: string;
  source_context: string;
  question: string;
  what_good_looks_for: string;
}

export interface ResumeInterviewerStartResponse {
  role: string;
  company: string;
  profile: CandidateProfile;
  extracted_highlights: {
    skills: string[];
    projects: string[];
    experience: string[];
    qualifications: string[];
    certifications: string[];
    years_experience?: number | null;
  };
  questions: ResumeInterviewerQuestion[];
  opening_message: string;
}

export interface ResumeInterviewerTurnResponse {
  reply: string;
  feedback: string;
  turn_score: number;
  next_question_id: string;
  active_category: string;
  provider: string;
}
