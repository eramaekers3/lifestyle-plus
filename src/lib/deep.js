// Deep work sessions: one running session at a time (synced, so it shows on every device),
// and a log of finished sessions for "deep today" totals.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { put, remove, useKind, useRecord } from '../store.js';
import { idFor } from './ids.js';
import { iso, nowMin, todayISO } from './dates.js';
import { isNative, tell } from './native.js';

export const DEEP_ID = idFor('deep-session');
export const useDeep = () => useRecord(DEEP_ID);

/** Start a session. plannedMin is optional; without it the clock just counts up. */
export function startDeep({ taskId = '', title = '', plannedMin = null, blockId = '' } = {}) {
  put('deep', { id: DEEP_ID, startedAt: Date.now(), date: todayISO(), taskId, title, plannedMin, blockId });
}

/** Change what the running session is on, or how long it's planned for. */
export function updateDeep(s, changes) {
  put('deep', { ...s, ...changes });
}

/**
 * End the session and log it (sessions under a minute aren't worth keeping), then ask for a
 * review of it on this device. Returns minutes.
 */
export function endDeep(s, at = Date.now()) {
  const endedAt = Math.min(Date.now(), Math.max(s.startedAt, at));
  const minutes = Math.round((endedAt - s.startedAt) / 60000);
  if (minutes >= 1) {
    const log = put('deep_log', { date: s.date || todayISO(), startedAt: s.startedAt, endedAt, minutes, taskId: s.taskId || '', title: s.title || '' });
    askReview(log.id);
  }
  remove(DEEP_ID);
  return minutes;
}

/** Throw away the running session without logging it. */
export const discardDeep = () => remove(DEEP_ID);

/** Fix a logged session's start/end (e.g. you forgot to end it). Minutes follow. */
export function retimeDeepLog(log, startedAt, endedAt) {
  const minutes = Math.max(0, Math.round((endedAt - startedAt) / 60000));
  return put('deep_log', { ...log, startedAt, endedAt, minutes, date: dateOf(startedAt) });
}

export const deleteDeepLog = (log) => remove(log.id);

const dateOf = (ms) => iso(new Date(ms));

/** "HH:MM" for a <input type="time">. */
export const toTimeInput = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** A time-of-day picked after `after`: same day as it, or the next day if it would land before it. */
export function timeAfter(after, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(after);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= after) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** A time-of-day on the same day as `ref`. */
export function timeOn(ref, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(ref);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/* ---------- Session review: rate focus and quality, saved onto the session's log ---------- */

export const FOCUS = ['Scattered', 'Distracted', 'Steady', 'Focused', 'Locked in'];
export const QUALITY = ['Rough', 'Meh', 'Solid', 'Good', 'My best'];

// Which just-ended session is waiting for its review. Kept on this device only, so the review
// pops up where you ended the session and not on your other devices.
let reviewId = null;
const reviewSubs = new Set();
const askReview = (id) => {
  reviewId = id;
  reviewSubs.forEach((f) => f());
};
export const closeReview = () => askReview(null);
export const usePendingReview = () =>
  useSyncExternalStore(
    (f) => (reviewSubs.add(f), () => reviewSubs.delete(f)),
    () => reviewId
  );

export function saveReview(log, { focus, quality, note }) {
  put('deep_log', { ...log, focus, quality, note: (note || '').trim(), reviewedAt: new Date().toISOString() });
}

/** Sessions, newest first, plus averages over the last 7 days for the reviewed ones. */
export function useDeepLogs() {
  const logs = useKind('deep_log');
  return useMemo(() => {
    const all = [...logs].sort((a, b) => b.startedAt - a.startedAt);
    const from = Date.now() - 7 * 86400000;
    const week = all.filter((l) => l.startedAt >= from);
    const rated = week.filter((l) => l.focus && l.quality);
    const avg = (k) => (rated.length ? rated.reduce((a, l) => a + l[k], 0) / rated.length : null);
    return { all, weekMinutes: week.reduce((a, l) => a + (l.minutes || 0), 0), weekCount: week.length, focus: avg('focus'), quality: avg('quality'), rated: rated.length };
  }, [logs]);
}

/** Minutes of deep work logged on a day. */
export function useDeepMinutes(date) {
  const logs = useKind('deep_log');
  return useMemo(() => logs.filter((l) => l.date === date).reduce((a, l) => a + (l.minutes || 0), 0), [logs, date]);
}

/**
 * What a session would be on if you started now: the deep block you're in (for the rest of it),
 * else the top Now task (for its time estimate), else an open session.
 */
export function suggestDeep(blocks, active, tasksById) {
  const now = nowMin();
  const cur = blocks.find((b) => b.type === 'deep' && b.start <= now && b.end > now);
  if (cur) {
    const t = cur.taskId && tasksById[cur.taskId];
    return { taskId: t && t.status !== 'done' ? t.id : '', title: cur.title || (t ? t.title : ''), plannedMin: cur.end - now, blockId: cur.id };
  }
  const t = active[0];
  if (t) return { taskId: t.id, title: t.title, plannedMin: t.estimate || null, blockId: '' };
  return { taskId: '', title: '', plannedMin: null, blockId: '' };
}

/** Keeps the screen awake while a session runs, so the clock stays in view. */
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock = null;
    let gone = false;
    const grab = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((l) => (gone ? l.release() : (lock = l)))
        .catch(() => {});
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', grab);
      if (lock) lock.release().catch(() => {});
    };
  }, [on]);
}

/** In the iPhone app: the running session's clock on the Lock Screen and in the Dynamic Island. */
export function useDeepOnLockScreen() {
  const s = useDeep();
  useEffect(() => {
    if (!isNative) return;
    if (!s) return void tell('timer.end', { kind: 'deep' });
    tell('timer.set', { kind: 'deep', symbol: 'brain.head.profile', title: s.title || 'Deep work', detail: s.plannedMin ? `${s.plannedMin} min planned` : '', startedAt: s.startedAt });
  }, [s]);
}

/** mm:ss, or h:mm:ss past an hour. */
export function clockText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
