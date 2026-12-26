// The iPhone app's widgets: tells them the next few days and the top of your stack, whenever they change.
// ios/Shared/DayWidgets.swift is the other half. Only mounted in the iPhone app (App.jsx).
import { useEffect } from 'react';
import { useKind, useSettings } from '../store.js';
import { useCalendarDays } from './calendar.js';
import { addDays, fmt, relDay, todayISO, minToLabel } from './dates.js';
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
    tasks: active.slice(0, 4).map((t) => ({ t: title(t), due: due(t), hot: !!t.due && t.due <= today })),
    waiting: backlog.length,
  };
}

export default function WidgetFeed() {
  const { accent } = useSettings();
  const blocks = useKind('block');
  const cal = useCalendarDays();
  const { active, backlog } = useStack();
  const snap = JSON.stringify(snapshot({ today: todayISO(), blocks, cal, active, backlog, accent }));
  useEffect(() => {
    const t = setTimeout(() => tell('widget.set', { snap: JSON.parse(snap) }), 600); // let a burst of changes settle
    return () => clearTimeout(t);
  }, [snap]);
  return null;
}
