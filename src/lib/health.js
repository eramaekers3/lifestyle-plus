// Apple Health keys. The key itself is shown once; only its SHA-256 hash is stored in Supabase.
import { useEffect, useState } from 'react';
import { supabase } from '../supabase.js';
import { ask, isNative } from './native.js';

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const toB64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function getHealthKeyInfo() {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('health_tokens')
    .select('created_at, last_used_at')
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message.includes('health_tokens') ? 'The health_tokens table is missing. Run the SQL from the setup steps in Supabase.' : error.message);
  return data && data[0] ? data[0] : null;
}

async function newKey() {
  const token = `lph_${toB64url(crypto.getRandomValues(new Uint8Array(24)))}`;
  const hash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return { token, hash };
}

/** Replaces any existing key with a new one and returns it (shown to you once). */
export async function createHealthKey() {
  const { data: u } = await supabase.auth.getUser();
  if (!u || !u.user) throw new Error('Sign in first.');
  const { token, hash } = await newKey();
  const del = await supabase.from('health_tokens').delete().eq('user_id', u.user.id);
  if (del.error) throw new Error(del.error.message);
  const ins = await supabase.from('health_tokens').insert({ token_hash: hash, user_id: u.user.id });
  if (ins.error) throw new Error(ins.error.message);
  return token;
}

export async function deleteHealthKey() {
  const { data: u } = await supabase.auth.getUser();
  if (!u || !u.user) return;
  await supabase.from('health_tokens').delete().eq('user_id', u.user.id);
}

/* ---------- The iPhone app ----------
   It gets its own key (kept in the phone's Keychain), next to the Shortcut's, for Siri and for
   sending Apple Health numbers while the app is closed. */

async function givePhoneKey() {
  if (await ask('key.has')) return;
  const { data: u } = await supabase.auth.getUser();
  if (!u || !u.user) return;
  const { token, hash } = await newKey();
  const { error } = await supabase.from('health_tokens').insert({ token_hash: hash, user_id: u.user.id });
  if (error) throw new Error(error.message);
  await ask('key.set', { key: token });
}

/** Mount once: sets the phone up when you're signed in (signOut in store.js takes the key away). */
export function usePhoneKey(email) {
  useEffect(() => {
    if (isNative && email) givePhoneKey().catch(() => {});
  }, [email]);
}

/** Apple Health in the iPhone app: { on, at, busy, error, connect, sync, off }. */
export function useNativeHealth() {
  const [s, set] = useState({ on: false, at: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (isNative) ask('health.state').then(set, () => {});
  }, []);
  const run = (name) => async () => {
    setBusy(true);
    setError('');
    try {
      if (name !== 'health.off') await givePhoneKey();
      set(await ask(name));
    } catch (e) {
      setError(e.message);
      ask('health.state').then(set, () => {});
    }
    setBusy(false);
  };
  return { ...s, busy, error, connect: run('health.connect'), sync: run('health.sync'), off: run('health.off') };
}
