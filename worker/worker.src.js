/**
 * image-hub — a small, free image service.
 *
 *   GET  /i/<name>          serve an image (edge cache -> jsDelivr -> GitHub raw)
 *   GET  /admin             admin page (HTTP Basic auth, ADMIN_PASSWORD)
 *   GET  /api/list          every uploaded image with its URLs
 *   POST /api/upload        multipart: orig, full, v800, v400, name, w, h
 *   GET  /api/stats         request counts from Cloudflare's own analytics
 *   GET  /health
 *
 * Files live in a public GitHub repo, named by a content hash, and are served
 * through jsDelivr. Nothing here needs a paid product.
 */

const REPO = 'ybgh9hc8hm-source/image-hub';
const BRANCH = 'main';
const JSD = 'https://cdn.jsdelivr.net/gh/' + REPO + '@' + BRANCH + '/img/';
const RAW = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/img/';
const GHAPI = 'https://api.github.com/repos/' + REPO;
const SCRIPT = 'image-hub';

const ADMIN_HTML = __ADMIN_HTML__;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path.startsWith('/i/')) return await serveImage(request, env, ctx, path.slice(3));

      if (path === '/admin' || path === '/admin/') {
        if (!authorized(request, env)) return authChallenge();
        return new Response(ADMIN_HTML, {
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
        });
      }

      if (path.startsWith('/api/')) {
        if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401, { 'www-authenticate': 'Basic realm="image-hub", charset="UTF-8"' });
        if (path === '/api/list') return await listImages(env, url.origin);
        if (path === '/api/upload') {
          if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
          return await upload(request, env);
        }
        if (path === '/api/stats') return await stats(env);
        return json({ error: 'not found' }, 404);
      }

      if (path === '/' || path === '') return Response.redirect(url.origin + '/admin', 302);
      if (path === '/health') return json({ ok: true, repo: REPO });
      return new Response('not found', { status: 404 });
    } catch (err) {
      return json({ error: String((err && err.message) || err) }, 500);
    }
  }
};

/* ---------- serving ---------- */

async function serveImage(request, env, ctx, name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(name) || name.includes('..')) {
    return new Response('bad name', { status: 400 });
  }
  const isHead = request.method === 'HEAD';
  const key = new Request('https://img-hub-cache.internal/i/' + name.toLowerCase(), { method: 'GET' });
  const cache = caches.default;

  let hit = await cache.match(key);
  if (hit) {
    const inm = request.headers.get('if-none-match');
    const etag = hit.headers.get('etag');
    if (inm && etag && inm === etag) return new Response(null, { status: 304, headers: hit.headers });
    return reheader(hit, 'edge', isHead);
  }

  let res = await fetch(JSD + name, { cf: { cacheEverything: false } });
  let source = 'jsdelivr';
  if (!res.ok) {
    res = await fetch(RAW + name);
    source = 'origin';
  }
  if (!res.ok) {
    return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } });
  }

  const body = await res.arrayBuffer();
  const headers = new Headers();
  headers.set('content-type', res.headers.get('content-type') || contentType(name));
  headers.set('cache-control', res.headers.get('cache-control') || 'public, max-age=31536000, immutable');
  const etag = res.headers.get('etag');
  if (etag) headers.set('etag', etag);
  const lm = res.headers.get('last-modified');
  if (lm) headers.set('last-modified', lm);
  headers.set('access-control-allow-origin', '*');
  headers.set('x-img-source', source);

  const out = new Response(isHead ? null : body, { status: 200, headers });

  if (!isHead) {
    const cacheHeaders = new Headers(headers);
    cacheHeaders.set('cache-control', 'public, max-age=31536000, immutable');
    cacheHeaders.delete('x-img-source');
    ctx.waitUntil(cache.put(key, new Response(body, { status: 200, headers: cacheHeaders })));
  }
  return out;
}

function reheader(res, source, isHead) {
  const headers = new Headers(res.headers);
  headers.set('x-img-source', source);
  return isHead ? new Response(null, { status: 200, headers }) : new Response(res.body, { status: 200, headers });
}

function contentType(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  return ({ webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif' })[ext] || 'application/octet-stream';
}

/* ---------- listing ---------- */

async function listImages(env, origin) {
  const treeRes = await gh(env, '/git/trees/' + BRANCH + '?recursive=1');
  if (!treeRes.ok) return json({ error: 'github tree failed', status: treeRes.status, detail: (await treeRes.text()).slice(0, 300) }, 502);
  const tree = await treeRes.json();

  const map = new Map();
  let totalBytes = 0;
  for (const f of tree.tree || []) {
    if (f.type !== 'blob' || !f.path.startsWith('img/')) continue;
    const base = f.path.slice(4);
    const m = base.match(/^([0-9a-f]{6,64})(?:-(\d+))?\.([a-z0-9]+)$/i);
    if (!m) continue;
    const hash = m[1].toLowerCase();
    const slot = m[2] || 'full';
    const entry = map.get(hash) || { hash, sizes: {} };
    entry.sizes[slot] = { name: base, bytes: f.size || 0 };
    map.set(hash, entry);
    totalBytes += f.size || 0;
  }

  let meta = {};
  const metaRes = await gh(env, '/contents/meta/index.json?ref=' + BRANCH);
  if (metaRes.ok) {
    try {
      const j = await metaRes.json();
      meta = JSON.parse(new TextDecoder().decode(unb64(j.content)));
    } catch (e) { meta = {}; }
  }

  const images = [...map.values()].map((e) => {
    const m = meta[e.hash] || {};
    return {
      hash: e.hash,
      name: m.name || '',
      ts: m.ts || '',
      w: m.w || null,
      h: m.h || null,
      bytes: e.sizes.full ? e.sizes.full.bytes : 0,
      full: e.sizes.full ? origin + '/i/' + e.sizes.full.name : null,
      w800: e.sizes['800'] ? origin + '/i/' + e.sizes['800'].name : null,
      w400: e.sizes['400'] ? origin + '/i/' + e.sizes['400'].name : null
    };
  }).sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));

  return json({ count: images.length, totalBytes, repo: REPO, images });
}

/* ---------- upload ---------- */

async function upload(request, env) {
  const form = await request.formData();
  const orig = form.get('orig');
  if (!orig || typeof orig === 'string') return json({ error: 'missing "orig" file part' }, 400);

  const buf = await orig.arrayBuffer();
  if (buf.byteLength === 0) return json({ error: 'empty file' }, 400);
  if (buf.byteLength > 12 * 1024 * 1024) return json({ error: 'file too large: 12 MB max' }, 413);

  const digest = await crypto.subtle.digest('SHA-256', buf);
  const hash = toHex(digest).slice(0, 20);
  const origin = new URL(request.url).origin;

  if (await ghExists(env, 'img/' + hash + '.webp')) {
    return json({ hash, existed: true, ...urls(origin, hash) });
  }

  const parts = [
    [hash + '.webp', form.get('full')],
    [hash + '-800.webp', form.get('v800')],
    [hash + '-400.webp', form.get('v400')]
  ].filter(([, f]) => f && typeof f !== 'string');

  if (!parts.length) return json({ error: 'need "full" (webp) at least' }, 400);

  await Promise.all(parts.map(async ([name, file]) => {
    const bytes = await file.arrayBuffer();
    const r = await gh(env, '/contents/img/' + name, {
      method: 'PUT',
      body: JSON.stringify({ message: 'add img/' + name, content: b64(bytes), branch: BRANCH })
    });
    if (!r.ok) throw new Error('github put ' + name + ': ' + r.status + ' ' + (await r.text()).slice(0, 200));
  }));

  const metaName = String(form.get('name') || '').slice(0, 200);
  const w = Number(form.get('w')) || null;
  const h = Number(form.get('h')) || null;
  await updateMeta(env, hash, { name: metaName, ts: new Date().toISOString(), w, h });

  return json({ hash, existed: false, bytes: buf.byteLength, ...urls(origin, hash) });
}

function urls(origin, hash) {
  return {
    url: origin + '/i/' + hash + '.webp',
    url800: origin + '/i/' + hash + '-800.webp',
    url400: origin + '/i/' + hash + '-400.webp'
  };
}

async function updateMeta(env, hash, record) {
  const path = '/contents/meta/index.json';
  for (let attempt = 0; attempt < 2; attempt++) {
    let sha = null;
    let index = {};
    const cur = await gh(env, path + '?ref=' + BRANCH);
    if (cur.ok) {
      const j = await cur.json();
      sha = j.sha;
      try { index = JSON.parse(new TextDecoder().decode(unb64(j.content))); } catch (e) { index = {}; }
    }
    index[hash] = record;
    const body = { message: 'meta: ' + hash, content: b64(new TextEncoder().encode(JSON.stringify(index, null, 1))), branch: BRANCH };
    if (sha) body.sha = sha;
    const put = await gh(env, path, { method: 'PUT', body: JSON.stringify(body) });
    if (put.ok) return;
    if (put.status !== 409 && put.status !== 422) return;
  }
}

/* ---------- stats ---------- */

async function stats(env) {
  if (!env.CF_TOKEN || !env.CF_ACCOUNT) {
    return json({ available: false, reason: 'CF_TOKEN / CF_ACCOUNT secret not set' });
  }
  const now = new Date();
  const since24 = new Date(now.getTime() - 24 * 3600 * 1000);
  const since7 = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const iso = (d) => d.toISOString().slice(0, 19) + 'Z';

  const query = 'query($acct:String!,$script:String!,$since:Time!,$until:Time!){' +
    'viewer{accounts(filter:{accountTag:$acct}){' +
    'workersInvocationsAdaptive(limit:1000,filter:{scriptName:$script,datetime_geq:$since,datetime_leq:$until})' +
    '{dimensions{date} sum{requests errors subrequests}}}}}';

  const run = async (since) => {
    const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.CF_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { acct: env.CF_ACCOUNT, script: env.SCRIPT_NAME || SCRIPT, since: iso(since), until: iso(now) } })
    });
    const j = await r.json();
    if (j.errors && j.errors.length) throw new Error('analytics: ' + JSON.stringify(j.errors).slice(0, 300));
    const rows = (j.data && j.data.viewer && j.data.viewer.accounts && j.data.viewer.accounts[0] && j.data.viewer.accounts[0].workersInvocationsAdaptive) || [];
    return rows;
  };

  const sum = (rows) => rows.reduce((acc, r) => {
    const s = (r && r.sum) || {};
    acc.requests += s.requests || 0;
    acc.errors += s.errors || 0;
    acc.subrequests += s.subrequests || 0;
    return acc;
  }, { requests: 0, errors: 0, subrequests: 0 });

  const rows24 = await run(since24);
  const rows7 = await run(since7);
  const daily = {};
  for (const r of rows7) {
    const d = (r.dimensions && r.dimensions.date) || 'unknown';
    const s = (r.sum && r.sum.requests) || 0;
    daily[d] = (daily[d] || 0) + s;
  }

  return json({
    available: true,
    script: env.SCRIPT_NAME || SCRIPT,
    last24h: sum(rows24),
    last7d: sum(rows7),
    daily: Object.keys(daily).sort().map((d) => ({ date: d, requests: daily[d] })),
    source: 'Cloudflare Workers analytics (GraphQL), this script only'
  });
}

/* ---------- helpers ---------- */

async function gh(env, path, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('authorization', 'Bearer ' + env.GITHUB_TOKEN);
  headers.set('accept', 'application/vnd.github+json');
  headers.set('user-agent', 'image-hub-worker');
  if (init.body) headers.set('content-type', 'application/json');
  return fetch(GHAPI + path, { ...init, headers });
}

async function ghExists(env, path) {
  const r = await gh(env, '/contents/' + path + '?ref=' + BRANCH);
  return r.ok;
}

function authorized(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const h = request.headers.get('authorization') || '';
  if (!/^basic /i.test(h)) return false;
  let dec = '';
  try { dec = atob(h.slice(6).trim()); } catch (e) { return false; }
  const i = dec.indexOf(':');
  if (i < 0) return false;
  return equal(dec.slice(i + 1), env.ADMIN_PASSWORD);
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function authChallenge() {
  return new Response('Authentication required', {
    status: 401,
    headers: { 'www-authenticate': 'Basic realm="image-hub", charset="UTF-8"', 'content-type': 'text/plain' }
  });
}

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj, null, 1), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
  });
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

function unb64(str) {
  const bin = atob(String(str).replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
