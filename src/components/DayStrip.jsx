import { useMemo } from 'react';
import { fmtDur, minToLabel, nowMin } from '../lib/dates.js';
import { useNow } from './ui.jsx';
import { useSkin } from '../lib/theme.js';

/**
 * Today at a glance, watch-style: one line from the start of the day to the end, with time blocks on top,
 * calendar events under them, timed tasks as dots, and a "now" marker that moves through the day.
 * Above it: what you're on now and what's next. Mist and Glow each draw it their own way (below).
 */
export default function DayStrip({ blocks, events = [], tasks = [], dayStart, dayEnd }) {
  useNow(30000);
  const skin = useSkin();
  const now = nowMin();
  const start = dayStart * 60;
  const end = Math.max(start + 60, dayEnd * 60);
  const span = end - start;
  const pct = (m) => `${((Math.min(end, Math.max(start, m)) - start) / span) * 100}%`;
  const width = (a, b) => `${((Math.min(end, b) - Math.max(start, a)) / span) * 100}%`;
  const inDay = (x) => x.end > start && x.start < end;

  const timedTasks = useMemo(() => tasks.filter((t) => t.dueTime != null && t.status !== 'done'), [tasks]);

  const status = useMemo(() => {
    const items = [
      ...blocks.map((b) => ({ start: b.start, end: b.end, title: b.title || 'Block' })),
      ...events.map((e) => ({ start: e.start, end: e.end, title: e.title, cal: true })),
    ].sort((a, b) => a.start - b.start);
    const cur = items.filter((x) => x.start <= now && now < x.end).sort((a, b) => a.end - b.end)[0] || null;
    const nextItem = items.find((x) => x.start > now) || null;
    const nextTask = timedTasks.filter((t) => t.dueTime > now).sort((a, b) => a.dueTime - b.dueTime)[0];
    const next =
      nextTask && (!nextItem || nextTask.dueTime < nextItem.start)
        ? { start: nextTask.dueTime, title: nextTask.title, task: true }
        : nextItem;
    // Free time counts from the end of whatever came before it.
    const since = Math.max(start, ...items.filter((x) => x.end <= now).map((x) => x.end));
    return { cur, next, since };
  }, [start, blocks, events, timedTasks, now]);

  const hours = [];
  for (let h = Math.ceil(start / 60); h <= end / 60; h++) hours.push(h);
  const labelEvery = span > 12 * 60 ? 3 : 2;
  const live = now >= start && now <= end;
  const { cur, next } = status;
  const left = (m) => fmtDur(Math.max(1, m - now));

  const bar = (
    <div className="ds-bar" role="img" aria-label={`Timeline from ${minToLabel(start)} to ${minToLabel(end)}${live ? `, now ${minToLabel(now)}` : ''}`}>
      <div className="ds-lane ds-blocks">
        {blocks.filter(inDay).map((b) => (
          <i key={b.id} className={`t-${b.type}${b.end <= now ? ' past' : ''}${b.start <= now && now < b.end ? ' cur' : ''}`} style={{ left: pct(b.start), width: width(b.start, b.end) }} />
        ))}
      </div>
      <div className="ds-lane ds-events">
        {events.filter(inDay).map((e) => (
          <i key={e.id} className={`t-cal${e.end <= now ? ' past' : ''}`} style={{ left: pct(e.start), width: width(e.start, e.end), '--c': e.color }} />
        ))}
      </div>
      {timedTasks
        .filter((t) => t.dueTime >= start && t.dueTime <= end)
        .map((t) => (
          <span key={t.id} className={`ds-task${t.dueTime < now ? ' late' : ''}`} style={{ left: pct(t.dueTime) }} title={`${t.title} · ${minToLabel(t.dueTime)}`} />
        ))}
      {live && (
        <>
          <div className="ds-past" style={{ width: pct(now) }} />
          <div className="ds-nowmark" style={{ left: pct(now) }} />
        </>
      )}
    </div>
  );
  const hourRow = (
    <div className="ds-hours" aria-hidden="true">
      {hours.map((h) => (
        <span key={h} className={h % labelEvery ? 'tick' : ''} style={{ left: pct(h * 60) }}>
          {h % labelEvery ? '' : minToLabel(h * 60).replace(/(am|pm)$/, (x) => x[0])}
        </span>
      ))}
    </div>
  );

  if (skin) {
    // How far through this block you are, or through the free time before the next one.
    const from = cur ? cur.start : status.since;
    const to = cur ? cur.end : next ? next.start : null;
    const done = !live ? (now >= end ? 1 : 0) : to ? (now - from) / Math.max(1, to - from) : 1;
    const free = now < start ? 'Day hasn’t started' : now >= end ? 'Day’s done' : next ? 'Free time' : 'Free for the rest of the day';
    const nextLine = next && `Next: ${next.title}, ${minToLabel(next.start)}`;
    const props = { title: cur ? cur.title : free, left: to && live ? left(to) : null, spent: to && live ? fmtDur(Math.max(0, now - from)) || '0m' : null, done, nextLine, hourRow };
    return skin === 'glow' ? (
      <GlowHero {...props} bar={bar} />
    ) : (
      <MistHero {...props} stripes={stripesFor({ blocks, events, start, end, now })} tasks={timedTasks.filter((t) => t.dueTime >= start && t.dueTime <= end)} nowAt={live ? pct(now) : null} pct={pct} />
    );
  }

  return (
    <section className="card dstrip" aria-label="Today at a glance">
      <div className="ds-status">
        <div className="ds-now">
          <span className="ds-k">Right now{cur ? ` · ${left(cur.end)} left` : ''}</span>
          {cur ? (
            <span className="ds-v"><b>{cur.title}</b></span>
          ) : (
            <span className="ds-v muted">{now < start ? 'Day hasn’t started' : now >= end ? 'Day’s done' : next ? `Free for ${left(next.start)}` : 'Free for the rest of the day'}</span>
          )}
        </div>
        {next && (
          <div className="ds-next">
            <span className="ds-k">Next · {minToLabel(next.start)}</span>
            <span className="ds-v"><b>{next.title}</b></span>
          </div>
        )}
      </div>

      {bar}
      {hourRow}
    </section>
  );
}

// How tall each kind of block stands in Mist's striped day.
const TALL = { deep: 84, fixed: 72, personal: 48, shallow: 38 };
const STRIPES = 78;

function stripesFor({ blocks, events, start, end, now }) {
  return Array.from({ length: STRIPES }, (_, i) => {
    const m = start + ((i + 0.5) / STRIPES) * (end - start);
    const b = blocks.find((x) => x.start <= m && m < x.end);
    const e = !b && events.find((x) => x.start <= m && m < x.end);
    const h = b ? (TALL[b.type] || 60) + Math.sin(i / 2.1) * 6 : e ? 60 + Math.sin(i / 2.1) * 6 : 9;
    return { h, cls: b ? `t-${b.type}` : e ? 't-cal' : 'open', color: e ? e.color : null, past: m < now };
  });
}

/** Mist: the block as a filling pill, and the day as a chart of colored stripes (taller is deeper work). */
function MistHero({ title, left, spent, done, nextLine, stripes, tasks, nowAt, pct, hourRow }) {
  return (
    <section className="card dstrip hero-mist" aria-label="Today at a glance">
      <div className="hm-top"><span>Right now</span>{nextLine && <span className="hm-next">{nextLine}</span>}</div>
      <div className="hm-title">{title}</div>
      {left && (
        <div className="hm-pill">
          <i style={{ width: `${Math.max(27, Math.min(70, done * 100))}%` }}>{spent} in</i>
          <b aria-hidden="true" />
          <span>{left} left</span>
        </div>
      )}
      <div className="hm-day" aria-hidden="true">
        {stripes.map((s, i) => (
          <i key={i} className={`${s.cls}${s.past ? ' past' : ''}`} style={{ height: `${s.h}%`, '--c': s.color || undefined }} />
        ))}
        {tasks.map((t) => <span key={t.id} className="ds-task" style={{ left: pct(t.dueTime) }} />)}
        {nowAt && <b className="hm-now" style={{ left: nowAt }} />}
      </div>
      {hourRow}
    </section>
  );
}

// Glow's arc: a slice of a circle of radius 210, 350 wide.
const ARC = 'M6 116A210 210 0 0 1 356 116';
const HALF = Math.asin(175 / 210);
const arcPoint = (p, r) => {
  const a = -HALF + p * 2 * HALF;
  return [181 + r * Math.sin(a), 116 + 210 * Math.cos(HALF) - r * Math.cos(a)];
};

/** Glow: the block as an arc that fills while you work, over the day's strip. */
function GlowHero({ title, left, done, nextLine, bar, hourRow }) {
  const p = Math.max(0, Math.min(1, done));
  const [x, y] = arcPoint(p, 226);
  const deg = (-HALF + p * 2 * HALF) * (180 / Math.PI);
  return (
    <section className="hero-glow" aria-label="Today at a glance">
      <svg viewBox="0 -14 362 136" aria-hidden="true">
        <path d={ARC} className="hg-track" />
        <path d={ARC} className="hg-fill" pathLength="100" strokeDasharray={`${p * 100} 200`} />
        <path d="M-7 -6H7L0 6Z" className="hg-tip" transform={`translate(${x} ${y}) rotate(${deg})`} />
      </svg>
      <div className="hg-text">
        <b className={left ? '' : 'long'}>{left || title}</b>
        {left && <span>{title === 'Free time' ? 'of free time' : `left on ${title}`}</span>}
        {nextLine && <small>{nextLine}</small>}
      </div>
      <div className="hg-day">{bar}{hourRow}</div>
    </section>
  );
}
