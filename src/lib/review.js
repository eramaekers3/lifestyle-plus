// The end of the day (shutdown). A day's record (kind 'day', one per date) holds shutdownAt.
import { put, get, useRecord } from '../store.js';
import { idFor } from './ids.js';
import { todayISO } from './dates.js';

export const dayId = (date) => idFor(`day:${date}`);

export function useShutDown(date = todayISO()) {
  const rec = useRecord(dayId(date));
  return !!(rec && rec.shutdownAt);
}

export function shutDown(date = todayISO()) {
  const id = dayId(date);
  put('day', { ...(get(id) || {}), id, date, shutdownAt: new Date().toISOString() });
}
