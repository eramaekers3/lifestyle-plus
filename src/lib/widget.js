// The iPhone app's widgets: tells them the next few days and the top of your stack, whenever they change.
// ios/Shared/DayWidgets.swift is the other half. Only mounted in the iPhone app (App.jsx).
// Tasks can be checked off on a widget too. The phone sends those to the server itself (api/check.js) and
// keeps them until this page has them as well, so one tapped with no signal still counts.
import { useEffect, useState } from 'react';
import { get, patch, useKind, useSettings, useSyncStatus } from '../store.js';
import { useCalendarDays } from './calendar.js';
import { addDays, fmt, relDay, todayISO, minToLabel } from './dates.js';
import { checkOff } from './checkoff.js';
import { openSteps, useStack } from './model.js';
import { tell } from './native.js';

const COLORS = { shallow: '#b3b6b9', fixed: '#7cc4ff', personal: '#ff86b8' }; // deep work takes your accent

/** What the widgets show. Pure, so it can be checked outside the app. */
export function snapshot({ today, blocks, cal, active, backlog, accent }) {
  const due = (t) => {
    if (!t.due) return null;
    const day = t.due < today ? 'Overdue' : t.due <= addDays(today, 1) ? relDay(t.due) : fmt(t.due, t.due < addDays(today, 7) ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
    return t.dueTime != null && t.due >= today ? `${day} ${minToLabel(t.dueTime)}` : day;
  };
  const title = (t) => {
    const step = openSteps(t)[0];
    return step && step.label ? `${step.label} · ${t.title}` : t.title;
  };
  return {
    accent: accent || null,
    days: [0, 1, 2, 3].map((n) => {
      const date = addDays(today, n);
      const items = [
        ...blocks.filter((b) => b.date === date).map((b) => ({ s: b.start, e: b.end, t: b.title || 'Block', c: COLORS[b.type] || null })),
        ...((cal[date] || {}).timed || []).map((e) => ({ s: e.start, e: e.end, t: e.title, c: e.color || null })),
      ];
      return { date, items: items.sort((a, b) => a.s - b.s || a.e - b.e).slice(0, 24) };
    }),
    // More than fit, so the next one can move up when you check one off. `steps` are the ones still open.
    tasks: active.slice(0, 8).map((t) => ({ id: t.id, t: title(t), name: t.title, steps: openSteps(t).map((x) => ({ id: x.id, label: x.label || '' })), due: due(t), hot: !!t.due && t.due <= today })),
    waiting: backlog.length,
  };
}

/** Finishes what was checked off on a widget. Waits for a sync, so it works from the newest copy of each task. */
function useWidgetChecks() {
  const { state } = useSyncStatus();
  const [seen, setSeen] = useState([]);
  useEffect(() => {
    if (!['synced', 'offline', 'error'].includes(state)) return;
    let on = true;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      const checks = await tell('widget.checks');
      if (!on || !Array.isArray(checks) || !checks.length) return;
      for (const c of checks) {
        const changes = checkOff(get(c.id), c);
        if (changes) patch(c.id, changes);
      }
      setSeen(checks.map((c) => c.key));
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      on = false;
      document.removeEventListener('visibilitychange', take);
    };
  }, [state]);
  return seen;
}

export default function WidgetFeed() {
  const seen = useWidgetChecks();
  const { accent } = useSettings();
  const blocks = useKind('block');
  const cal = useCalendarDays();
  const { active, backlog } = useStack();
  const snap = JSON.stringify(snapshot({ today: todayISO(), blocks, cal, active, backlog, accent }));
  useEffect(() => {
    const t = setTimeout(() => tell('widget.set', { snap: JSON.parse(snap), seen }), 600); // let a burst of changes settle
    return () => clearTimeout(t);
  }, [snap, seen]);
  return null;
}
