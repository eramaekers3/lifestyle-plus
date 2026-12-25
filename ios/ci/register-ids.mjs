// Registers this app's IDs with Apple and turns on what they use. Safe to run again.
// Uses the same App Store Connect key as the upload; needs nothing installed.
import { sign } from 'node:crypto';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, BUNDLE_ID, APP_NAME, CAPABILITIES = '', EXTRA_IDS = '' } = process.env;
const b64 = (x) => Buffer.from(x).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = `${b64(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }))}.${b64(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }))}`;
const jwt = `${head}.${sign('sha256', Buffer.from(head), { key: ASC_KEY_P8, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;

async function api(path, body) {
  const res = await fetch(`https://api.appstoreconnect.apple.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path.split('?')[0]}: ${res.status} ${(data.errors || []).map((e) => e.detail).join(' ')}`);
  return data;
}

async function ensure(identifier, name, caps) {
  const found = (await api(`bundleIds?filter[identifier]=${identifier}&limit=200`)).data.find((b) => b.attributes.identifier === identifier);
  const id = (found || (await api('bundleIds', { data: { type: 'bundleIds', attributes: { identifier, name, platform: 'IOS' } } })).data).id;
  const have = new Set((await api(`bundleIds/${id}/bundleIdCapabilities`)).data.map((c) => c.attributes.capabilityType));
  for (const capabilityType of caps.filter((c) => !have.has(c))) {
    await api('bundleIdCapabilities', { data: { type: 'bundleIdCapabilities', attributes: { capabilityType, settings: [] }, relationships: { bundleId: { data: { type: 'bundleIds', id } } } } });
  }
  console.log(`${identifier}: ready`);
}

await ensure(BUNDLE_ID, APP_NAME, CAPABILITIES.split(',').filter(Boolean));
await ensure(`${BUNDLE_ID}.widgets`, `${APP_NAME} widgets`, []);
// The watch app and its complication: ".watchkitapp:HEALTHKIT"
for (const x of EXTRA_IDS.split(',').filter(Boolean)) {
  const [end, ...caps] = x.split(':');
  await ensure(`${BUNDLE_ID}${end}`, `${APP_NAME}${end.replace(/\./g, ' ')}`, caps);
}
const app = (await api(`apps?filter[bundleId]=${BUNDLE_ID}`)).data[0];
if (!app) {
  console.log(`::error::Apple doesn't have an app for ${BUNDLE_ID} yet. In App Store Connect choose Apps → + → New App, pick that bundle ID, then run this again.`);
  process.exit(1);
}
