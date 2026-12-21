import type { MeetingSummary } from '../types/meeting';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const meetingApi = {
  listMeetings() {
    return request<MeetingSummary[]>('/api/v1/meetings');
  },

  createMeeting(payload: {
    title: string;
    max_participants: number;
    host_id: string;
    code?: string;
  }) {
    return request<MeetingSummary>('/api/v1/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getMeeting(code: string) {
    return request<MeetingSummary>(`/api/v1/meetings/${encodeURIComponent(code)}`);
  },
};

export interface MeetingWsHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onEvent: (msg: { type: string; payload: any }) => void;
}

export class MeetingWsClient {
  private ws: WebSocket | null = null;

  connect(
    roomCode: string,
    params: {
      participantId: string;
      name: string;
      role: string;
      muted: boolean;
      cameraOn: boolean;
    },
    handlers: MeetingWsHandlers
  ): void {
    this.close();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      participant_id: params.participantId,
      name: params.name,
      role: params.role,
      muted: String(params.muted),
      camera_on: String(params.cameraOn),
    });
    const url = `${proto}//${window.location.host}/ws/meeting/${encodeURIComponent(roomCode)}?${qs.toString()}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => handlers.onOpen?.();
    ws.onclose = () => handlers.onClose?.();
    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        handlers.onEvent(parsed);
      } catch {
        // Ignore malformed packets
      }
    };
  }

  send(type: string, payload: Record<string, any> = {}): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  close(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
