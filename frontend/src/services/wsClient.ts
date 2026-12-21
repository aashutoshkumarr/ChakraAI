export type WsEventPayload = {
  type: string;
  payload: Record<string, any>;
};

export class InterviewWsClient {
  private ws: WebSocket | null = null;
  private interviewId = '';
  private shouldReconnect = false;
  private reconnectAttempts = 0;
  private pendingQueue: Array<{ type: string; payload: Record<string, unknown> }> = [];
  private onMessage: (ev: WsEventPayload) => void;
  private onStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;

  constructor(
    onMessage: (ev: WsEventPayload) => void,
    onStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  connect(interviewId: string) {
    if (this.interviewId === interviewId && this.ws && this.ws.readyState <= WebSocket.OPEN) {
      return;
    }
    this.disconnect();
    this.interviewId = interviewId;
    this.shouldReconnect = true;
    this.reconnectAttempts = 0;
    this._open();
  }

  private _open() {
    if (!this.shouldReconnect || !this.interviewId) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/interview/${this.interviewId}`;
    const ws = new WebSocket(url);

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.onStatus('connected');
      while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.pendingQueue.shift()!;
        ws.send(JSON.stringify(msg));
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        this.onMessage(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (!this.shouldReconnect) {
        this.onStatus('disconnected');
        return;
      }
      this.onStatus('reconnecting');
      const delay = Math.min(4000, 400 * Math.pow(1.6, this.reconnectAttempts++));
      window.setTimeout(() => this._open(), delay);
    };

    this.ws = ws;
  }

  send(type: string, payload: Record<string, unknown> = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    } else if (this.shouldReconnect) {
      this.pendingQueue.push({ type, payload });
    }
  }

  disconnect() {
    this.shouldReconnect = false;
    this.pendingQueue = [];
    this.interviewId = '';
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.onStatus('disconnected');
  }
}
