// POST /api/push-tick
// Called once a minute by a Supabase cron job (see supabase/push.sql). Works out which
// notifications are due for each person with notifications turned on, and sends them.
//   Header: Authorization: Bearer <CRON_SECRET>
import { hasDb, hasPushKeys, serverDb, sendTo } from './_server.js';
import { dueNotifications, needsSchool, needsSelf, hasJournal, habitsNotDone, addDays } from './_push-core.js';
import { readCalendar } from './_calendar-core.js';
import { toItem, localParts } from '../src/lib/school.js';

const { CRON_SECRET } = process.env;


async function forUser(db, userId, subs, now) {
  const tz = subs[0].tz || 'America/Chicago';
  const { date } = localParts(now, tz);

  const [{ data: settingsRows }, { data: blockRows }, { data: dayRows }] = await Promise.all([
    db.from('records').select('data').eq('user_id', userId).eq('kind', 'settings').eq('deleted', false).limit(1),
    db.from('records').select('data').eq('user_id', userId).eq('kind', 'block').eq('deleted', false).eq('data->>date', date),
    db.from('records').select('data').eq('user_id', userId).eq('kind', 'day').eq('deleted', false).eq('data->>date', date),
  ]);
  const settings = (settingsRows && settingsRows[0] && settingsRows[0].data) || {};
  const blocks = (blockRows || []).map((r) => r.data);
  const started = (dayRows || []).some((r) => r.data && r.data.startedAt);
  const shutDown = (dayRows || []).some((r) => r.data && r.data.shutdownAt);

  // Sundays: has next week been reviewed yet?
  let reviewed = true;
  if (new Date(`${date}T12:00:00Z`).getUTCDay() === 0) {
    const { data: weekRows } = await db.from('records').select('data').eq('user_id', userId).eq('kind', 'week').eq('deleted', false).eq('data->>week', addDays(date, 1));
    reviewed = (weekRows || []).some((r) => r.data && r.data.reviewedAt);
  }

  const taskIds = [...new Set(blocks.map((b) => b.taskId).filter(Boolean))];
  let tasksById = {};
  if (taskIds.length) {
    const { data } = await db.from('records').select('id, data').eq('user_id', userId).in('id', taskIds);
    tasksById = Object.fromEntries((data || []).map((r) => [r.id, r.data]));
  }

  let school = null;
  if (needsSchool(now, tz, settings)) {
    try {
      const feed = await readCalendar({ url: settings.canvas.url, source: 'canvas', from: date, to: addDays(date, 3) });
      const { data: doneRows } = await db.from('records').select('data').eq('user_id', userId).eq('kind', 'schooldone').eq('deleted', false);
      const recs = new Map((doneRows || []).map((r) => [r.data.uid, r.data]));
      const since = settings.canvas.since;
      school = feed.events
        .map((e) => toItem(e, tz))
        .filter(Boolean)
        .map((i) => {
          const rec = recs.get(i.id);
          return { ...i, done: rec ? rec.done !== false : !!since && i.date < since };
        });
    } catch (e) {
      console.log('canvas feed failed', e.message);
    }
  }

  // Tonight's journal and habits, only fetched when those reminders could go out.
  let journaled = true;
  let habitsLeft = [];
  if (needsSelf(now, tz, settings)) {
    const [{ data: jRows }, { data: hRows }, { data: logRows }, { data: monthRows }] = await Promise.all([
      db.from('records').select('data').eq('user_id', userId).eq('kind', 'journal').eq('deleted', false).eq('data->>date', date),
      db.from('records').select('data').eq('user_id', userId).eq('kind', 'habit').eq('deleted', false),
      db.from('records').select('data').eq('user_id', userId).eq('kind', 'habitlog').eq('deleted', false).eq('data->>date', date),
      db.from('records').select('data').eq('user_id', userId).eq('kind', 'habitmonth').eq('deleted', false).eq('data->>month', date.slice(0, 7)),
    ]);
    journaled = (jRows || []).some((r) => hasJournal(r.data));
    habitsLeft = habitsNotDone({
      date,
      habits: (hRows || []).map((r) => r.data),
      logs: (logRows || []).map((r) => r.data),
      months: (monthRows || []).map((r) => r.data),
    });
  }

  const notes = dueNotifications({ now, tz, settings, blocks, tasksById, started, school, shutDown, reviewed, journaled, habitsLeft });
  let sent = 0;
  for (const note of notes) {
    // Claim the key first; if it's already there, this one went out on an earlier tick.
    const { error } = await db.from('push_log').insert({ user_id: userId, key: note.key });
    if (error) continue;
    const n = await sendTo(db, subs, note);
    // Nothing got through (e.g. Apple's push server hiccuped): release the key so the next tick,
    // still inside the few-minute grace window, tries again.
    if (!n) await db.from('push_log').delete().eq('user_id', userId).eq('key', note.key);
    sent += n;
  }
  return sent;
}


export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!CRON_SECRET || req.headers.authorization !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Not allowed.' });
  if (!hasDb() || !hasPushKeys()) {
    return res.status(500).json({ error: 'The server is missing its Supabase or push keys.' });
  }
  const db = serverDb();
  const now = new Date();

  const { data: subs, error } = await db.from('push_subscriptions').select('*').order('updated_at', { ascending: false });
  if (error) return res.status(500).json({ error: 'Couldn’t read subscriptions. Is the push_subscriptions table set up?' });

  // fit+ and shoot+ share this table; their phones are theirs to notify.
  const byUser = new Map();
  for (const s of subs || []) if (!s.app || s.app === 'lifestyle') byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);

  let sent = 0;
  for (const [userId, list] of byUser) {
    try {
      sent += await forUser(db, userId, list, now);
    } catch (e) {
      console.log('push tick failed for a user', e.message);
    }
  }

  // Keep the send log short.
  if (now.getUTCMinutes() === 0) await db.from('push_log').delete().lt('sent_at', new Date(Date.now() - 3 * 864e5).toISOString());

  res.status(200).json({ users: byUser.size, sent });
}
