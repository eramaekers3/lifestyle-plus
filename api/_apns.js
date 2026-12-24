// Sends notifications to the iPhone app through Apple. Phones using it are saved with an endpoint of
// apns:<app id>:<token>; everything else goes through Web Push as before.
// Env: APNS_KEY (the .p8 file's text), APNS_KEY_ID, APPLE_TEAM_ID.
import { connect } from 'node:http2';
import { sign } from 'node:crypto';

const { APNS_KEY, APNS_KEY_ID, APPLE_TEAM_ID } = process.env;
export const isApns = (s) => String(s.endpoint).startsWith('apns:');

let jwt = null;
function token() {
  const now = Math.floor(Date.now() / 1000);
  if (jwt && now - jwt.at < 2400) return jwt.text; // Apple wants the same one reused for 20 to 60 minutes
  const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const head = `${b64({ alg: 'ES256', kid: APNS_KEY_ID })}.${b64({ iss: APPLE_TEAM_ID, iat: now })}`;
  const key = APNS_KEY.replace(/\\n/g, '\n');
  jwt = { at: now, text: `${head}.${sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}` };
  return jwt.text;
}

/** What Apple gets. Exported so it can be checked without sending. */
export function apnsRequest(sub, note, ttl = 600) {
  const [, topic, device] = sub.endpoint.split(':');
  return {
    headers: {
      ':method': 'POST',
      ':path': `/3/device/${device}`,
      'apns-topic': topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + ttl),
      // A new one replaces the last of its kind.
      'apns-collapse-id': Buffer.from(String(note.tag || note.key || 'note')).toString('base64url').slice(0, 64),
    },
    body: JSON.stringify({ aps: { alert: { title: note.title, body: note.body || '' }, sound: 'default' }, url: note.url || '/' }),
  };
}

/** Resolves { sent, gone: [endpoints whose app was removed] }. */
export async function sendApns(subs, note, ttl) {
  if (!subs.length) return { sent: 0, gone: [] };
  if (!APNS_KEY || !APNS_KEY_ID || !APPLE_TEAM_ID) {
    console.log('iPhone app notification skipped: APNS_KEY, APNS_KEY_ID or APPLE_TEAM_ID is missing');
    return { sent: 0, gone: [] };
  }
  const gone = [];
  let sent = 0;
  let auth;
  try {
    auth = `bearer ${token()}`;
  } catch (e) {
    console.log('APNS_KEY could not be read', e.message);
    return { sent: 0, gone };
  }
  const apple = connect('https://api.push.apple.com');
  apple.on('error', (e) => console.log('apns connection failed', e.message));
  try {
    await Promise.all(
      subs.map(
        (s) =>
          new Promise((done) => {
            const { headers, body } = apnsRequest(s, note, ttl);
            const req = apple.request({ ...headers, authorization: auth });
            let status = 0;
            let text = '';
            req.setTimeout(8000, () => req.close());
            req.on('response', (h) => (status = h[':status']));
            req.on('data', (d) => (text += d));
            req.on('error', () => {});
            req.on('close', () => {
              if (status === 200) sent++;
              else if (status === 410 || /BadDeviceToken|Unregistered/.test(text)) gone.push(s.endpoint);
              else console.log('apns failed', status, text);
              done();
            });
            req.end(body);
          })
      )
    );
  } finally {
    apple.close();
  }
  return { sent, gone };
}
