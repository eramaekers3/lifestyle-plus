// The phone's own calendars, in the iPhone app (ios/App/Calendars.swift). It reads events straight from
// the Calendar app, opens Apple's event editor, and keeps the time blocks you put in a calendar up to date.
// In Safari none of this is available, and calendar.js uses the public links instead.
//
// A block that belongs in a calendar has `apple: <calendar id>`. '' means it was taken out again.
import { useEffect, useSyncExternalStore } from 'react';
import { allRecords, get, list, patch, useKind } from '../store.js';
import { ask, isNative } from './native.js';
import { addDays, iso, parse, todayISO } from './dates.js';
import { toast } from './toast.js';

const KEY = 'lifestyleplus.phonecal.v1'; // this phone only: which calendars show, and the last events read

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
const saved = isNative ? load() : {};

/** access: 'none' (not in the iPhone app, or it needs an update) | 'ask' | 'blocked' | 'on' */
let state = { access: saved.access || 'none', old: false, calendars: saved.calendars || [], main: saved.main || '', show: saved.show || {}, events: saved.events || [] };
const listeners = new Set();
function set(changes) {
  state = { ...state, ...changes };
  try {
    const { access, calendars, main, show, events } = state;
    localStorage.setItem(KEY, JSON.stringify({ access, calendars, main, show, events }));
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const usePhoneCalendar = () => useSyncExternalStore(subscribe, () => state);

const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

/**
 * The phone's calendars with whether each shows on the timeline and in what color. Until you choose,
 * it's the ones you had linked (matched by name, keeping their color), or all of your own.
 */
export function phoneCalendars(s, links = []) {
  const linked = (c) => links.find((l) => l.name && same(l.name, c.name));
  const anyLinked = s.calendars.some(linked);
  return s.calendars.map((c) => {
    const l = linked(c);
    const on = c.id in s.show ? s.show[c.id] : anyLinked ? !!l : !c.extra;
    return { ...c, on, color: (l && l.color) || c.color };
  });
}
export const showCalendar = (id, on) => set({ show: { ...state.show, [id]: on } });

/* ---------- Reading ---------- */

const msAt = (date, min = 0) => {
  const d = parse(date);
  d.setMinutes(min);
  return d.getTime();
};

async function readEvents() {
  if (state.access !== 'on') return;
  const t = todayISO();
  const events = await ask('calendar.events', { from: msAt(addDays(t, -21)), to: msAt(addDays(t, 91)), calendars: state.calendars.map((c) => c.id) });
  set({ events });
}

async function readState(name = 'calendar.state') {
  try {
    const r = await ask(name);
    set({ access: r.access, calendars: r.calendars, main: r.main || '', old: false, ...(r.access === 'on' ? {} : { events: [] }) });
  } catch (e) {
    // The site is newer than the app on the phone.
    if (/can’t do that yet/.test(e.message)) set({ access: 'none', old: true });
    else throw e;
  }
}

/** Asks iPhone for access, then reads everything. */
export async function connectPhoneCalendar() {
  if (state.access === 'blocked') return void ask('calendar.settings');
  await readState('calendar.connect');
  await refresh();
}

/* ---------- Blocks in your calendar ---------- */

const KEEP_DAYS = 14; // older blocks are left as they are

const asItem = (b) => ({ id: b.id, title: b.title || 'Untitled block', start: msAt(b.date, b.start), end: msAt(b.date, b.end), calendar: b.apple });

let running = false;
let again = false;
let lastFailure = '';
async function sendBlocks() {
  if (state.access !== 'on') return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    const since = addDays(todayISO(), -KEEP_DAYS);
    const want = list('block').filter((b) => b.apple && !b.sample && b.date >= since && b.end > b.start);
    // Only blocks that were really deleted or taken out. One that just isn't here (signed out, not synced yet) is left alone.
    const drop = allRecords()
      .filter((r) => r.kind === 'block' && r.data.date >= since && 'apple' in r.data && (r.deleted || !r.data.apple))
      .map((r) => r.id);
    if (!want.length && !drop.length) return;
    const items = want.map(asItem);
    const r = await ask('calendar.sync', { set: items, drop });

    // An answer only counts if the block hasn't been edited meanwhile.
    const untouched = (id) => {
      const b = get(id);
      const sent = items.find((i) => i.id === id);
      return b && sent && JSON.stringify(asItem(b)) === JSON.stringify(sent);
    };
    for (const id of r.gone) if (untouched(id)) patch(id, { apple: '' });
    for (const c of r.changed) {
      if (!untouched(c.id)) continue;
      const s = new Date(c.start);
      const e = new Date(c.end);
      const date = iso(s);
      const start = s.getHours() * 60 + s.getMinutes();
      const end = iso(e) === date ? e.getHours() * 60 + e.getMinutes() : 1440;
      patch(c.id, { title: c.title, date, start, end: Math.max(end, start + 5), apple: c.calendar });
    }
    const failure = r.failed.length ? r.failed[0].why : '';
    if (failure && failure !== lastFailure) toast(failure);
    lastFailure = failure;
  } finally {
    running = false;
    if (again) {
      again = false;
      sendBlocks().catch(() => {});
    }
  }
}

async function refresh() {
  await sendBlocks();
  await readEvents();
}

/** Mount once. Keeps events fresh and your calendar in step with your blocks while the app is open. */
export function usePhoneCalendarSync() {
  const blocks = useKind('block');
  const { access } = usePhoneCalendar();
  useEffect(() => {
    if (!isNative) return undefined;
    let t;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(() => refresh().catch(() => {}), 400);
    };
    const check = () => document.visibilityState === 'visible' && readState().then(soon, () => {});
    check();
    window.addEventListener('plus:calendar', check); // something changed in the Calendar app
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(t);
      window.removeEventListener('plus:calendar', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  useEffect(() => {
    if (access !== 'on') return undefined;
    const t = setTimeout(() => sendBlocks().catch(() => {}), 500);
    return () => clearTimeout(t);
  }, [blocks, access]);
}

/* ---------- Apple's event editor ---------- */

async function edit(args) {
  try {
    const r = await ask('calendar.edit', args);
    if (r === 'canceled') return false;
    toast(r === 'deleted' ? 'Event deleted' : args.event ? 'Event updated' : 'Event added');
    await refresh();
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}
export const openEvent = (e) => edit({ event: e.event, at: e.at });
export const newEvent = ({ date, start, end, title }) => edit({ title: title || '', start: msAt(date, start), end: msAt(date, end) });
