// The iPhone app (ios/) shows this same site and adds `window.plusNative`. In Safari and the
// home-screen version it isn't there, and everything here does nothing.
const bridge = typeof window !== 'undefined' ? window.plusNative : undefined;

/** True inside the iPhone app. */
export const isNative = !!bridge;

/** Asks the phone to do something. Resolves with its answer; rejects with a readable message. */
export const ask = (name, args = {}) =>
  bridge
    ? bridge.send(name, args).catch((e) => {
        throw new Error((e && e.message) || String(e));
      })
    : Promise.reject(new Error('Only in the iPhone app.'));

/** Same, for things where it doesn't matter if it fails. */
export const tell = (name, args = {}) => (bridge ? bridge.send(name, args).catch(() => null) : Promise.resolve(null));

/* ---------- Notifications from the server, in the iPhone app ----------
   Saved in push_subscriptions like the others, with an address of apns:<app id>:<phone token>.
   api/_apns.js sends to those. */
const KEY = 'plus.push';
const saved = () => {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
};
const remember = (v) => {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
};

export const nativePush = {
  /** This phone's address if notifications are on, else ''. */
  address: saved,
  /** 'on' | 'off' | 'blocked' */
  state: async () => {
    const p = await ask('push.state').catch(() => 'default');
    return p === 'denied' ? 'blocked' : p === 'granted' && saved() ? 'on' : 'off';
  },
  /** Asks permission and resolves with what to save: { endpoint, p256dh, auth }. */
  enable: async () => {
    if ((await ask('push.ask')) !== 'granted') return null;
    const { token, bundle } = await ask('push.token');
    const endpoint = `apns:${bundle}:${token}`;
    remember(endpoint);
    return { endpoint, p256dh: '', auth: '' };
  },
  forget: () => remember(''),
};
