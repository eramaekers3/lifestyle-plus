// POST /api/check — checks off tasks from the iPhone widgets.
//   Header:  Authorization: Bearer <this phone's lifestyle+ key>
//   Body:    { "checks": [{ "id": "<task>", "step": "<step, if it has them>", "at": "<ISO time>" }] }
// Safe to send twice: anything already finished is left alone.
import { bearer, hasDb, serverDb, userForKey } from './_server.js';
import { checkOff } from '../src/lib/checkoff.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Only well-formed checks, in the order they were tapped. */
export function readChecks(body, now = new Date()) {
  const list = body && Array.isArray(body.checks) ? body.checks.slice(0, 50) : [];
  return list
    .filter((c) => c && typeof c.id === 'string' && UUID.test(c.id) && !Number.isNaN(Date.parse(c.at)))
    .map((c) => ({ id: c.id, step: typeof c.step === 'string' ? c.step : null, at: new Date(Math.min(Date.parse(c.at), now.getTime())).toISOString() }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!hasDb()) return res.status(500).json({ error: 'The server is missing its Supabase keys.' });

  const db = serverDb();
  const who = await userForKey(db, bearer(req));
  if (who.error) return res.status(401).json({ error: who.error });

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const checks = readChecks(body);
  if (!checks.length) return res.status(400).json({ error: 'Nothing to check off.' });

  const { data, error } = await db
    .from('records')
    .select('id, data')
    .eq('user_id', who.userId)
    .eq('kind', 'task')
    .eq('deleted', false)
    .in('id', [...new Set(checks.map((c) => c.id))]);
  if (error) return res.status(500).json({ error: `Couldn’t read your stack: ${error.message}` });

  const tasks = new Map((data || []).map((r) => [r.id, r.data]));
  const changed = new Set();
  for (const c of checks) {
    const changes = checkOff(tasks.get(c.id), c);
    if (!changes) continue;
    tasks.set(c.id, { ...tasks.get(c.id), ...changes });
    changed.add(c.id);
  }
  if (changed.size) {
    const now = new Date().toISOString();
    const rows = [...changed].map((id) => ({ id, user_id: who.userId, kind: 'task', data: tasks.get(id), updated_at: now, deleted: false }));
    const { error: failed } = await db.from('records').upsert(rows);
    if (failed) return res.status(500).json({ error: `Saving failed: ${failed.message}` });
  }
  return res.status(200).json({ ok: true, changed: changed.size });
}
