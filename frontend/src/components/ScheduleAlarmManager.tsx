import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlarmClock,
  Bell,
  BellRing,
  Calendar,
  Mic,
  Plus,
  Trash2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  type ScheduledAlarmItem,
  addScheduledAlarm,
  formatCountdown,
  formatLeadLabel,
  loadScheduledAlarms,
  playAlarmChime,
  removeScheduledAlarm,
  subscribeScheduledAlarms,
  updateScheduledAlarm,
} from '../services/alarmService';

interface Props {
  onJoinMeetingCode: (code: string) => void;
  onOpenInterviewId: (interviewId: string) => void;
}

export const ScheduleAlarmManager: React.FC<Props> = ({ onJoinMeetingCode, onOpenInterviewId }) => {
  const [alarms, setAlarms] = useState<ScheduledAlarmItem[]>(() => loadScheduledAlarms());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Quick alarm form inside drawer
  const [quickKind, setQuickKind] = useState<'meeting' | 'interview'>('meeting');
  const [quickTitle, setQuickTitle] = useState('Chakra Team Sync');
  const [quickMinutesFromNow, setQuickMinutesFromNow] = useState(1);
  const [quickLeadSec, setQuickLeadSec] = useState(45);

  const lastChimeRef = useRef<number>(0);

  useEffect(() => {
    setAlarms(loadScheduledAlarms());
    return subscribeScheduledAlarms((items) => setAlarms(items));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeUpcoming = useMemo(
    () => alarms.filter((a) => !a.dismissed).sort((a, b) => a.scheduledAt - b.scheduledAt),
    [alarms]
  );

  // Determine which alarm(s) are currently ringing
  const ringingAlarm = useMemo(() => {
    return (
      activeUpcoming.find((a) => {
        if (a.snoozedUntil && nowMs < a.snoozedUntil) return false;
        const ringAt = a.scheduledAt - a.alarmLeadSec * 1000;
        // Stay active from ringAt up to 30 minutes past start unless dismissed
        return nowMs >= ringAt && nowMs <= a.scheduledAt + 30 * 60 * 1000;
      }) || null
    );
  }, [activeUpcoming, nowMs]);

  useEffect(() => {
    if (!ringingAlarm) return;
    if (nowMs - lastChimeRef.current >= 4500) {
      lastChimeRef.current = nowMs;
      if (ringingAlarm.soundEnabled) {
        playAlarmChime();
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`Chakra AI Alarm: ${ringingAlarm.title}`, {
            body: `Starts in ${formatCountdown(Math.max(0, ringingAlarm.scheduledAt - nowMs))} (${formatLeadLabel(ringingAlarm.alarmLeadSec)} alert)`,
          });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    }
  }, [ringingAlarm, nowMs]);

  const nextAlarm = activeUpcoming[0] || null;
  const nextRemainingMs = nextAlarm ? Math.max(0, nextAlarm.scheduledAt - nowMs) : 0;

  const handleQuickSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const startMs = Date.now() + Math.max(0.25, quickMinutesFromNow) * 60 * 1000;
    addScheduledAlarm({
      kind: quickKind,
      title: quickTitle.trim() || (quickKind === 'meeting' ? 'Scheduled Meeting' : 'Scheduled AI Interview'),
      subtitle: `${quickKind === 'meeting' ? 'Meeting Call' : 'Voice Interview'} · Alarm ${formatLeadLabel(quickLeadSec)}`,
      scheduledAt: startMs,
      alarmLeadSec: quickLeadSec,
      soundEnabled: true,
    });
  };

  return (
    <>
      {/* Header Pill */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          title="Scheduled Meetings, Interviews & Alarms"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition ${
            ringingAlarm
              ? 'animate-pulse border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500/60 dark:bg-rose-500/15 dark:text-rose-200'
              : nextAlarm
                ? 'border-[var(--primary)]/40 bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          {ringingAlarm ? (
            <BellRing className="h-3.5 w-3.5 text-rose-600 dark:text-rose-300" />
          ) : (
            <AlarmClock className="h-3.5 w-3.5" />
          )}
          {nextAlarm ? (
            <span className="font-mono text-[11px] font-semibold">
              {ringingAlarm ? 'ALARM!' : formatCountdown(nextRemainingMs)}
            </span>
          ) : (
            <span className="hidden lg:inline">Alarms</span>
          )}
        </button>

        {drawerOpen &&
          createPortal(
            <div className="fixed right-4 top-14 z-50 w-[350px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[var(--primary)]" />
                <h3 className="text-sm font-bold text-[var(--secondary)]">Schedule &amp; Alarm Timers</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={playAlarmChime}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-[10px] font-semibold text-[var(--secondary)] hover:border-[var(--primary)]"
                >
                  <Volume2 className="h-3 w-3 text-[var(--primary)]" /> Test Sound
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-main)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {activeUpcoming.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-center text-xs text-[var(--text-muted)]">
                No active alarms. Schedule a Meeting/Interview below or inside Meetings &amp; Setup tabs.
              </p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
                {activeUpcoming.map((item) => {
                  const startIn = Math.max(0, item.scheduledAt - nowMs);
                  const ringIn = Math.max(0, item.scheduledAt - item.alarmLeadSec * 1000 - nowMs);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {item.kind === 'meeting' ? (
                              <Video className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                            ) : (
                              <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            )}
                            <span className="truncate font-bold text-[var(--secondary)]">{item.title}</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                            At {new Date(item.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Starts in{' '}
                            <span className="font-mono font-semibold text-[var(--secondary)]">
                              {formatCountdown(startIn)}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeScheduledAlarm(item.id)}
                          title="Delete alarm"
                          className="rounded p-1 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-2">
                        <label className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <span>Ring:</span>
                          <select
                            value={item.alarmLeadSec}
                            onChange={(e) =>
                              updateScheduledAlarm(item.id, {
                                alarmLeadSec: Number(e.target.value),
                                dismissed: false,
                                snoozedUntil: null,
                              })
                            }
                            className="rounded border border-[var(--border-soft)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--secondary)]"
                          >
                            <option value={10}>10 sec before</option>
                            <option value={30}>30 sec before</option>
                            <option value={60}>1 min before</option>
                            <option value={300}>5 min before</option>
                            <option value={600}>10 min before</option>
                            <option value={900}>15 min before</option>
                            <option value={1800}>30 min before</option>
                          </select>
                        </label>
                        <span className="font-mono text-[10px] font-semibold text-[var(--primary)]">
                          {ringIn > 0 ? `Ring in ${formatCountdown(ringIn)}` : 'Ringing window'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick Timer Creator */}
            <form onSubmit={handleQuickSchedule} className="mt-3 space-y-2 border-t border-[var(--border-soft)] pt-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--secondary)]">
                <span className="flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-[var(--primary)]" /> Quick Schedule Alarm
                </span>
                <div className="flex gap-1">
                  {(['meeting', 'interview'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setQuickKind(k)}
                      className={`rounded px-2 py-0.5 text-[10px] capitalize ${
                        quickKind === k
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--bg-main)] text-[var(--text-muted)]'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Event title"
                className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-main)] px-2.5 py-1.5 text-xs text-[var(--secondary)]"
              />
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--text-muted)]">Starts in</span>
                  <select
                    value={quickMinutesFromNow}
                    onChange={(e) => setQuickMinutesFromNow(Number(e.target.value))}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-xs text-[var(--secondary)]"
                  >
                    <option value={0.25}>15 sec (Instant test)</option>
                    <option value={1}>1 minute</option>
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>1 hour</option>
                  </select>
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--text-muted)]">Ring alarm</span>
                  <select
                    value={quickLeadSec}
                    onChange={(e) => setQuickLeadSec(Number(e.target.value))}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-main)] px-2 py-1 text-xs text-[var(--secondary)]"
                  >
                    <option value={10}>10 sec before</option>
                    <option value={45}>45 sec before</option>
                    <option value={60}>1 min before</option>
                    <option value={300}>5 min before</option>
                    <option value={600}>10 min before</option>
                    <option value={900}>15 min before</option>
                  </select>
                </label>
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-[var(--primary)] py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                <Plus className="h-3.5 w-3.5" /> Set Alarm Timer
              </button>
            </form>
          </div>,
          document.body
        )}
      </div>

      {/* Ringing Alarm Modal / Floating Alert */}
      {ringingAlarm &&
        createPortal(
          <div
            role="alertdialog"
            aria-label="Scheduled Alarm Notification"
            className="fixed bottom-5 right-5 z-50 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-rose-400 bg-white p-4 shadow-2xl dark:border-rose-500/70 dark:bg-slate-900"
          >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 animate-bounce items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
                <BellRing className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300">
                  {ringingAlarm.kind === 'meeting' ? 'Meeting Alarm' : 'Interview Alarm'} ·{' '}
                  {formatLeadLabel(ringingAlarm.alarmLeadSec)}
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{ringingAlarm.title}</h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateScheduledAlarm(ringingAlarm.id, { dismissed: true })}
              aria-label="Dismiss alarm"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Starts in{' '}
            <span className="font-mono font-bold text-rose-600 dark:text-rose-300">
              {formatCountdown(Math.max(0, ringingAlarm.scheduledAt - nowMs))}
            </span>{' '}
            ({new Date(ringingAlarm.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {ringingAlarm.kind === 'meeting' && ringingAlarm.meetingCode && (
              <button
                type="button"
                onClick={() => {
                  const code = ringingAlarm.meetingCode!;
                  updateScheduledAlarm(ringingAlarm.id, { dismissed: true });
                  onJoinMeetingCode(code);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--primary-hover)]"
              >
                <Video className="h-3.5 w-3.5" /> Join Meeting
              </button>
            )}
            {ringingAlarm.kind === 'interview' && ringingAlarm.interviewId && (
              <button
                type="button"
                onClick={() => {
                  const ivId = ringingAlarm.interviewId!;
                  updateScheduledAlarm(ringingAlarm.id, { dismissed: true });
                  onOpenInterviewId(ivId);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--primary-hover)]"
              >
                <Mic className="h-3.5 w-3.5" /> Enter Voice Room
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                updateScheduledAlarm(ringingAlarm.id, {
                  snoozedUntil: Date.now() + 60 * 1000,
                })
              }
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Snooze 1m
            </button>
            <button
              type="button"
              onClick={() => updateScheduledAlarm(ringingAlarm.id, { dismissed: true })}
              className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Stop Alarm
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
