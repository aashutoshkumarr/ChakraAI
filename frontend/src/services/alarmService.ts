export interface ScheduledAlarmItem {
  id: string;
  kind: 'meeting' | 'interview';
  title: string;
  subtitle: string;
  scheduledAt: number; // epoch ms
  alarmLeadSec: number; // how many seconds BEFORE scheduledAt to ring
  soundEnabled: boolean;
  meetingCode?: string;
  interviewId?: string;
  dismissed?: boolean;
  snoozedUntil?: number | null;
  createdAt: number;
}

const STORAGE_KEY = 'chakra-scheduled-alarms-v1';
const EVENT_NAME = 'chakra-alarms-changed';

export function loadScheduledAlarms(): ScheduledAlarmItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveScheduledAlarms(items: ScheduledAlarmItem[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: items }));
}

export function addScheduledAlarm(
  input: Omit<ScheduledAlarmItem, 'id' | 'createdAt' | 'dismissed' | 'snoozedUntil'>
): ScheduledAlarmItem {
  const item: ScheduledAlarmItem = {
    ...input,
    id: `alm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dismissed: false,
    snoozedUntil: null,
    createdAt: Date.now(),
  };
  const next = [item, ...loadScheduledAlarms()].sort((a, b) => a.scheduledAt - b.scheduledAt);
  saveScheduledAlarms(next);

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
  return item;
}

export function updateScheduledAlarm(id: string, patch: Partial<ScheduledAlarmItem>): void {
  const next = loadScheduledAlarms().map((item) => (item.id === id ? { ...item, ...patch } : item));
  saveScheduledAlarms(next);
}

export function removeScheduledAlarm(id: string): void {
  const next = loadScheduledAlarms().filter((item) => item.id !== id);
  saveScheduledAlarms(next);
}

export function subscribeScheduledAlarms(cb: (items: ScheduledAlarmItem[]) => void): () => void {
  const handler = () => cb(loadScheduledAlarms());
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
  };
}

export function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSec = Math.ceil(msRemaining / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatLeadLabel(sec: number): string {
  if (sec < 60) return `${sec}s before`;
  const mins = Math.round(sec / 60);
  return `${mins}m before`;
}

export function playAlarmChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 783.99, 987.77, 1174.66]; // crisp D5-G5-B5-D6 chime
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore autoplay blocks gracefully; UI modal still pops visually
  }
}
