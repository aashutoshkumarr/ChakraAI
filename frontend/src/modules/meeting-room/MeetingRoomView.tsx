import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowUp,
  BarChart2,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Eye,
  FileText,
  Globe,
  Hand,
  Languages,
  LayoutGrid,
  Link2,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MoreHorizontal,
  MoreVertical,
  NotebookPen,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Video,
  VideoOff,
  VolumeX,
  X,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { ChakraLogo } from '../../components/ChakraLogo';
import { meetingApi, MeetingWsClient } from '../../services/meetingClient';
import { addScheduledAlarm, formatLeadLabel } from '../../services/alarmService';
import { cleanAiText } from '../../utils/textClean';
import type {
  FloatingReaction,
  MeetingCaption,
  MeetingChatMessage,
  MeetingParticipant,
  MeetingPoll,
  MeetingRoomState,
  PrivateAiReply,
} from '../../types/meeting';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};
const MAX_WEBRTC_PEERS = 12;
const REACTIONS = ['👍', '👏', '❤️', '🎉', '😂', '🔥'];
const MEETING_LANGUAGES = [
  { label: 'English', bcp47: 'en-US' },
  { label: 'Hindi', bcp47: 'hi-IN' },
  { label: 'Hinglish', bcp47: 'en-IN' },
  { label: 'Spanish', bcp47: 'es-ES' },
  { label: 'French', bcp47: 'fr-FR' },
];
const AVATAR_TONES = [
  'from-blue-600 to-indigo-700',
  'from-emerald-600 to-teal-700',
  'from-violet-600 to-purple-700',
  'from-sky-500 to-blue-700',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-700',
];

const MEETING_TITLE_PRESETS = [
  'Team Standup',
  'Panel Interview',
  'Design Review',
  'All-Hands Town Hall',
];

function parseJoinCodeInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('meeting=')) {
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://x/${trimmed.replace(/^\?/, '?')}`);
      const code = parsed.searchParams.get('meeting');
      if (code) return code.trim().toLowerCase();
    } catch {
      const m = trimmed.match(/meeting=([a-z0-9-]+)/i);
      if (m) return m[1].toLowerCase();
    }
  }
  return trimmed.toLowerCase();
}

const MEETING_NOTE_TEMPLATES = [
  { label: '+ Agenda', text: '\n## Agenda\n- ' },
  { label: '+ Decisions', text: '\n## Key Decisions\n- ' },
  { label: '+ Action Items', text: '\n## Action Items\n- [ ] Owner: Task\n' },
  { label: '+ Follow-ups', text: '\n## Follow-ups\n- ' },
];

type DrawerTab = 'ai-notes' | 'people' | 'chat' | 'polls' | null;
type NotesViewMode = 'scratchpad' | 'ai';
type LayoutMode = 'gallery' | 'speaker';
type RosterFilter = 'all' | 'hands' | 'unmuted';

function getAvatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function exportMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const LiveVideo: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  contain?: boolean;
}> = ({ stream, muted = false, mirror = false, contain = false }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full ${contain ? 'object-contain' : 'object-cover'} ${mirror ? '-scale-x-100' : ''}`}
    />
  );
};

const ParticipantTile: React.FC<{
  participant: MeetingParticipant;
  isSelf: boolean;
  stream: MediaStream | null;
  isPinned: boolean;
  large?: boolean;
  onTogglePin: (id: string) => void;
}> = ({ participant, isSelf, stream, isPinned, large = false, onTogglePin }) => {
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled));

  return (
    <div
      className={`group relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border bg-[#202124] transition ${
        participant.speaking
          ? 'border-[#8AB4F8] ring-2 ring-[#8AB4F8]/55'
          : isPinned
            ? 'border-[#A8C7FA] ring-2 ring-[#A8C7FA]/40'
            : 'border-white/5 hover:border-white/15'
      }`}
    >
      {hasVideo ? (
        <LiveVideo stream={stream} muted={isSelf} mirror={isSelf && !participant.screen_sharing} />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div
            className={`flex items-center justify-center rounded-full bg-gradient-to-br ${getAvatarTone(
              participant.name
            )} font-semibold text-white shadow-lg ${
              large ? 'h-24 w-24 text-2xl' : 'h-14 w-14 text-base'
            } ${participant.speaking ? 'ring-4 ring-[#8AB4F8]/40' : ''}`}
          >
            {getInitials(participant.name)}
          </div>
          {participant.camera_on && (
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
              Cam On
            </span>
          )}
        </div>
      )}

      <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {participant.hand_raised && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FDD663] px-2 py-0.5 text-[11px] font-semibold text-[#202124] shadow">
              ✋ Hand
            </span>
          )}
          {participant.screen_sharing && (
            <span className="rounded-full bg-[#8AB4F8] px-2 py-0.5 text-[10px] font-semibold text-[#062E6F]">
              Presenting
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onTogglePin(participant.id)}
          title={isPinned ? 'Unpin from stage' : 'Pin to stage'}
          className={`rounded-full bg-black/55 p-1.5 text-slate-200 backdrop-blur transition hover:bg-black/80 ${
            isPinned ? 'opacity-100 text-[#A8C7FA]' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2">
        <div className="inline-flex max-w-[82%] items-center gap-1.5 truncate rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
          {participant.role === 'host' && <Crown className="h-3 w-3 shrink-0 text-[#FDD663]" />}
          <span className="truncate">
            {participant.name}
            {isSelf ? ' (You)' : ''}
          </span>
        </div>

        <span
          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full backdrop-blur ${
            participant.muted ? 'bg-[#EA4335]/90 text-white' : 'bg-[#34A853]/90 text-white'
          }`}
        >
          {participant.muted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
        </span>
      </div>
    </div>
  );
};

interface Props {
  initialMeetingCode?: string | null;
}

export const MeetingRoomView: React.FC<Props> = ({ initialMeetingCode }) => {
  const clientIdRef = useRef<string>(
    sessionStorage.getItem('chakra-meeting-client-id') ||
      (() => {
        const id = `usr-${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('chakra-meeting-client-id', id);
        return id;
      })()
  );

  // Lobby state
  const [phase, setPhase] = useState<'lobby' | 'room'>('lobby');
  const [displayName, setDisplayName] = useState(
    () => localStorage.getItem('chakra-meeting-name') || 'Ashu'
  );
  const [newTitle, setNewTitle] = useState('Chakra All-Hands Meeting');
  const [joinCode, setJoinCode] = useState(initialMeetingCode || '');
  const [capacity, setCapacity] = useState(250);
  const [scheduledLink, setScheduledLink] = useState<{ code: string; url: string; title: string } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  // Schedule Meeting & Pre-Meeting Alarm Timer
  const [showScheduleAlarm, setShowScheduleAlarm] = useState(false);
  const [meetingDateTime, setMeetingDateTime] = useState<string>(() => {
    const d = new Date(Date.now() + 10 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [meetingAlarmLeadSec, setMeetingAlarmLeadSec] = useState<number>(300);
  const [meetingCustomLeadMins, setMeetingCustomLeadMins] = useState<number>(5);
  const [alarmConfirmText, setAlarmConfirmText] = useState<string | null>(null);

  // Media state
  const [micMuted, setMicMuted] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [camMirrored, setCamMirrored] = useState(true);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [localCamStream, setLocalCamStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);

  // Room & clean Google Meet layout state
  const [roomState, setRoomState] = useState<MeetingRoomState | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('chat');
  const [notesMode, setNotesMode] = useState<NotesViewMode>('scratchpad');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('gallery');
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [unreadChat, setUnreadChat] = useState(0);

  // Popovers inside clean bottom dock
  const [openPopover, setOpenPopover] = useState<'mic' | 'cam' | 'emoji' | 'more' | null>(null);

  // Live Captions & Google Meet-style AI Notes
  const [captionsOn, setCaptionsOn] = useState(false);
  const [liveCaptions, setLiveCaptions] = useState<MeetingCaption[]>([]);
  const [manualCaptionText, setManualCaptionText] = useState('');
  const [aiLanguage, setAiLanguage] = useState('English');
  const [alsoTranscribe, setAlsoTranscribe] = useState(true);
  const [includeActionItems, setIncludeActionItems] = useState(true);
  const [showMoreAiSettings, setShowMoreAiSettings] = useState(false);
  const [aiGeneratingNotes, setAiGeneratingNotes] = useState(false);

  // Private "Ask Chakra · Only you" bottom-left assistant
  const [privatePrompt, setPrivatePrompt] = useState('');
  const [privateReplies, setPrivateReplies] = useState<PrivateAiReply[]>([]);
  const [askingPrivateAi, setAskingPrivateAi] = useState(false);
  const [showPrivateCard, setShowPrivateCard] = useState(false);

  // People, Chat, Polls
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [chatText, setChatText] = useState('');
  const [askingChatAi, setAskingChatAi] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Yes\nNo\nNeed more context');
  const [showPollForm, setShowPollForm] = useState(false);
  const [myVotes, setMyVotes] = useState<Record<string, string>>({});

  // Refs
  const wsRef = useRef<MeetingWsClient | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localCamRef = useRef<MediaStream | null>(null);
  const localScreenRef = useRef<MediaStream | null>(null);
  const micMutedRef = useRef(micMuted);
  const camOnRef = useRef(camOn);
  const drawerRef = useRef(drawerTab);
  const phaseRef = useRef(phase);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    camOnRef.current = camOn;
  }, [camOn]);
  useEffect(() => {
    drawerRef.current = drawerTab;
    if (drawerTab === 'chat') setUnreadChat(0);
  }, [drawerTab]);
  useEffect(() => {
    if (initialMeetingCode) setJoinCode(initialMeetingCode);
  }, [initialMeetingCode]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    if (phase !== 'room') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (drawerTab === 'chat') chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomState?.chat_messages.length, drawerTab]);

  // Web Speech API live captions when Captions (CC) are ON and mic is unmuted
  useEffect(() => {
    if (phase !== 'room' || !captionsOn || micMuted) return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    const langObj = MEETING_LANGUAGES.find((l) => l.label === aiLanguage);
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = langObj?.bcp47 || 'en-US';
    let stopped = false;

    rec.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = (res[0]?.transcript || '').trim();
        if (!text) continue;
        wsRef.current?.send('caption.send', { text, is_final: Boolean(res.isFinal) });
      }
    };

    rec.onend = () => {
      if (!stopped) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    try {
      rec.start();
    } catch {
      // Ignore permission race
    }

    return () => {
      stopped = true;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    };
  }, [phase, captionsOn, micMuted, aiLanguage]);

  const closeAllMediaAndSockets = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    setRemoteStreams({});
    localCamRef.current?.getTracks().forEach((t) => t.stop());
    localCamRef.current = null;
    setLocalCamStream(null);
    localScreenRef.current?.getTracks().forEach((t) => t.stop());
    localScreenRef.current = null;
    setLocalScreenStream(null);
    setCamOn(false);
    setScreenOn(false);
    setMicMuted(true);
    setHandRaised(false);
    setCaptionsOn(false);
    setOpenPopover(null);
  }, []);

  useEffect(() => () => closeAllMediaAndSockets(), [closeAllMediaAndSockets]);

  // Browser Back inside an active meeting exits the call back to Meetings Lobby first
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (phaseRef.current !== 'room') return;
      const stateCode = (event.state as { meetingCode?: string | null } | null)?.meetingCode;
      const urlCode = new URLSearchParams(window.location.search).get('meeting');
      if (!stateCode && !urlCode) {
        closeAllMediaAndSockets();
        setRoomState(null);
        setLiveCaptions([]);
        setPrivateReplies([]);
        setShowPrivateCard(false);
        setPhase('lobby');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [closeAllMediaAndSockets]);

  // Local audio level meter
  useEffect(() => {
    if (!localCamStream || micMuted) {
      setLocalAudioLevel(0);
      return;
    }
    const audioTracks = localCamStream.getAudioTracks();
    if (audioTracks.length === 0) return;

    let rafId = 0;
    let lastEmit = 0;
    let wasSpeaking = false;
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(new MediaStream(audioTracks));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) sum += data[i];
      const level = Math.min(1, sum / (data.length * 110));
      setLocalAudioLevel(level);
      const speaking = level > 0.14;
      const now = performance.now();
      if (phase === 'room' && (speaking !== wasSpeaking || (speaking && now - lastEmit > 600))) {
        wasSpeaking = speaking;
        lastEmit = now;
        wsRef.current?.send('participant.media', { speaking, audio_level: level });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ctx.close().catch(() => {});
    };
  }, [localCamStream, micMuted, phase]);

  const syncTracksToPeers = useCallback((stream: MediaStream | null) => {
    if (!stream) return;
    peersRef.current.forEach((pc) => {
      const senders = pc.getSenders();
      stream.getTracks().forEach((track) => {
        const existing = senders.find((s) => s.track?.kind === track.kind);
        if (existing) {
          existing.replaceTrack(track).catch(() => {});
        } else {
          pc.addTrack(track, stream);
        }
      });
    });
  }, []);

  const ensureLocalMedia = useCallback(
    async (wantAudio: boolean, wantVideo: boolean) => {
      try {
        const current = localCamRef.current;
        const needNewAudio = wantAudio && (!current || current.getAudioTracks().length === 0);
        const needNewVideo = wantVideo && (!current || current.getVideoTracks().length === 0);
        if (needNewAudio || needNewVideo) {
          const fresh = await navigator.mediaDevices.getUserMedia({
            audio: wantAudio
              ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
              : false,
            video: wantVideo ? { width: { ideal: 640 }, height: { ideal: 360 } } : false,
          });
          const merged = new MediaStream();
          current?.getTracks().forEach((t) => {
            if ((t.kind === 'audio' && !fresh.getAudioTracks().length) || (t.kind === 'video' && !fresh.getVideoTracks().length)) {
              merged.addTrack(t);
            } else {
              t.stop();
            }
          });
          fresh.getTracks().forEach((t) => merged.addTrack(t));
          localCamRef.current = merged;
          setLocalCamStream(merged);
          syncTracksToPeers(merged);
        }
        const stream = localCamRef.current;
        if (stream) {
          stream.getAudioTracks().forEach((t) => {
            t.enabled = wantAudio;
          });
          stream.getVideoTracks().forEach((t) => {
            t.enabled = wantVideo;
          });
        }
        return true;
      } catch (err: any) {
        notify(err?.message || 'Camera or Microphone permission denied');
        return false;
      }
    },
    [notify, syncTracksToPeers]
  );

  const getOrCreatePeer = useCallback((peerId: string): RTCPeerConnection | null => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;
    if (peersRef.current.size >= MAX_WEBRTC_PEERS) return null;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    peersRef.current.set(peerId, pc);

    const activeStream = localScreenRef.current || localCamRef.current;
    if (activeStream) {
      activeStream.getTracks().forEach((track) => pc.addTrack(track, activeStream));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) wsRef.current?.send('webrtc.ice', { to_id: peerId, candidate: e.candidate });
    };
    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (stream) setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        peersRef.current.delete(peerId);
      }
    };
    return pc;
  }, []);

  const connectToRoom = useCallback(
    (code: string, preferredRole: 'host' | 'participant') => {
      const selfId = clientIdRef.current;
      const cleanName = displayName.trim() || 'Guest';
      localStorage.setItem('chakra-meeting-name', cleanName);

      const client = new MeetingWsClient();
      wsRef.current = client;

      client.connect(
        code,
        {
          participantId: selfId,
          name: cleanName,
          role: preferredRole,
          muted: micMutedRef.current,
          cameraOn: camOnRef.current,
        },
        {
          onEvent: async ({ type, payload }) => {
            if (type === 'meeting.error') {
              setLobbyError(payload.message || 'Could not join meeting');
              setJoining(false);
              setPhase('lobby');
              return;
            }

            if (type === 'meeting.state') {
              const room: MeetingRoomState = payload.room;
              setRoomState(room);
              setLiveCaptions((room.transcript_lines || []).slice(-4));
              if (room.ai_notes_language) setAiLanguage(room.ai_notes_language);
              setPhase('room');
              setJoining(false);
              setLobbyError(null);
              const url = new URL(window.location.href);
              url.searchParams.set('meeting', room.code);
              url.hash = '#meetings';
              const curState = (window.history.state || {}) as {
                tab?: string;
                meetingCode?: string | null;
                idx?: number;
              };
              if (curState.meetingCode !== room.code) {
                const nextIdx = (typeof curState.idx === 'number' ? curState.idx : 0) + 1;
                window.history.pushState(
                  { tab: 'meetings', meetingCode: room.code, idx: nextIdx },
                  '',
                  url.toString()
                );
              }

              const realPeers = room.participants.filter((p) => p.id !== selfId);
              for (const peer of realPeers.slice(0, MAX_WEBRTC_PEERS)) {
                if (selfId < peer.id) {
                  const pc = getOrCreatePeer(peer.id);
                  if (pc) {
                    const offer = await pc.createOffer();
                    await pc.setLocalDescription(offer);
                    wsRef.current?.send('webrtc.offer', { to_id: peer.id, sdp: offer });
                  }
                }
              }
            } else if (type === 'participant.joined') {
              const joined: MeetingParticipant = payload.participant;
              setRoomState((prev) =>
                prev
                  ? {
                      ...prev,
                      participants: prev.participants.some((p) => p.id === joined.id)
                        ? prev.participants
                        : [...prev.participants, joined],
                    }
                  : prev
              );
              if (joined.id !== selfId && selfId < joined.id) {
                const pc = getOrCreatePeer(joined.id);
                if (pc) {
                  const offer = await pc.createOffer();
                  await pc.setLocalDescription(offer);
                  wsRef.current?.send('webrtc.offer', { to_id: joined.id, sdp: offer });
                }
              }
            } else if (type === 'participant.updated') {
              const updated: MeetingParticipant = payload.participant;
              setRoomState((prev) =>
                prev
                  ? {
                      ...prev,
                      participants: prev.participants.map((p) => (p.id === updated.id ? updated : p)),
                    }
                  : prev
              );
            } else if (type === 'participant.left') {
              const goneId: string = payload.participant_id;
              peersRef.current.get(goneId)?.close();
              peersRef.current.delete(goneId);
              setRemoteStreams((prev) => {
                const next = { ...prev };
                delete next[goneId];
                return next;
              });
              setRoomState((prev) =>
                prev
                  ? {
                      ...prev,
                      host_id: payload.host_id ?? prev.host_id,
                      participants: prev.participants.filter((p) => p.id !== goneId),
                    }
                  : prev
              );
            } else if (type === 'meeting.roster_sync' || type === 'meeting.host_action') {
              const list: MeetingParticipant[] = payload.participants || [];
              setRoomState((prev) => (prev ? { ...prev, participants: list } : prev));
              if (payload.action === 'mute_all') {
                setMicMuted(true);
                localCamRef.current?.getAudioTracks().forEach((t) => {
                  t.enabled = false;
                });
                notify('Host muted all participants');
              } else if (payload.action === 'lower_all_hands') {
                setHandRaised(false);
              }
            } else if (type === 'meeting.force_mute') {
              setMicMuted(true);
              localCamRef.current?.getAudioTracks().forEach((t) => {
                t.enabled = false;
              });
              wsRef.current?.send('participant.media', { muted: true, speaking: false });
              notify(`Muted by ${payload.by || 'Host'}`);
            } else if (type === 'meeting.locked') {
              setRoomState((prev) => (prev ? { ...prev, locked: Boolean(payload.locked) } : prev));
            } else if (type === 'meeting.spotlight') {
              setRoomState((prev) =>
                prev ? { ...prev, spotlight_id: payload.spotlight_id || null } : prev
              );
            } else if (type === 'chat.message') {
              const msg: MeetingChatMessage = payload.message;
              setRoomState((prev) =>
                prev ? { ...prev, chat_messages: [...prev.chat_messages, msg] } : prev
              );
              if (drawerRef.current !== 'chat' && msg.sender_id !== selfId) {
                setUnreadChat((c) => c + 1);
              }
            } else if (type === 'caption.live') {
              const cap: MeetingCaption = payload.caption;
              setLiveCaptions((prev) => {
                const filtered = prev.filter(
                  (c) => !(c.sender_id === cap.sender_id && !c.is_final)
                );
                return [...filtered.slice(-3), cap];
              });
              if (cap.is_final) {
                setRoomState((prev) =>
                  prev
                    ? {
                        ...prev,
                        transcript_lines: [...(prev.transcript_lines || []).slice(-100), cap],
                      }
                    : prev
                );
              }
            } else if (type === 'ai.private_reply') {
              const item: PrivateAiReply = payload;
              setPrivateReplies((prev) => [...prev, item]);
              setAskingPrivateAi(false);
              setShowPrivateCard(true);
            } else if (type === 'notes.ai_updated') {
              setAiGeneratingNotes(false);
              setRoomState((prev) =>
                prev
                  ? {
                      ...prev,
                      ai_notes_enabled: Boolean(payload.enabled),
                      ai_notes_language: payload.language || prev.ai_notes_language,
                      ai_notes_content: payload.content ?? prev.ai_notes_content,
                    }
                  : prev
              );
            } else if (type === 'reaction') {
              const item: FloatingReaction = {
                id: payload.id,
                sender_name: payload.sender_name,
                emoji: payload.emoji,
              };
              setReactions((prev) => [...prev.slice(-8), item]);
              window.setTimeout(() => {
                setReactions((prev) => prev.filter((r) => r.id !== item.id));
              }, 2400);
            } else if (type === 'poll.updated') {
              const poll: MeetingPoll = payload.poll;
              setRoomState((prev) => {
                if (!prev) return prev;
                const exists = prev.polls.some((p) => p.id === poll.id);
                return {
                  ...prev,
                  polls: exists
                    ? prev.polls.map((p) => (p.id === poll.id ? poll : p))
                    : [poll, ...prev.polls],
                };
              });
            } else if (type === 'notes.updated') {
              setRoomState((prev) => (prev ? { ...prev, shared_notes: payload.notes ?? '' } : prev));
            } else if (type === 'webrtc.offer') {
              const pc = getOrCreatePeer(payload.from_id);
              if (pc && payload.sdp) {
                await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                wsRef.current?.send('webrtc.answer', { to_id: payload.from_id, sdp: answer });
              }
            } else if (type === 'webrtc.answer') {
              const pc = peersRef.current.get(payload.from_id);
              if (pc && payload.sdp) {
                await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
              }
            } else if (type === 'webrtc.ice') {
              const pc = peersRef.current.get(payload.from_id);
              if (pc && payload.candidate) {
                await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
              }
            }
          },
        }
      );
    },
    [displayName, getOrCreatePeer, notify]
  );

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setLobbyError(null);
    try {
      const created = await meetingApi.createMeeting({
        title: newTitle.trim() || 'Chakra Team Meeting',
        max_participants: capacity,
        host_id: clientIdRef.current,
      });
      connectToRoom(created.code, 'host');
    } catch (err: any) {
      setLobbyError(err?.message || 'Failed to create meeting');
      setJoining(false);
    }
  };

  const handleCreateForLater = async () => {
    setLobbyError(null);
    setAlarmConfirmText(null);
    try {
      const title = newTitle.trim() || 'Chakra Team Meeting';
      const created = await meetingApi.createMeeting({
        title,
        max_participants: capacity,
        host_id: clientIdRef.current,
      });
      const url = `${window.location.origin}/?meeting=${created.code}`;
      setScheduledLink({ code: created.code, url, title: created.title });
      setJoinCode(created.code);

      if (showScheduleAlarm) {
        const parsedMs = new Date(meetingDateTime).getTime();
        const startMs =
          Number.isFinite(parsedMs) && parsedMs > Date.now() ? parsedMs : Date.now() + 60 * 1000;
        const effectiveLeadSec =
          meetingAlarmLeadSec === -1
            ? Math.max(10, meetingCustomLeadMins * 60)
            : meetingAlarmLeadSec;
        addScheduledAlarm({
          kind: 'meeting',
          title: created.title,
          subtitle: `Code ${created.code.toUpperCase()}`,
          scheduledAt: startMs,
          alarmLeadSec: effectiveLeadSec,
          soundEnabled: true,
          meetingCode: created.code,
        });
        setAlarmConfirmText(
          `Alarm set for ${new Date(startMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} (${formatLeadLabel(effectiveLeadSec)}).`
        );
      }
    } catch (err: any) {
      setLobbyError(err?.message || 'Failed to generate meeting link');
    }
  };

  const setMeetingDelayPreset = (secFromNow: number) => {
    const d = new Date(Date.now() + secFromNow * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    setMeetingDateTime(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    );
  };

  const handleJoinMeeting = (targetCode: string) => {
    const clean = parseJoinCodeInput(targetCode);
    if (!clean) {
      setLobbyError('Enter a meeting code or paste an invite link to join.');
      return;
    }
    setJoining(true);
    setLobbyError(null);
    connectToRoom(clean, 'participant');
  };

  const handleLeaveRoom = () => {
    closeAllMediaAndSockets();
    setRoomState(null);
    setLiveCaptions([]);
    setPrivateReplies([]);
    setShowPrivateCard(false);
    setPhase('lobby');
    const curState = (window.history.state || {}) as {
      meetingCode?: string | null;
      idx?: number;
    };
    if (curState.meetingCode && (typeof curState.idx !== 'number' || curState.idx > 0)) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('meeting');
    url.hash = '#meetings';
    window.history.replaceState(
      { tab: 'meetings', meetingCode: null, idx: curState.idx ?? 0 },
      '',
      url.toString()
    );
  };

  const toggleMic = async () => {
    const nextMuted = !micMuted;
    if (!nextMuted) {
      const ok = await ensureLocalMedia(true, camOn);
      if (!ok) return;
    } else {
      localCamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    setMicMuted(nextMuted);
    if (phase === 'room') {
      wsRef.current?.send('participant.media', {
        muted: nextMuted,
        speaking: nextMuted ? false : undefined,
      });
    }
  };

  const toggleCamera = async () => {
    const nextCam = !camOn;
    if (nextCam) {
      const ok = await ensureLocalMedia(!micMuted, true);
      if (!ok) return;
    } else {
      localCamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    setCamOn(nextCam);
    if (phase === 'room') {
      wsRef.current?.send('participant.media', { camera_on: nextCam });
    }
  };

  const toggleScreenShare = async () => {
    if (screenOn) {
      localScreenRef.current?.getTracks().forEach((t) => t.stop());
      localScreenRef.current = null;
      setLocalScreenStream(null);
      setScreenOn(false);
      if (localCamRef.current) syncTracksToPeers(localCamRef.current);
      wsRef.current?.send('participant.media', { screen_sharing: false });
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      localScreenRef.current = screen;
      setLocalScreenStream(screen);
      setScreenOn(true);
      syncTracksToPeers(screen);
      wsRef.current?.send('participant.media', { screen_sharing: true });
      screen.getVideoTracks()[0].onended = () => {
        localScreenRef.current = null;
        setLocalScreenStream(null);
        setScreenOn(false);
        if (localCamRef.current) syncTracksToPeers(localCamRef.current);
        wsRef.current?.send('participant.media', { screen_sharing: false });
      };
    } catch {
      // Cancelled
    }
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    wsRef.current?.send('participant.media', { hand_raised: next });
  };

  const handleStartAiNotes = () => {
    setAiGeneratingNotes(true);
    if (alsoTranscribe) setCaptionsOn(true);
    wsRef.current?.send('ai.take_notes', {
      action: 'start',
      language: aiLanguage,
      include_action_items: includeActionItems,
    });
  };

  const handleSendPrivatePrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = privatePrompt.trim();
    if (!trimmed) return;
    setAskingPrivateAi(true);
    setShowPrivateCard(true);
    wsRef.current?.send('ai.private_ask', { prompt: trimmed });
    setPrivatePrompt('');
  };

  const copyInviteLink = async () => {
    if (!roomState) return;
    const url = `${window.location.origin}/?meeting=${roomState.code}`;
    await navigator.clipboard.writeText(url);
    notify(`Invite link copied (${roomState.code.toUpperCase()})`);
  };

  const selfId = clientIdRef.current;
  const selfParticipant = roomState?.participants.find((p) => p.id === selfId);
  const isHost = Boolean(
    roomState && (roomState.host_id === selfId || selfParticipant?.role === 'host')
  );

  const sortedParticipants = useMemo(() => {
    if (!roomState) return [];
    const activeFocusId = pinnedId || roomState.spotlight_id;
    return [...roomState.participants].sort((a, b) => {
      if (a.id === activeFocusId) return -1;
      if (b.id === activeFocusId) return 1;
      if (a.screen_sharing !== b.screen_sharing) return a.screen_sharing ? -1 : 1;
      if (a.id === selfId) return -1;
      if (b.id === selfId) return 1;
      if (a.hand_raised !== b.hand_raised) return a.hand_raised ? -1 : 1;
      if (a.speaking !== b.speaking) return a.speaking ? -1 : 1;
      if (a.camera_on !== b.camera_on) return a.camera_on ? -1 : 1;
      if (a.role !== b.role) return a.role === 'host' ? -1 : 1;
      return a.joined_at - b.joined_at;
    });
  }, [roomState, pinnedId, selfId]);

  const totalPages = Math.max(1, Math.ceil(sortedParticipants.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visiblePageTiles = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedParticipants.slice(start, start + pageSize);
  }, [sortedParticipants, safePage, pageSize]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return sortedParticipants.filter((p) => {
      if (rosterFilter === 'hands' && !p.hand_raised) return false;
      if (rosterFilter === 'unmuted' && p.muted) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sortedParticipants, rosterFilter, rosterSearch]);

  const handsCount = roomState?.participants.filter((p) => p.hand_raised).length || 0;
  const presentingPeer = sortedParticipants.find((p) => p.screen_sharing);
  const focusId = pinnedId || roomState?.spotlight_id || null;
  const focusPeer =
    (focusId ? sortedParticipants.find((p) => p.id === focusId) : null) ||
    (layoutMode === 'speaker' ? sortedParticipants[0] : null);

  if (phase === 'lobby' || !roomState) {
    return (
      <div className="relative h-full overflow-y-auto overflow-x-hidden">
        <AmbientBackdrop />
        <div className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="mb-8">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[var(--primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--primary)]">
            <Users className="h-3.5 w-3.5" />
            <span>Up to 250+ Concurrent Participants · Google Meet / Teams Experience</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--secondary)] sm:text-4xl">
            Chakra Video Meeting Room
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Host large town halls & team calls with AI Note-Taking, Private Ask Chakra, Live Captions,
            Paginated 200+ Grid, Polls, and Screen Share.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr]">
          <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-sm">
            <div className="relative aspect-video overflow-hidden rounded-2xl bg-[#131314]">
              {camOn && localCamStream ? (
                <LiveVideo stream={localCamStream} muted mirror={camMirrored} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-300">
                  <div
                    className={`flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br ${getAvatarTone(
                      displayName || 'Guest'
                    )} text-2xl font-bold text-white shadow-lg`}
                  >
                    {getInitials(displayName || 'Guest')}
                  </div>
                  <p className="text-xs text-slate-400">Camera is off — preview before joining</p>
                </div>
              )}

              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-lg transition ${
                    micMuted
                      ? 'bg-[#EA4335] text-white hover:bg-[#DC362E]'
                      : 'bg-white/95 text-slate-900 hover:bg-white'
                  }`}
                >
                  {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {micMuted ? 'Mic Off' : 'Mic On'}
                </button>
                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-lg transition ${
                    !camOn
                      ? 'bg-[#EA4335] text-white hover:bg-[#DC362E]'
                      : 'bg-white/95 text-slate-900 hover:bg-white'
                  }`}
                >
                  {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                  {camOn ? 'Cam On' : 'Cam Off'}
                </button>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4">
              <div className="flex-1">
                <label className="mb-1 block text-xs font-semibold text-[var(--secondary)]">
                  Your Display Name
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name..."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                />
              </div>
              <div className="w-36">
                <div className="mb-1 flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Mic Check</span>
                  <span>{Math.round(localAudioLevel * 100)}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg-main)]">
                  <div
                    className="h-full rounded-full bg-[var(--success)] transition-all"
                    style={{ width: `${Math.min(100, Math.round(localAudioLevel * 100))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {lobbyError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                {lobbyError}
              </div>
            )}

            <form
              onSubmit={handleCreateMeeting}
              className="space-y-3 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--secondary)]">Host a New Meeting</h2>
                <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                  200–300 Cap
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_115px]">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Meeting title (e.g. Product Town Hall)"
                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                />
                <select
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-2.5 py-2 text-xs font-semibold text-[var(--secondary)] outline-none"
                >
                  <option value={200}>200 Seats</option>
                  <option value={250}>250 Seats</option>
                  <option value={300}>300 Seats</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MEETING_TITLE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setNewTitle(preset)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      newTitle === preset
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-main)] text-[var(--text-muted)] hover:text-[var(--secondary)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={joining}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                >
                  <Video className="h-4 w-4" />
                  {joining ? 'Launching Room...' : 'Start Instant Meeting'}
                </button>
                <button
                  type="button"
                  disabled={joining}
                  onClick={handleCreateForLater}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-4 py-2.5 text-sm font-semibold text-[var(--secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
                >
                  {showScheduleAlarm ? <AlarmClock className="h-4 w-4 text-[var(--primary)]" /> : <Link2 className="h-4 w-4" />}
                  {showScheduleAlarm ? 'Schedule Meeting + Alarm' : 'Create Link for Later'}
                </button>
              </div>

              {/* Schedule Meeting + Alarm Timer Toggle */}
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold text-[var(--secondary)]">
                  <span className="flex items-center gap-1.5">
                    <AlarmClock className="h-3.5 w-3.5 text-[var(--primary)]" />
                    Schedule Meeting Time &amp; Alarm Timer
                  </span>
                  <input
                    type="checkbox"
                    checked={showScheduleAlarm}
                    onChange={(e) => setShowScheduleAlarm(e.target.checked)}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                </label>

                {showScheduleAlarm && (
                  <div className="mt-2.5 space-y-2 border-t border-[var(--border-soft)] pt-2.5">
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
                          onClick={() => setMeetingDelayPreset(Number(sec))}
                          className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--secondary)] hover:border-[var(--primary)]"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="space-y-1">
                        <span className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <Calendar className="h-3 w-3" /> Meeting Date &amp; Time
                        </span>
                        <input
                          type="datetime-local"
                          step="1"
                          value={meetingDateTime}
                          onChange={(e) => setMeetingDateTime(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] text-[var(--secondary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <AlarmClock className="h-3 w-3" /> Ring Alarm Before Start
                        </span>
                        <select
                          value={meetingAlarmLeadSec}
                          onChange={(e) => setMeetingAlarmLeadSec(Number(e.target.value))}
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
                    {meetingAlarmLeadSec === -1 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">Custom minutes before meeting:</span>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={meetingCustomLeadMins}
                          onChange={(e) => setMeetingCustomLeadMins(Math.max(1, Number(e.target.value) || 1))}
                          className="w-16 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-card)] px-2 py-1 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}

                {alarmConfirmText && (
                  <p className="mt-2 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {alarmConfirmText}
                  </p>
                )}
              </div>
            </form>

            {scheduledLink && (
              <div className="space-y-2.5 rounded-3xl border border-[var(--primary)]/40 bg-[var(--primary-soft)]/50 p-4 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--secondary)]">
                    Shareable Invite Ready · {scheduledLink.code.toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleJoinMeeting(scheduledLink.code)}
                    className="rounded-lg bg-[var(--primary)] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    Join Room Now
                  </button>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs">
                  <span className="flex-1 truncate font-mono text-[var(--secondary)]">
                    {scheduledLink.url}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(scheduledLink.url);
                      setCopiedInvite(true);
                      window.setTimeout(() => setCopiedInvite(false), 1800);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-main)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)]"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedInvite ? 'Copied' : 'Copy Link'}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--secondary)]">Join with Code or Invite Link</h2>
              </div>
              <div className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Paste invite link or code (e.g. chk-482-915)"
                  className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3.5 py-2 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => handleJoinMeeting(joinCode)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-4 py-2 text-sm font-semibold text-[var(--secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <UserPlus className="h-4 w-4" /> Join
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Tip: Open the shared invite URL in another tab or share it with teammates to join with live WebRTC video, voice, captions, chat, and synced notes.
              </p>
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  const gridTileCount = visiblePageTiles.length;
  const gridClass =
    gridTileCount <= 1
      ? 'w-full grid-cols-1 max-w-4xl mx-auto'
      : gridTileCount <= 2
        ? 'grid-cols-1 md:grid-cols-2'
        : gridTileCount <= 4
          ? 'grid-cols-2'
          : gridTileCount <= 9
            ? 'grid-cols-2 md:grid-cols-3'
            : gridTileCount <= 16
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
              : 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#131314] text-[#E3E3E3]">
      {/* Minimal Clean Top Header */}
      <header className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <ChakraLogo size={18} />
          <span className="truncate font-semibold text-white">{roomState.title}</span>
          <button
            type="button"
            onClick={copyInviteLink}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E1F20] px-2.5 py-1 font-mono text-[11px] text-[#A8C7FA] hover:bg-[#282A2D]"
            title="Copy Meeting Invite Link"
          >
            <Link2 className="h-3 w-3" />
            <span>{roomState.code.toUpperCase()}</span>
          </button>
          <span className="hidden rounded-full bg-[#1E1F20] px-2.5 py-1 font-mono text-[11px] text-slate-300 sm:inline-block">
            {formatDuration(elapsedSec)}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <Users className="h-3 w-3" />
            <span>
              {roomState.participants.length}/{roomState.max_participants}
            </span>
          </span>
          {roomState.locked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-[#FDD663]">
              <Lock className="h-3 w-3" /> Locked
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {roomState.ai_notes_enabled && (
            <button
              type="button"
              onClick={() => setDrawerTab('ai-notes')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#282A2D] px-2.5 py-1 text-[11px] font-medium text-[#A8C7FA]"
            >
              <Sparkles className="h-3 w-3 animate-pulse" />
              <span>AI Notes On</span>
            </button>
          )}
          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-[#1E1F20] px-2 py-0.5 text-[11px]">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-0.5 text-slate-300 hover:text-white disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-slate-200">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-0.5 text-slate-300 hover:text-white disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Stage + Clean Floating Side Panel */}
      <div className="flex min-h-0 flex-1 gap-3 overflow-hidden px-3 pb-2">
        <main className="relative flex min-w-0 flex-1 flex-col">
          {presentingPeer ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[1fr_230px]">
              <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-[#8AB4F8]/35 bg-black">
                <div className="absolute left-3 top-3 z-10 rounded-full bg-black/75 px-3 py-1 text-xs font-medium text-[#A8C7FA]">
                  {presentingPeer.name} is presenting
                </div>
                <LiveVideo
                  stream={
                    presentingPeer.id === selfId
                      ? localScreenStream
                      : remoteStreams[presentingPeer.id] || null
                  }
                  muted
                  contain
                />
              </div>
              <div className="grid auto-rows-[130px] gap-2 overflow-y-auto pr-1">
                {visiblePageTiles.slice(0, 6).map((p) => (
                  <ParticipantTile
                    key={p.id}
                    participant={p}
                    isSelf={p.id === selfId}
                    stream={p.id === selfId ? localCamStream : remoteStreams[p.id] || null}
                    isPinned={pinnedId === p.id || roomState.spotlight_id === p.id}
                    onTogglePin={(id) => setPinnedId((cur) => (cur === id ? null : id))}
                  />
                ))}
              </div>
            </div>
          ) : focusPeer ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="min-h-0 flex-1">
                <ParticipantTile
                  participant={focusPeer}
                  isSelf={focusPeer.id === selfId}
                  stream={focusPeer.id === selfId ? localCamStream : remoteStreams[focusPeer.id] || null}
                  isPinned={pinnedId === focusPeer.id || roomState.spotlight_id === focusPeer.id}
                  large
                  onTogglePin={(id) => setPinnedId((cur) => (cur === id ? null : id))}
                />
              </div>
              <div className="grid h-32 shrink-0 grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                {visiblePageTiles
                  .filter((p) => p.id !== focusPeer.id)
                  .slice(0, 6)
                  .map((p) => (
                    <ParticipantTile
                      key={p.id}
                      participant={p}
                      isSelf={p.id === selfId}
                      stream={p.id === selfId ? localCamStream : remoteStreams[p.id] || null}
                      isPinned={false}
                      onTogglePin={(id) => setPinnedId((cur) => (cur === id ? null : id))}
                    />
                  ))}
              </div>
            </div>
          ) : (
            <div className={`grid min-h-0 flex-1 auto-rows-fr gap-2.5 ${gridClass}`}>
              {visiblePageTiles.map((p) => (
                <ParticipantTile
                  key={p.id}
                  participant={p}
                  isSelf={p.id === selfId}
                  stream={p.id === selfId ? localCamStream : remoteStreams[p.id] || null}
                  isPinned={pinnedId === p.id || roomState.spotlight_id === p.id}
                  large={gridTileCount <= 4}
                  onTogglePin={(id) => setPinnedId((cur) => (cur === id ? null : id))}
                />
              ))}
            </div>
          )}

          {/* Live Captions (CC) Overlay */}
          {captionsOn && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#1E1F20]/95 px-4 py-2.5 text-xs shadow-xl backdrop-blur">
              <div className="min-w-0 flex-1 space-y-1">
                {liveCaptions.length === 0 ? (
                  <p className="text-slate-400">
                    Live Captions ({aiLanguage}) active — unmute mic & speak, or add a caption on the right.
                  </p>
                ) : (
                  liveCaptions.slice(-2).map((c) => (
                    <p key={c.id} className="truncate">
                      <span className="mr-2 font-semibold text-[#A8C7FA]">{c.sender_name}:</span>
                      <span className={c.is_final ? 'text-white' : 'text-slate-300 italic'}>
                        {c.text}
                      </span>
                    </p>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!manualCaptionText.trim()) return;
                  wsRef.current?.send('caption.send', {
                    text: manualCaptionText.trim(),
                    is_final: true,
                  });
                  setManualCaptionText('');
                }}
                className="hidden items-center gap-1.5 sm:flex"
              >
                <input
                  value={manualCaptionText}
                  onChange={(e) => setManualCaptionText(e.target.value)}
                  placeholder="Add live caption..."
                  className="w-40 rounded-lg border border-white/10 bg-[#131314] px-2.5 py-1 text-[11px] text-white outline-none focus:border-[#A8C7FA]"
                />
              </form>
            </div>
          )}

          {/* Private "Ask Chakra · Only you" Popover */}
          {showPrivateCard && (
            <div className="absolute bottom-3 left-2 z-30 w-80 max-w-[92vw] rounded-2xl border border-white/10 bg-[#1E1F20] p-3.5 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#A8C7FA]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Ask Chakra</span>
                  <span className="inline-flex items-center gap-1 rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-normal text-slate-300">
                    <Eye className="h-2.5 w-2.5" /> Only you
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrivateCard(false)}
                  className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="max-h-56 space-y-2.5 overflow-y-auto text-xs">
                {privateReplies.map((r) => (
                  <div key={r.id} className="space-y-1 rounded-xl bg-[#282A2D] p-2.5">
                    <p className="font-medium text-[#A8C7FA]">{r.prompt}</p>
                    <p className="whitespace-pre-wrap leading-relaxed text-slate-200">{cleanAiText(r.answer)}</p>
                  </div>
                ))}
                {askingPrivateAi && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#282A2D] p-2.5 text-slate-300">
                    <Sparkles className="h-3.5 w-3.5 animate-spin text-[#A8C7FA]" />
                    <span>Reading meeting context...</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Floating Reactions */}
          {reactions.length > 0 && (
            <div className="pointer-events-none absolute bottom-16 left-4 z-20 flex flex-col gap-1.5">
              {reactions.map((r) => (
                <div
                  key={r.id}
                  className="inline-flex animate-bounce items-center gap-1.5 rounded-full bg-[#282A2D]/95 px-3 py-1 text-xs font-medium text-white shadow-lg ring-1 ring-white/10"
                >
                  <span className="text-base">{r.emoji}</span>
                  <span>{r.sender_name}</span>
                </div>
              ))}
            </div>
          )}
        </main>

        {/* Clean Floating Google Meet Side Drawer with Chat & Notes Tabs */}
        {drawerTab && (
          <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1E1F20] shadow-2xl sm:w-[380px]">
            <div className="flex items-center justify-between gap-1 border-b border-white/10 bg-[#17181A] p-2">
              <div className="grid flex-1 grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab('chat')}
                  className={`relative inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    drawerTab === 'chat'
                      ? 'bg-[#A8C7FA] text-[#062E6F]'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Chat</span>
                  {roomState.chat_messages.length > 0 && (
                    <span className="text-[10px] opacity-80">({roomState.chat_messages.length})</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('ai-notes')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    drawerTab === 'ai-notes'
                      ? 'bg-[#A8C7FA] text-[#062E6F]'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  <span>Notes</span>
                  {(roomState.shared_notes.trim().length > 0 || roomState.ai_notes_enabled) && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('people')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    drawerTab === 'people'
                      ? 'bg-[#A8C7FA] text-[#062E6F]'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{roomState.participants.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('polls')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    drawerTab === 'polls'
                      ? 'bg-[#A8C7FA] text-[#062E6F]'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <BarChart2 className="h-3.5 w-3.5" />
                  <span>Polls</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerTab(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                title="Close panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerTab === 'ai-notes' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 p-2.5">
                  <button
                    type="button"
                    onClick={() => setNotesMode('scratchpad')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold transition ${
                      notesMode === 'scratchpad'
                        ? 'bg-[#282A2D] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <NotebookPen className="h-3.5 w-3.5 text-[#A8C7FA]" />
                    <span>Meeting Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesMode('ai')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold transition ${
                      notesMode === 'ai'
                        ? 'bg-[#282A2D] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#A8C7FA]" />
                    <span>AI Note-Taker</span>
                  </button>
                </div>

                {notesMode === 'scratchpad' ? (
                  <div className="flex min-h-0 flex-1 flex-col p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {roomState.shared_notes.trim()
                          ? `${roomState.shared_notes.trim().split(/\s+/).length} words · Synced live`
                          : 'Synced with everyone in call'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!roomState.shared_notes.trim()}
                          onClick={async () => {
                            await navigator.clipboard.writeText(roomState.shared_notes);
                            notify('Meeting notes copied');
                          }}
                          className="rounded-md bg-[#282A2D] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/15 disabled:opacity-40"
                        >
                          <Copy className="inline h-2.5 w-2.5" /> Copy
                        </button>
                        <button
                          type="button"
                          disabled={!roomState.shared_notes.trim()}
                          onClick={() =>
                            exportMarkdown(
                              `meeting-notes-${roomState.code}.md`,
                              `# ${roomState.title} (${roomState.code.toUpperCase()})\n\n${roomState.shared_notes}`
                            )
                          }
                          className="rounded-md bg-[#282A2D] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/15 disabled:opacity-40"
                        >
                          <Download className="inline h-2.5 w-2.5" /> .md
                        </button>
                        <button
                          type="button"
                          disabled={!roomState.shared_notes.trim()}
                          onClick={() => {
                            setRoomState((prev) => (prev ? { ...prev, shared_notes: '' } : prev));
                            wsRef.current?.send('notes.update', { notes: '' });
                          }}
                          title="Clear notes"
                          className="rounded-md bg-[#282A2D] p-1 text-slate-400 hover:text-rose-300 disabled:opacity-40"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mb-2.5 flex flex-wrap gap-1.5">
                      {MEETING_NOTE_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => {
                            const cur = roomState.shared_notes || '';
                            const prefix = cur && !cur.endsWith('\n') ? '\n' : '';
                            const next = `${cur}${prefix}${tpl.text.trimStart()}`;
                            setRoomState((prev) => (prev ? { ...prev, shared_notes: next } : prev));
                            wsRef.current?.send('notes.update', { notes: next });
                          }}
                          className="rounded-lg bg-[#282A2D] px-2 py-1 text-[11px] font-medium text-[#A8C7FA] hover:bg-white/10"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>

                    <textarea
                      value={roomState.shared_notes}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRoomState((prev) => (prev ? { ...prev, shared_notes: val } : prev));
                        wsRef.current?.send('notes.update', { notes: val });
                      }}
                      placeholder="Take structured meeting notes here...&#10;&#10;• Agenda & talking points&#10;• Key decisions made&#10;• Action items & owners&#10;• Next steps"
                      className="min-h-0 flex-1 resize-none rounded-2xl border border-white/10 bg-[#282A2D] p-3.5 text-xs leading-relaxed text-white outline-none placeholder:text-slate-400 focus:border-[#A8C7FA]"
                    />
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
                {!roomState.ai_notes_enabled ? (
                  <div className="space-y-4">
                    <h3 className="bg-gradient-to-r from-[#8AB4F8] via-[#A8C7FA] to-[#C58AF9] bg-clip-text text-[22px] font-medium leading-snug text-transparent">
                      Let Chakra AI take notes for this meeting
                    </h3>

                    <div className="divide-y divide-white/10 overflow-hidden rounded-2xl bg-[#282A2D] text-xs text-[#E3E3E3]">
                      <div className="flex items-start gap-3 px-4 py-3.5">
                        <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        <p className="leading-relaxed">
                          Notes will be shared with the host and co-hosts
                        </p>
                      </div>

                      <div className="flex items-center gap-3 px-4 py-3.5">
                        <Globe className="h-4 w-4 shrink-0 text-slate-300" />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>Meeting language:</span>
                          <select
                            value={aiLanguage}
                            onChange={(e) => setAiLanguage(e.target.value)}
                            className="cursor-pointer bg-transparent font-medium text-[#8AB4F8] underline outline-none"
                          >
                            {MEETING_LANGUAGES.map((l) => (
                              <option key={l.label} value={l.label} className="bg-[#202124] text-white">
                                {l.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 px-4 py-3.5">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                        <p className="leading-relaxed text-slate-300">
                          Data from this meeting, including audio captions and chat, will be used to create
                          structured meeting artifacts.
                        </p>
                      </div>

                      <label className="flex cursor-pointer items-center gap-3 px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={alsoTranscribe}
                          onChange={(e) => setAlsoTranscribe(e.target.checked)}
                          className="h-4 w-4 rounded accent-[#A8C7FA]"
                        />
                        <span>Also start transcription</span>
                      </label>
                    </div>

                    <div className="overflow-hidden rounded-2xl bg-[#282A2D]">
                      <button
                        type="button"
                        onClick={() => setShowMoreAiSettings((s) => !s)}
                        className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-[#E3E3E3] hover:bg-white/5"
                      >
                        <span>More settings</span>
                        {showMoreAiSettings ? (
                          <ChevronUp className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                      </button>
                      {showMoreAiSettings && (
                        <div className="border-t border-white/10 px-4 py-3 text-xs text-slate-300">
                          <label className="flex cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={includeActionItems}
                              onChange={(e) => setIncludeActionItems(e.target.checked)}
                              className="h-4 w-4 rounded accent-[#A8C7FA]"
                            />
                            <span>Extract decisions & action items</span>
                          </label>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={aiGeneratingNotes}
                      onClick={handleStartAiNotes}
                      className="w-full rounded-full bg-[#A8C7FA] px-5 py-3 text-sm font-semibold text-[#062E6F] transition hover:bg-[#BED6FB] disabled:opacity-60"
                    >
                      {aiGeneratingNotes
                        ? 'Starting AI notes...'
                        : `Start taking notes (${aiLanguage})`}
                    </button>
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-3">
                    <div className="flex items-center justify-between rounded-xl bg-[#282A2D] px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#A8C7FA]">
                        <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                        Active ({roomState.ai_notes_language || aiLanguage})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleStartAiNotes}
                          className="inline-flex items-center gap-1 rounded-full bg-[#333537] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/15"
                        >
                          <RefreshCw className={`h-3 w-3 ${aiGeneratingNotes ? 'animate-spin' : ''}`} />
                          Refresh
                        </button>
                        <button
                          type="button"
                          onClick={() => wsRef.current?.send('ai.take_notes', { action: 'stop' })}
                          className="rounded-full bg-[#333537] px-2.5 py-1 text-[11px] text-rose-300 hover:bg-white/15"
                        >
                          Stop
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 space-y-2 overflow-y-auto rounded-2xl bg-[#282A2D] p-3.5 text-xs leading-relaxed text-[#E3E3E3]">
                      <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
                        <span className="font-semibold text-white">AI Summary & Action Items</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(
                                roomState.ai_notes_content || roomState.shared_notes || ''
                              );
                              notify('AI Notes copied');
                            }}
                            className="rounded-md bg-[#333537] px-2 py-0.5 text-[10px] hover:bg-white/15"
                          >
                            <Copy className="inline h-2.5 w-2.5" /> Copy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportMarkdown(
                                `chakra-ai-notes-${roomState.code}.md`,
                                `${roomState.ai_notes_content || ''}\n\n---\n${roomState.shared_notes || ''}`
                              )
                            }
                            className="rounded-md bg-[#333537] px-2 py-0.5 text-[10px] hover:bg-white/15"
                          >
                            <Download className="inline h-2.5 w-2.5" /> .md
                          </button>
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans leading-relaxed text-slate-200">
                        {cleanAiText(roomState.ai_notes_content)}
                      </pre>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-400">
                        Shared Manual Scratchpad
                      </span>
                      <textarea
                        rows={4}
                        value={roomState.shared_notes}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRoomState((prev) => (prev ? { ...prev, shared_notes: val } : prev));
                          wsRef.current?.send('notes.update', { notes: val });
                        }}
                        placeholder="Add team notes alongside AI notes..."
                        className="w-full resize-none rounded-xl border border-white/10 bg-[#282A2D] p-2.5 text-xs text-white outline-none focus:border-[#A8C7FA]"
                      />
                    </div>
                  </div>
                )}
                  </div>
                )}
              </div>
            )}

            {drawerTab === 'people' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="space-y-2 border-b border-white/10 p-3">
                  <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#282A2D] px-3 py-1.5">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder={`Search ${roomState.participants.length} people...`}
                      className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-slate-400"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex gap-1">
                      {(
                        [
                          { id: 'all', label: `All (${roomState.participants.length})` },
                          { id: 'hands', label: `Hands (${handsCount})` },
                          { id: 'unmuted', label: 'Unmuted' },
                        ] as { id: RosterFilter; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRosterFilter(f.id)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                            rosterFilter === f.id
                              ? 'bg-[#A8C7FA] text-[#062E6F]'
                              : 'bg-[#282A2D] text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => wsRef.current?.send('host.mute_all')}
                        className="inline-flex items-center gap-1 rounded-full bg-[#EA4335]/20 px-2.5 py-1 text-[11px] font-medium text-[#F28B82] hover:bg-[#EA4335]/30"
                      >
                        <VolumeX className="h-3 w-3" /> Mute All
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
                  {filteredRoster.slice(0, 60).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl bg-[#282A2D] px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${getAvatarTone(
                            p.name
                          )} text-[10px] font-bold text-white`}
                        >
                          {getInitials(p.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">
                            {p.name}
                            {p.id === selfId ? ' (You)' : ''}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {p.role === 'host' ? 'Meeting host' : 'Participant'}
                            {p.hand_raised ? ' · ✋ Raised' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPinnedId((cur) => (cur === p.id ? null : p.id))}
                          className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-[#A8C7FA]"
                          title="Pin to stage"
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        {isHost && p.id !== selfId && !p.muted && (
                          <button
                            type="button"
                            onClick={() =>
                              wsRef.current?.send('host.mute_participant', { target_id: p.id })
                            }
                            className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-[#F28B82]"
                            title="Mute participant"
                          >
                            <MicOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span className={p.muted ? 'text-[#F28B82]' : 'text-[#81C995]'}>
                          {p.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                        </span>
                      </div>
                    </div>
                  ))}
                  {filteredRoster.length > 60 && (
                    <p className="py-2 text-center text-[11px] text-slate-400">
                      Showing top 60 of {filteredRoster.length} people. Use search to filter.
                    </p>
                  )}
                </div>
              </div>
            )}

            {drawerTab === 'chat' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2 text-[11px]">
                  <span className="text-slate-400">Team Chat</span>
                  <div className="flex items-center gap-1.5">
                    {roomState.chat_messages.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const txt = roomState.chat_messages
                              .map((m) => `${m.sender_name}: ${m.text}`)
                              .join('\n');
                            await navigator.clipboard.writeText(txt);
                            notify('Chat copied to clipboard');
                          }}
                          className="rounded-md bg-[#282A2D] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/15"
                        >
                          <Copy className="inline h-2.5 w-2.5" /> Copy
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportMarkdown(
                              `meeting-chat-${roomState.code}.md`,
                              [
                                `# ${roomState.title} (${roomState.code.toUpperCase()}) — Chat`,
                                '',
                                ...roomState.chat_messages.map((m) => `**${m.sender_name}:** ${m.text}`),
                              ].join('\n')
                            )
                          }
                          className="rounded-md bg-[#282A2D] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/15"
                        >
                          <Download className="inline h-2.5 w-2.5" /> .md
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={askingChatAi}
                      onClick={() => {
                        setAskingChatAi(true);
                        wsRef.current?.send('chat.ask_ai', {
                          prompt: 'Summarize recent meeting messages and highlight action items.',
                        });
                        window.setTimeout(() => setAskingChatAi(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#282A2D] px-2.5 py-1 font-medium text-[#A8C7FA] hover:bg-white/10"
                    >
                      <Sparkles className="h-3 w-3" />
                      {askingChatAi ? 'Summarizing...' : 'AI Recap'}
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                  {roomState.chat_messages.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 bg-[#282A2D]/40 p-6 text-center">
                      <MessageSquare className="mx-auto mb-2 h-5 w-5 text-[#A8C7FA]" />
                      <p className="text-xs font-medium text-slate-200">In-Call Group Chat</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Share links, code snippets, or questions with everyone in this meeting.
                      </p>
                    </div>
                  ) : (
                    roomState.chat_messages.map((m) => {
                      const isSelf = m.sender_id === selfId;
                      return (
                        <div key={m.id} className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs ${
                              m.is_ai
                                ? 'rounded-tl-sm border border-[#8AB4F8]/30 bg-[#1B2B44] text-slate-100'
                                : isSelf
                                  ? 'rounded-tr-sm bg-[#2D4A7C] text-white'
                                  : 'rounded-tl-sm bg-[#282A2D] text-slate-200'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between gap-3 text-[10px] text-slate-300/80">
                              <span className="font-semibold text-white">{m.sender_name}</span>
                              <span>
                                {new Date(m.timestamp * 1000).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed">{m.is_ai ? cleanAiText(m.text) : m.text}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatText.trim()) return;
                    wsRef.current?.send('chat.send', { text: chatText });
                    setChatText('');
                  }}
                  className="flex items-center gap-2 border-t border-white/10 p-3"
                >
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Send a message..."
                    className="flex-1 rounded-full bg-[#282A2D] px-4 py-2 text-xs text-white outline-none placeholder:text-slate-400 focus:ring-1 focus:ring-[#A8C7FA]"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#A8C7FA] text-[#062E6F] hover:bg-[#BED6FB]"
                    title="Send"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}

            {drawerTab === 'polls' && (
              <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">Instant Audience Polls</span>
                  <button
                    type="button"
                    onClick={() => setShowPollForm((s) => !s)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#282A2D] px-3 py-1 text-[11px] font-medium text-[#A8C7FA] hover:bg-white/10"
                  >
                    <Plus className="h-3 w-3" /> New Poll
                  </button>
                </div>

                {showPollForm && (
                  <div className="space-y-2 rounded-2xl bg-[#282A2D] p-3">
                    <input
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Ask a question..."
                      className="w-full rounded-xl bg-[#131314] px-3 py-2 text-xs text-white outline-none"
                    />
                    <textarea
                      rows={3}
                      value={pollOptionsText}
                      onChange={(e) => setPollOptionsText(e.target.value)}
                      placeholder="One option per line..."
                      className="w-full rounded-xl bg-[#131314] px-3 py-2 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const opts = pollOptionsText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (!pollQuestion.trim() || opts.length < 2) return;
                        wsRef.current?.send('poll.create', {
                          question: pollQuestion,
                          options: opts,
                        });
                        setPollQuestion('');
                        setShowPollForm(false);
                      }}
                      className="w-full rounded-full bg-[#A8C7FA] py-2 text-xs font-semibold text-[#062E6F] hover:bg-[#BED6FB]"
                    >
                      Launch Poll
                    </button>
                  </div>
                )}

                {roomState.polls.length === 0 ? (
                  <p className="py-12 text-center text-xs text-slate-400">
                    Launch a quick poll to gather instant votes from everyone in the call.
                  </p>
                ) : (
                  roomState.polls.map((poll) => (
                    <div key={poll.id} className="space-y-2 rounded-2xl bg-[#282A2D] p-3.5 text-xs">
                      <p className="font-semibold text-white">{poll.question}</p>
                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const pct =
                            poll.total_votes > 0
                              ? Math.round((opt.votes / poll.total_votes) * 100)
                              : 0;
                          const picked = myVotes[poll.id] === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setMyVotes((prev) => ({ ...prev, [poll.id]: opt.id }));
                                wsRef.current?.send('poll.vote', {
                                  poll_id: poll.id,
                                  option_id: opt.id,
                                });
                              }}
                              className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left transition ${
                                picked
                                  ? 'border-[#A8C7FA] bg-[#1B2B44]'
                                  : 'border-white/5 bg-[#131314] hover:border-white/20'
                              }`}
                            >
                              <div
                                className="absolute inset-y-0 left-0 bg-[#8AB4F8]/20"
                                style={{ width: `${pct}%` }}
                              />
                              <div className="relative flex items-center justify-between text-[11px]">
                                <span className="flex items-center gap-1.5 font-medium text-white">
                                  {picked && <Check className="h-3 w-3 text-[#A8C7FA]" />}
                                  {opt.text}
                                </span>
                                <span className="font-mono text-slate-300">
                                  {opt.votes} ({pct}%)
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {poll.total_votes} votes · by {poll.created_by}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Google Meet Style Clean Bottom Control Bar */}
      <footer className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        {/* Left: Private "Ask Chakra · Only you" composer */}
        <form
          onSubmit={handleSendPrivatePrompt}
          className="hidden items-center gap-2 rounded-full border border-white/10 bg-[#1E1F20] py-1 pl-3.5 pr-1.5 lg:flex"
        >
          <input
            value={privatePrompt}
            onChange={(e) => setPrivatePrompt(e.target.value)}
            placeholder="Ask Chakra"
            className="w-28 bg-transparent text-xs text-white outline-none placeholder:text-slate-400 focus:w-40 transition-all"
          />
          <span className="inline-flex items-center gap-1 rounded-md border border-white/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
            <Eye className="h-2.5 w-2.5" /> Only you
          </span>
          <button
            type="submit"
            disabled={!privatePrompt.trim()}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#333537] text-slate-200 transition hover:bg-[#A8C7FA] hover:text-[#062E6F] disabled:opacity-40"
            title="Ask Chakra privately"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Center: Google Meet Split & Circular Icon Controls */}
        <div className="relative mx-auto flex flex-wrap items-center justify-center gap-2">
          {/* Split Mic Pill */}
          <div className="relative flex items-center rounded-full bg-[#282A2D] p-0.5">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'mic' ? null : 'mic'))}
              className="flex h-9 w-7 items-center justify-center rounded-l-full text-slate-300 hover:bg-white/10"
              title="Audio info"
            >
              <MoreHorizontal className="h-3.5 w-3.5 text-[#A8C7FA]" />
            </button>
            <button
              type="button"
              onClick={toggleMic}
              className={`flex h-9 w-11 items-center justify-center rounded-full transition ${
                micMuted
                  ? 'bg-[#EA4335] text-white hover:bg-[#DC362E]'
                  : 'bg-[#333537] text-white hover:bg-white/15'
              }`}
              title={micMuted ? 'Turn on microphone' : 'Mute microphone'}
            >
              {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            {openPopover === 'mic' && (
              <div className="absolute bottom-12 left-0 z-40 w-52 rounded-2xl border border-white/10 bg-[#202124] p-3 text-xs shadow-2xl">
                <p className="font-semibold text-white">Microphone</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Noise cancellation & echo suppression active. Level: {Math.round(localAudioLevel * 100)}%
                </p>
              </div>
            )}
          </div>

          {/* Split Camera Pill */}
          <div className="relative flex items-center rounded-full bg-[#282A2D] p-0.5">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'cam' ? null : 'cam'))}
              className="flex h-9 w-7 items-center justify-center rounded-l-full text-slate-300 hover:bg-white/10"
              title="Video settings"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleCamera}
              className={`flex h-9 w-11 items-center justify-center rounded-full transition ${
                !camOn
                  ? 'bg-[#EA4335] text-white hover:bg-[#DC362E]'
                  : 'bg-[#333537] text-white hover:bg-white/15'
              }`}
              title={camOn ? 'Turn off camera' : 'Turn on camera'}
            >
              {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            </button>
            {openPopover === 'cam' && (
              <div className="absolute bottom-12 left-0 z-40 w-48 rounded-2xl border border-white/10 bg-[#202124] p-2.5 text-xs shadow-2xl">
                <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/5">
                  <span>Mirror self view</span>
                  <input
                    type="checkbox"
                    checked={camMirrored}
                    onChange={(e) => setCamMirrored(e.target.checked)}
                    className="accent-[#A8C7FA]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Share Screen */}
          <button
            type="button"
            onClick={toggleScreenShare}
            title={screenOn ? 'Stop presenting' : 'Present now'}
            className={`flex h-10 w-11 items-center justify-center rounded-full transition ${
              screenOn
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'bg-[#282A2D] text-[#E3E3E3] hover:bg-[#333537]'
            }`}
          >
            <MonitorUp className="h-4 w-4" />
          </button>

          {/* Emoji Reactions */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'emoji' ? null : 'emoji'))}
              title="Send reaction"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#282A2D] text-[#E3E3E3] hover:bg-[#333537]"
            >
              <Smile className="h-4 w-4" />
            </button>
            {openPopover === 'emoji' && (
              <div className="absolute bottom-12 left-1/2 z-40 flex -translate-x-1/2 gap-1.5 rounded-full border border-white/10 bg-[#202124] px-3 py-1.5 shadow-2xl">
                {REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      wsRef.current?.send('reaction.send', { emoji });
                      setOpenPopover(null);
                    }}
                    className="text-lg transition hover:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Captions (CC / 文A) */}
          <button
            type="button"
            onClick={() => setCaptionsOn((c) => !c)}
            title={captionsOn ? 'Turn off captions' : 'Turn on live captions'}
            className={`flex h-10 w-11 items-center justify-center rounded-full transition ${
              captionsOn
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'bg-[#282A2D] text-[#E3E3E3] hover:bg-[#333537]'
            }`}
          >
            <Languages className="h-4 w-4" />
          </button>

          {/* Raise Hand */}
          <button
            type="button"
            onClick={toggleHand}
            title={handRaised ? 'Lower hand' : 'Raise hand'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
              handRaised
                ? 'bg-[#FDD663] text-[#202124]'
                : 'bg-[#282A2D] text-[#E3E3E3] hover:bg-[#333537]'
            }`}
          >
            <Hand className="h-4 w-4" />
          </button>

          {/* More Options (⋮) — cleanly houses Layout, Page size, Test 200, Lock, Mute All */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'more' ? null : 'more'))}
              title="More options (Layout, 200-user test, Host controls)"
              className="flex h-10 w-9 items-center justify-center rounded-full bg-[#282A2D] text-[#E3E3E3] hover:bg-[#333537]"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {openPopover === 'more' && (
              <div className="absolute bottom-12 right-0 z-40 w-60 space-y-2 rounded-2xl border border-white/10 bg-[#202124] p-3 text-xs shadow-2xl">
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Stage Layout
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setLayoutMode('gallery')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium ${
                        layoutMode === 'gallery'
                          ? 'bg-[#A8C7FA] text-[#062E6F]'
                          : 'bg-[#282A2D] text-slate-300'
                      }`}
                    >
                      <LayoutGrid className="h-3 w-3" /> Gallery
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayoutMode('speaker')}
                      className={`rounded-lg py-1.5 font-medium ${
                        layoutMode === 'speaker'
                          ? 'bg-[#A8C7FA] text-[#062E6F]'
                          : 'bg-[#282A2D] text-slate-300'
                      }`}
                    >
                      Speaker
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-2">
                  <span className="text-slate-300">Tiles per page</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="rounded-lg bg-[#282A2D] px-2 py-1 text-[11px] text-white outline-none"
                  >
                    <option value={9}>9</option>
                    <option value={12}>12</option>
                    <option value={16}>16</option>
                    <option value={25}>25</option>
                  </select>
                </div>

                {isHost && (
                  <div className="space-y-1 border-t border-white/10 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        wsRef.current?.send('host.mute_all');
                        setOpenPopover(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#F28B82] hover:bg-white/5"
                    >
                      <span>Mute All Participants</span>
                      <VolumeX className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        wsRef.current?.send('host.lower_all_hands');
                        setOpenPopover(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/5"
                    >
                      <span>Lower All Hands</span>
                      <Hand className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        wsRef.current?.send('host.toggle_lock');
                        setOpenPopover(null);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/5"
                    >
                      <span>{roomState.locked ? 'Unlock Room' : 'Lock Room'}</span>
                      {roomState.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Red End Call Pill */}
          <button
            type="button"
            onClick={handleLeaveRoom}
            title="Leave call"
            className="flex h-10 w-14 items-center justify-center rounded-full bg-[#EA4335] text-white shadow-md transition hover:bg-[#DC362E]"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>

        {/* Right: Clean Utility Drawer Icons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDrawerTab((d) => (d === 'ai-notes' ? null : 'ai-notes'))}
            title="Take notes with Chakra AI"
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
              drawerTab === 'ai-notes'
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'text-slate-300 hover:bg-[#282A2D]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Notes</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab((d) => (d === 'people' ? null : 'people'))}
            title="People"
            className={`inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition ${
              drawerTab === 'people'
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'text-slate-300 hover:bg-[#282A2D]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{roomState.participants.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab((d) => (d === 'chat' ? null : 'chat'))}
            title="Chat"
            className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
              drawerTab === 'chat'
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'text-slate-300 hover:bg-[#282A2D]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            {unreadChat > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#EA4335] px-1 text-[9px] font-bold text-white">
                {unreadChat}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab((d) => (d === 'polls' ? null : 'polls'))}
            title="Polls"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
              drawerTab === 'polls'
                ? 'bg-[#A8C7FA] text-[#062E6F]'
                : 'text-slate-300 hover:bg-[#282A2D]'
            }`}
          >
            <BarChart2 className="h-4 w-4" />
          </button>
        </div>
      </footer>

      {toast && (
        <div className="fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/10 bg-[#282A2D] px-4 py-2 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
};
