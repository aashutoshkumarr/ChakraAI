export interface MeetingSummary {
  code: string;
  title: string;
  host_id: string;
  max_participants: number;
  participant_count: number;
  real_participant_count: number;
  locked: boolean;
  spotlight_id?: string | null;
  created_at: number;
}

export interface MeetingParticipant {
  id: string;
  name: string;
  role: 'host' | 'participant' | string;
  muted: boolean;
  camera_on: boolean;
  screen_sharing: boolean;
  hand_raised: boolean;
  speaking: boolean;
  audio_level: number;
  joined_at: number;
}

export interface MeetingChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  role: string;
  text: string;
  timestamp: number;
  is_ai?: boolean;
}

export interface MeetingPollOption {
  id: string;
  text: string;
  votes: number;
}

export interface MeetingPoll {
  id: string;
  question: string;
  created_by: string;
  closed: boolean;
  total_votes: number;
  options: MeetingPollOption[];
}

export interface MeetingCaption {
  id: string;
  sender_id: string;
  sender_name: string;
  text: string;
  is_final: boolean;
  timestamp: number;
}

export interface PrivateAiReply {
  id: string;
  prompt: string;
  answer: string;
  timestamp: number;
}

export interface MeetingRoomState extends MeetingSummary {
  participants: MeetingParticipant[];
  chat_messages: MeetingChatMessage[];
  transcript_lines?: MeetingCaption[];
  polls: MeetingPoll[];
  shared_notes: string;
  ai_notes_enabled?: boolean;
  ai_notes_language?: string;
  ai_notes_content?: string;
}

export interface FloatingReaction {
  id: string;
  sender_name: string;
  emoji: string;
}
