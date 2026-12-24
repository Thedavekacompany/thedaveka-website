// Cloudflare Pages Function: POST /api/quotes-verify
// Confirms a TheDaveka Quotes Premium purchase with Google Play (server-side verification,
// as Google recommends). The app sends only the purchase token; nothing is stored or logged.
// Needs the Cloudflare Pages environment variable (secret) GOOGLE_PLAY_SERVICE_ACCOUNT
// (the service-account JSON key). Same behaviour as the Vercel version in api/quotes-verify.js.

const PACKAGE = 'com.thedaveka.quotes';
const PRODUCT = 'premium';
const ACTIVE_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'];
let cachedToken = null;
let cachedKey = null;

// Best-effort abuse guard (per running instance): at most 20 checks a minute per address.
const hits = new Map();
function tooMany(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
  return recent.length > 20;
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const b64url = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
};
const enc = (str) => new TextEncoder().encode(str);

async function signingKey(pem) {
  if (cachedKey && cachedKey.pem === pem) return cachedKey.key;
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  cachedKey = { pem, key };
  return key;
}

async function accessToken(sa) {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64url(enc(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(sa.private_key), enc(head + '.' + claim)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: head + '.' + claim + '.' + b64url(sig),
    }),
  });
  if (!r.ok) throw new Error('token ' + r.status);
  const j = await r.json();
  cachedToken = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (tooMany(request)) return json(429, { error: 'too_many_requests' });

  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const token = body && body.purchaseToken;
  if (typeof token !== 'string' || token.length < 10 || token.length > 4096 || !/^[A-Za-z0-9._\-:]+$/.test(token)) {
    return json(400, { error: 'bad_request' });
  }
  if (body.packageName !== undefined && body.packageName !== PACKAGE) return json(400, { error: 'bad_request' });

  const raw = env.GOOGLE_PLAY_SERVICE_ACCOUNT;
  if (!raw) return json(503, { error: 'not_configured' });

  try {
    const sa = JSON.parse(raw);
    const at = await accessToken(sa);
    const url = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PACKAGE +
      '/purchases/subscriptionsv2/tokens/' + encodeURIComponent(token);
    const r = await fetch(url, { headers: { authorization: 'Bearer ' + at } });
    if (r.status === 400 || r.status === 404 || r.status === 410) return json(200, { active: false, reason: 'unknown_token' });
    if (!r.ok) return json(502, { error: 'google_unavailable' });
    const s = await r.json();
    const items = (s.lineItems || []).filter((li) => li.productId === PRODUCT);
    const expiry = items.reduce((m, li) => Math.max(m, Date.parse(li.expiryTime || '') || 0), 0);
    const active = ACTIVE_STATES.includes(s.subscriptionState) && items.length > 0 && expiry > Date.now();
    return json(200, {
      active,
      state: s.subscriptionState || null,
      expiry: expiry ? new Date(expiry).toISOString() : null,
      testPurchase: Boolean(s.testPurchase),
    });
  } catch {
    return json(502, { error: 'verify_failed' });
  }
}
