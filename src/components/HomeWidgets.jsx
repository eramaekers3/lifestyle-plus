import { useEffect, useMemo, useRef, useState } from 'react';
import { put, useKind } from '../store.js';
import { Icon, Sheet } from './ui.jsx';
import HabitHistorySheet from './HabitHistorySheet.jsx';
import JournalEntry from './JournalEntry.jsx';
import { habitStats, useHabits } from '../lib/model.js';
import { toggleHabitFx } from '../lib/game.js';
import { METRICS, setRating, useEntry, valueOf } from '../lib/journal.js';
import { scoreAll } from '../lib/sleepScore.js';
import { idFor } from '../lib/ids.js';
import { addDays, fmt, fmtDur, todayISO } from '../lib/dates.js';
import { haptic } from '../lib/haptics.js';
import { toast } from '../lib/toast.js';
import { plural } from '../lib/text.js';

// The everyday widgets on the day page: habits, the journal, and sleep / weight / steps.

/**
 * A widget that's finished for the day shows as one line the next time you come to the page. It never
 * shrinks while you're looking at it. Tapping the line opens it back up.
 */
function useShrink(done) {
  const [small, setSmall] = useState(done);
  return [done && small, setSmall];
}

function DoneLine({ title, note, onOpen }) {
  return (
    <button className="card done-line" onClick={onOpen} aria-label={`${title}: ${note}. Open`}>
      <span className="dl-check"><Icon name="check" size={13} /></span>
      <b>{title}</b>
      <span className="dl-note">{note}</span>
      <Icon name="down" size={18} />
    </button>
  );
}

/* ---------- Habits ---------- */

const HOLD = 450;

/** One habit as a circle: tap to check it off, hold to see its history. The number is its streak. */
function HabitDot({ h, on, streak, onToggle, onHold }) {
  const g = useRef(null);
  const avoid = h.mode === 'avoid';
  const stop = () => {
    if (g.current) clearTimeout(g.current.t);
  };
  useEffect(() => stop, []);
  const down = (e) => {
    if (e.button) return;
    stop();
    const s = { x: e.clientX, y: e.clientY, held: false };
    s.t = setTimeout(() => {
      s.held = true;
      haptic('tick');
      onHold();
    }, HOLD);
    g.current = s;
  };
  const move = (e) => {
    const s = g.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 9) clearTimeout(s.t);
  };
  return (
    <button
      className={`hb${on ? ' on' : ''}${avoid ? ' avoid' : ''}`}
      aria-pressed={on}
      aria-label={`${h.name}, ${avoid ? (on ? 'clean, tap to mark a slip' : 'slipped, tap to undo') : on ? 'done' : 'not done'}. ${plural(streak, 'day')} streak`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        const s = g.current;
        g.current = null;
        if (s && s.held) return; // that press opened the history
        onToggle(e.currentTarget.querySelector('.hb-c'));
      }}
    >
      <span className="hb-c">{on ? <Icon name="check" size={20} /> : avoid ? '×' : streak || ''}</span>
      <span className="hb-n">{h.name}</span>
    </button>
  );
}

export function HabitsWidget({ date }) {
  const idx = useHabits();
  const { habits, isDone } = idx;
  const [open, setOpen] = useState(null);
  const streaks = useMemo(() => Object.fromEntries(habits.map((h) => [h.id, habitStats(h, idx).streak])), [habits, idx]);
  const n = habits.filter((h) => isDone(h, date)).length;
  const all = habits.length > 0 && n === habits.length;
  const [small, setSmall] = useShrink(all);
  const openHabit = open && idx.all.find((h) => h.id === open);
  if (date > todayISO()) return null;
  if (all && small) return <DoneLine title="Habits" note={`all ${n} done`} onOpen={() => setSmall(false)} />;
  return (
    <section className="card" aria-labelledby="hw-h">
      <div className="card-head">
        <h2 id="hw-h">Habits</h2>
        <a className="meta head-link" href="#habits">{habits.length ? `${n} of ${habits.length}` : 'Add one'} ›</a>
      </div>
      {habits.length ? (
        <div className={`hb-grid${habits.length > 4 ? ' five' : ''}`}>
          {habits.map((h) => (
            <HabitDot key={h.id} h={h} on={isDone(h, date)} streak={streaks[h.id]} onToggle={(el) => toggleHabitFx(h, date, isDone(h, date), el)} onHold={() => setOpen(h.id)} />
          ))}
        </div>
      ) : (
        <p className="empty">No habits yet.</p>
      )}
      {openHabit && <HabitHistorySheet habit={openHabit} idx={idx} onClose={() => setOpen(null)} />}
    </section>
  );
}

/* ---------- Journal ---------- */

export function JournalWidget({ date }) {
  const entry = useEntry(date);
  const [writing, setWriting] = useState(false);
  const rated = METRICS.every((m) => valueOf(entry, m.key) !== null);
  const [small, setSmall] = useShrink(rated);
  const moments = ((entry && entry.moments) || []).length;
  if (date > todayISO()) return null;
  const sheet = writing && (
    <Sheet title={date === todayISO() ? 'Today' : fmt(date, { weekday: 'long', month: 'short', day: 'numeric' })} onClose={() => setWriting(false)}>
      <JournalEntry date={date} showDay />
    </Sheet>
  );
  if (rated && small) {
    return (
      <>
        <DoneLine title="Journal" note={moments ? `rated · ${plural(moments, 'moment')}` : 'rated · nothing written'} onOpen={() => setSmall(false)} />
        {sheet}
      </>
    );
  }
  return (
    <section className="card" aria-labelledby="jrw-h">
      <div className="card-head">
        <h2 id="jrw-h">Journal</h2>
        <a className="meta head-link" href="#journal">Past days ›</a>
      </div>
      <div className="jw-rows">
        {METRICS.map((m) => {
          const v = valueOf(entry, m.key);
          return (
            <div key={m.key} className="jw-row" style={{ '--c': m.color }}>
              <span>{m.label}</span>
              <div className="jr-scale" role="radiogroup" aria-label={`${m.label}, 1 (${m.low}) to 5 (${m.high})`}>
                {[1, 2, 3, 4, 5].map((k) => (
                  <button key={k} role="radio" aria-checked={v === k} className={`${v !== null && k <= v ? 'fill' : ''}${v === k ? ' on' : ''}`} onClick={() => { setRating(date, m.key, { v: v === k ? null : k }); haptic('tick'); }}>{k}</button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <button className="jw-write" onClick={() => setWriting(true)}>
        <Icon name="edit" size={17} /> {moments ? `${plural(moments, 'moment')} written` : 'Write about today'}
      </button>
      {sheet}
    </section>
  );
}

/* ---------- Body: sleep score, weight, steps ---------- */

const lb = (v) => (Math.round(v * 10) / 10).toFixed(1);

function useBody(date) {
  const health = useKind('health');
  const weights = useKind('weight');
  const byDate = useMemo(() => Object.fromEntries(health.map((h) => [h.date, h])), [health]);
  const scores = useMemo(() => scoreAll(Object.fromEntries(health.filter((h) => h.sleepMin).map((h) => [h.date, h]))), [health]);
  const w = useMemo(() => weights.filter((x) => x.date <= date).sort((a, b) => a.date.localeCompare(b.date)).at(-1) || null, [weights, date]);
  return { byDate, scores, w, day: byDate[date] || {}, score: scores[date] || null };
}

/** The day page asks this first, so a half card next to it knows whether it has a partner. */
export function useBodyReady(date) {
  const { day, score, w } = useBody(date);
  return !!(score || w || day.steps);
}

export function BodyWidget({ date }) {
  const b = useBody(date);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="card mini-card body-mini" onClick={() => setOpen(true)} aria-label="Sleep, weight and steps. Open the week">
        <span className="mc-head">Body<Icon name="body" size={19} /></span>
        <span className="bm-row"><span>Sleep</span><b>{b.score ? b.score.score : '–'}</b></span>
        <span className="bm-row"><span>Weight</span><b>{b.w ? lb(b.w.lbs) : '–'}</b></span>
        <span className="bm-row"><span>Steps</span><b>{b.day.steps ? b.day.steps.toLocaleString() : '–'}</b></span>
      </button>
      {open && <BodySheet date={date} b={b} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The last 7 days at a glance, and a spot to log today's weight. The full pages are in fit+. */
function BodySheet({ date, b, onClose }) {
  const today = todayISO();
  const weights = useKind('weight');
  const byWeight = useMemo(() => Object.fromEntries(weights.map((w) => [w.date, w.lbs])), [weights]);
  const [lbs, setLbs] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const pounds = days.map((d) => byWeight[d]).filter(Boolean);
  const lo = Math.min(...pounds) - 1;
  const span = Math.max(...pounds) + 0.5 - lo;
  const save = (e) => {
    e.preventDefault();
    if (!lbs) return;
    put('weight', { id: idFor(`w:${today}`), date: today, lbs: +lbs });
    setLbs('');
    toast('Weight logged');
  };
  const rows = [
    { title: 'Sleep score', big: b.score ? b.score.score : '–', note: b.day.sleepMin ? `${fmtDur(b.day.sleepMin)} asleep` : 'No sleep recorded', v: (d) => b.scores[d] && b.scores[d].score, h: (v) => v, txt: (v) => v, c: 'var(--lilac)' },
    { title: 'Weight', big: b.w ? lb(b.w.lbs) : '–', note: pounds.length ? `7-day average ${lb(pounds.reduce((a, x) => a + x, 0) / pounds.length)} lb` : 'No weigh-ins this week', v: (d) => byWeight[d], h: (v) => ((v - lo) / span) * 100, txt: (v) => Math.round(v), c: 'var(--coral)' },
    { title: 'Steps', big: b.day.steps ? b.day.steps.toLocaleString() : '–', note: 'Full bar is 10,000', v: (d) => b.byDate[d] && b.byDate[d].steps, h: (v) => v / 100, txt: (v) => `${(v / 1000).toFixed(1)}k`, c: 'var(--sky)' },
  ];
  return (
    <Sheet title="Body" onClose={onClose}>
      {rows.map((r) => (
        <section key={r.title} className="bs" style={{ '--c': r.c }}>
          <div className="bs-head"><div><span className="label">{r.title}</span><b>{r.big}</b></div><span className="muted small">{r.note}</span></div>
          <div className="bs-week">
            {days.map((d) => {
              const v = r.v(d);
              return (
                <div key={d} className={d === date ? 'cur' : ''}>
                  <small>{v ? r.txt(v) : '–'}</small>
                  <span><i style={{ height: v ? `${Math.max(6, Math.min(100, r.h(v)))}%` : 0 }} /></span>
                  <small>{fmt(d, { weekday: 'narrow' })}</small>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <form className="inline" onSubmit={save}>
        <input id="lbs" className="input" type="number" inputMode="decimal" step="0.1" min="50" max="600" value={lbs} onChange={(e) => setLbs(e.target.value)} placeholder="Today’s weight (lb)" />
        <button className="btn">Log</button>
      </form>
      <p className="hint">Sleep stages, weight trends and more are in fit+, under Progress → Body.</p>
    </Sheet>
  );
}
