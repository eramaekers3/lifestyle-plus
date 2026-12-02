// Decides which notifications are due right now for one person. No database or network here,
// so it can be tested on its own; api/push-tick.js gathers the data and does the sending.
import { localParts } from '../src/lib/school.js';
import { plural } from '../src/lib/text.js';

export const DEFAULT_NOTIFY = {
  blocks: true, lead: 5,
  morning: true, morningAt: 8 * 60,
  school: true, schoolAt: 20 * 60,
  shutdown: true, shutdownAt: 21 * 60,
  habits: true, habitsAt: 20 * 60 + 30, // habits still open tonight
  journal: true, journalAt: 22 * 60, // today's journal not written yet
};
// The tick runs every minute; a few minutes of grace covers a late or skipped run.
// Each notification has a key, and push_log makes sure a key is only ever sent once.
const GRACE = 4;

const pad = (n) => String(n).padStart(2, '0');
// Notifications are short: "9:00–10:30" (no am/pm).
export const minLabel = (m) => `${(Math.floor(m / 60) % 24) % 12 || 12}:${pad(m % 60)}`;
export const addDays = (s, n) => {
  const d = new Date(`${s}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isDue = (nowMin, target) => nowMin - target >= 0 && nowMin - target < GRACE;
// "Read, stretch, floss +2": the first three names, then how many more.
const names = (items, name = (x) => x.title) => items.slice(0, 3).map(name).join(', ') + (items.length > 3 ? ` +${items.length - 3}` : '');
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (date) => DOW[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** When the morning and evening school notifications need the Canvas feed, so it's only fetched then. */
export function needsSchool(now, tz, settings) {
  const n = { ...DEFAULT_NOTIFY, ...((settings && settings.notify) || {}) };
  if (!settings || !settings.canvas || !settings.canvas.url) return false;
  const { min } = localParts(now, tz);
  return (n.morning && isDue(min, n.morningAt)) || (n.school && isDue(min, n.schoolAt));
}

/** Whether the habits or journal reminder could go out now, so their data is only read then. */
export function needsSelf(now, tz, settings) {
  const n = { ...DEFAULT_NOTIFY, ...((settings && settings.notify) || {}) };
  const { min } = localParts(now, tz);
  return (n.habits && isDue(min, n.habitsAt)) || (n.journal && isDue(min, n.journalAt));
}

/** A journal entry counts once it has a moment or a rating. */
export const hasJournal = (e) =>
  !!e && ((e.moments || []).some((m) => m && String(m.text || '').trim()) || Object.values(e.ratings || {}).some((r) => r && r.v));

/**
 * Build habits not checked off (or skipped) today. Avoid habits and paused ones never nag.
 *   logs: today's habitlog records; months: this month's imported habitmonth records
 */
export function habitsNotDone({ date, habits = [], logs = [], months = [] }) {
  const day = +date.slice(8, 10) - 1;
  return habits
    .filter((h) => !h.paused && h.mode !== 'avoid' && !(h.startDate && h.startDate > date))
    .filter((h) => !(h.pauses || []).some(([a, b]) => date >= a && (!b || date <= b)))
    .filter((h) => {
      const log = logs.find((l) => l.habitId === h.id);
      if (log) return !log.done;
      const m = months.find((x) => x.habitId === h.id);
      const c = m && m.s ? m.s[day] : undefined;
      return !(c === 'd' || c === 's' || c === 'p');
    })
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}

/**
 * Returns [{ key, tag, title, body, url }] for notifications due at `now`.
 * Style: the title says what to do, the line under it gives one detail. No app name, no emoji.
 * `tag` is the kind: a new one replaces the last of the same kind on the phone.
 *   settings:  the settings record (notify prefs, canvas link)
 *   blocks:    today's time blocks [{ id, title, start, end, taskId }]
 *   tasksById: titles for blocks linked to a task
 *   school:    Canvas items (from toItem, with done flags), or null when not loaded
 *   shutDown:  whether today's shutdown was finished
 */
export function dueNotifications({ now, tz, settings = {}, blocks = [], tasksById = {}, school = null, shutDown = false, journaled = true, habitsLeft = [] }) {
  const n = { ...DEFAULT_NOTIFY, ...(settings.notify || {}) };
  const { date, min } = localParts(now, tz);
  const out = [];

  // 1. Each time block: "Start deep work" / "9:00–10:30".
  if (n.blocks) {
    for (const b of blocks) {
      if (!isDue(min, b.start - (n.lead || 0))) continue;
      const task = b.taskId && tasksById[b.taskId];
      const title = b.title || (task && task.title) || 'your next block';
      out.push({ key: `b:${date}:${b.id}:${b.start}`, tag: 'block', title: `Start ${title}`, body: `${minLabel(b.start)}–${minLabel(b.end)}`, url: '/#plan' });
    }
  }

  const pending = (school || []).filter((i) => !i.done);

  // 2. Morning: homework due today. "Finish 2 today" / "Lab 5, HW 9".
  if (n.morning && school && isDue(min, n.morningAt)) {
    const today = pending.filter((i) => i.date === date && i.kind === 'homework');
    if (today.length) out.push({ key: `m:${date}`, tag: 'school', title: `Finish ${today.length} today`, body: names(today), url: '/#plan' });
  }

  // 3. Evening: homework due tomorrow, and tests in the next two days.
  //    "Finish 2 for tomorrow" / "Lab 5, HW 9 · Test Thu"; with only a test, "Study for Calc exam" / "Thu".
  if (n.school && school && isDue(min, n.schoolAt)) {
    const tomorrow = addDays(date, 1);
    const due = pending.filter((i) => i.date === tomorrow && i.kind === 'homework');
    const tests = pending.filter((i) => i.kind === 'test' && i.date > date && i.date <= addDays(date, 2));
    if (due.length) {
      const test = tests.length ? ` · Test ${dayName(tests[0].date)}` : '';
      out.push({ key: `s:${date}`, tag: 'school', title: `Finish ${due.length} for tomorrow`, body: names(due) + test, url: '/#plan' });
    } else if (tests.length) {
      out.push({ key: `s:${date}`, tag: 'school', title: `Study for ${tests[0].title}`, body: tests.length > 1 ? `${dayName(tests[0].date)} · +${tests.length - 1} more` : dayName(tests[0].date), url: '/#plan' });
    }
  }

  // 4. Night: shut down the day.
  if (n.shutdown && !shutDown && isDue(min, n.shutdownAt)) {
    out.push({ key: `sd:${date}`, tag: 'shutdown', title: 'Shut down the day', body: 'Close loops, block tomorrow', url: '/#shutdown' });
  }

  // 5. Evening: habits still open. "Finish 3 habits" / "Read, stretch, floss".
  if (n.habits && habitsLeft.length && isDue(min, n.habitsAt)) {
    out.push({ key: `h:${date}`, tag: 'habits', title: `Finish ${plural(habitsLeft.length, 'habit')}`, body: names(habitsLeft, (h) => h.name), url: '/#habits' });
  }

  // 6. Night: today's journal.
  if (n.journal && !journaled && isDue(min, n.journalAt)) {
    out.push({ key: `j:${date}`, tag: 'journal', title: 'Write today’s journal', body: 'Then rate your day', url: '/#journal' });
  }

  return out;
}
