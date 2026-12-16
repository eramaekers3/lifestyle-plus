import { useMemo, useState } from 'react';
import { useKind } from '../store.js';
import { addDays, fmtDur, todayISO } from '../lib/dates.js';
import { scoreAll } from '../lib/sleepScore.js';
import { CAP, useCoins, useRewards } from '../lib/coins.js';
import { condition, deg, rainOutlook, useWeather } from '../lib/weather.js';
import { Icon } from './ui.jsx';
import { ShopSheet } from './Coins.jsx';
import { WeatherSheet } from './Weather.jsx';

// Small stat cards for the day page. Each one shows nothing until it has something real to show.

function Mini({ title, icon, value, unit, note, bar, onOpen, href }) {
  const inner = (
    <>
      <span className="mc-head">{title}{icon && <Icon name={icon} size={19} />}</span>
      <span className="mc-val">{value}{unit && <small>{unit}</small>}</span>
      {note && <span className="mc-note">{note}</span>}
      {bar != null && <span className="mc-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, Math.min(100, bar))}%` }} /></span>}
    </>
  );
  return href ? <a className="card mini-card" href={href}>{inner}</a> : <button className="card mini-card" onClick={onOpen}>{inner}</button>;
}

const useHealthDays = () => {
  const health = useKind('health');
  return useMemo(() => Object.fromEntries(health.map((h) => [h.date, h])), [health]);
};

export function SleepMini({ date }) {
  const byDate = useHealthDays();
  const scores = useMemo(() => scoreAll(byDate), [byDate]);
  const s = scores[date];
  if (!s) return null;
  return <Mini title="Sleep" icon="moon" value={s.score} unit={fmtDur(byDate[date].sleepMin)} bar={s.score} href="#body" />;
}

/** Which small cards have something to show that day, so half cards pair up with ones that are really there. */
export function useMinisReady(date) {
  const h = useHealthDays()[date];
  const weights = useKind('weight');
  const { data } = useWeather();
  return {
    sleep: !!(h && h.sleepMin),
    steps: !!(h && h.steps),
    weight: weights.some((w) => w.date <= date),
    weather: !!(data && data.days.some((d) => d.date === date)),
    coins: date === todayISO(),
  };
}

const STEP_GOAL = 10000;
export function StepsMini({ date }) {
  const h = useHealthDays()[date];
  if (!h || !h.steps) return null;
  return <Mini title="Steps" icon="body" value={h.steps.toLocaleString()} bar={(h.steps / STEP_GOAL) * 100} href="#body" />;
}

export function WeightMini({ date }) {
  const weights = useKind('weight');
  const ws = useMemo(() => weights.filter((w) => w.date <= date).sort((a, b) => a.date.localeCompare(b.date)), [weights, date]);
  const last = ws.at(-1);
  if (!last) return null;
  const week = ws.filter((w) => w.date > addDays(date, -7));
  const avg = week.length ? week.reduce((a, w) => a + w.lbs, 0) / week.length : null;
  return <Mini title="Weight" value={last.lbs.toFixed(1)} unit="lb" note={avg ? `7-day average ${avg.toFixed(1)}` : null} href="#body" />;
}

export function CoinsMini() {
  const c = useCoins();
  const rewards = useRewards();
  const [open, setOpen] = useState(false);
  // The cheapest reward you can't get yet is the one to aim for.
  const goal = rewards.filter((r) => r.price > c.balance).sort((a, b) => a.price - b.price)[0];
  return (
    <>
      <Mini
        title="Coins" icon="coin" value={c.balance} unit={`+${c.today} today`}
        note={goal ? `${goal.price - c.balance} more for ${goal.name.toLowerCase()}` : 'Enough for anything'}
        bar={goal ? (c.balance / goal.price) * 100 : (c.balance / CAP) * 100}
        onOpen={() => setOpen(true)}
      />
      {open && <ShopSheet c={c} onClose={() => setOpen(false)} />}
    </>
  );
}

export function WeatherMini({ date }) {
  const { data } = useWeather();
  const [open, setOpen] = useState(false);
  const day = data && data.days.find((d) => d.date === date);
  if (!day) return null;
  const now = date === todayISO();
  const { label, icon } = condition(now ? data.now.code : day.code, now ? data.now.isDay : true);
  const rain = now && rainOutlook(data);
  return (
    <>
      <Mini title="Weather" icon={icon} value={deg(now ? data.now.temp : day.hi)} unit={`${deg(day.hi)} / ${deg(day.lo)}`} note={rain ? rain.short : label} onOpen={() => setOpen(true)} />
      {open && <WeatherSheet start={date} onClose={() => setOpen(false)} />}
    </>
  );
}
