import { useState } from 'react';
import { todayISO } from '../lib/dates.js';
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

/** Which small cards have something to show that day, so half cards pair up with ones that are really there. */
export function useMinisReady(date) {
  const { data } = useWeather();
  return {
    weather: !!(data && data.days.some((d) => d.date === date)),
    coins: date === todayISO(),
  };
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
