/**
 * image-hub — the image engine for his sites.
 *
 * Public images never pass through this Worker: they are served straight from
 * cdn.jsdelivr.net. The Worker is the admin page, the upload/delete API, the
 * catalogue across projects, and a compatibility redirect for old /i/ URLs.
 *
 * Repos: img-<project> (public) and img-<project>-private (private).
 * Files over 20 MB go to GitHub Releases instead of the CDN path.
 * Private files are served only at /s/<project>/<file>?t=<expiring signature>.
 */
const OWNER = 'ybgh9hc8hm-source';
const BRANCH = 'main';
const GH = 'https://api.github.com';
const UPL = 'https://uploads.github.com';
const CDN = 'https://cdn.jsdelivr.net/gh/';
const SCRIPT = 'image-hub';
const MAX_CDN = 20 * 1024 * 1024;
const PREFIX = 'img-';
const ADMIN_HTML = __ADMIN_HTML__;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/health') return json({ ok: true, engine: 'image-hub' });

      if (p === '/admin' || p === '/') {
        if (!(await authed(req, env))) return new Response(LOGIN_HTML, { headers: htmlHeaders() });
        return new Response(ADMIN_HTML, { headers: htmlHeaders() });
      }
      if (p === '/api/login' && req.method === 'POST') return await login(req, env);
      if (p === '/api/logout') return new Response('bye', { headers: { 'set-cookie': 'ih=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } });

      if (p.startsWith('/s/')) return await servePrivate(req, env, p.slice(3), url.searchParams.get('t'));
      if (p.startsWith('/i/')) return legacyRedirect(p.slice(3));

      if (p.startsWith('/api/')) {
        if (!(await authed(req, env))) return json({ error: 'unauthorized' }, 401);
        if (p === '/api/list') return await list(env, url.origin);
        if (p === '/api/upload' && req.method === 'POST') return await upload(req, env);
        if (p === '/api/delete' && req.method === 'POST') return await del(req, env);
        if (p === '/api/sign' && req.method === 'POST') return await sign(req, env, url.origin);
        if (p === '/api/stats') return await stats(env);
        return json({ error: 'not found' }, 404);
      }
      return new Response('not found', { status: 404 });
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500);
    }
  }
};

/* ---------------- public / legacy ---------------- */

function legacyRedirect(rest) {
  const parts = rest.split('/').filter(Boolean);
  const project = parts.length > 1 ? parts.shift() : 'default';
  const file = parts.join('/');
  if (!slug(project) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(file)) return new Response('bad url', { status: 400 });
  return new Response(null, {
    status: 302,
    headers: { location: CDN + OWNER + '/' + repoName(project) + '@' + BRANCH + '/' + file, 'cache-control': 'public, max-age=3600' }
  });
}

/* ---------------- private ---------------- */

async function servePrivate(req, env, rest, token) {
  const parts = rest.split('/');
  if (parts.length !== 2) return new Response('not found', { status: 404 });
  const [project, file] = parts;
  if (!slug(project) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(file)) return new Response('not found', { status: 404 });
  if (!(await checkToken(env, token, project + '/' + file))) return new Response('not found', { status: 404 });
  const repo = repoName(project, true);
  const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/' + file + '?ref=' + BRANCH, { headers: { accept: 'application/vnd.github.raw' } });
  if (!r.ok) return new Response('not found', { status: 404 });
  return new Response(r.body, {
    status: 200,
    headers: { 'content-type': /^image\//i.test(r.headers.get('content-type') || '') ? r.headers.get('content-type') : ctype(file), 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex' }
  });
}

/* ---------------- upload ---------------- */

async function upload(req, env) {
  const form = await req.formData();
  const orig = form.get('orig');
  const project = String(form.get('project') || '').trim().toLowerCase();
  const isPrivate = String(form.get('visibility') || 'public') === 'private';
  if (!slug(project)) return json({ error: 'project must be a-z, 0-9 and dashes' }, 400);
  if (!orig || typeof orig === 'string') return json({ error: 'missing "orig"' }, 400);

  const buf = await orig.arrayBuffer();
  if (!buf.byteLength) return json({ error: 'empty file' }, 400);
  if (buf.byteLength > 200 * 1024 * 1024) return json({ error: 'file too large: 200 MB max' }, 413);

  const hash = toHex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 20);
  const repo = repoName(project, isPrivate);
  await ensureRepo(env, repo, isPrivate);

  const origin = new URL(req.url).origin;
  const name = String(form.get('name') || 'file').slice(0, 200);
  const w = Number(form.get('w')) || null;
  const h = Number(form.get('h')) || null;


  const big = buf.byteLength > MAX_CDN;
  let meta;

  if (big) {
    const ext = extOf(name) || '.bin';
    const asset = hash + ext;
    const url = await releaseAsset(env, repo, hash, asset, buf, name);
    meta = { name, ts: new Date().toISOString(), w, h, route: 'release', bytes: buf.byteLength, url, asset };
  } else {
    const parts = [
      [hash + '.webp', form.get('full')],
      [hash + '-800.webp', form.get('v800')],
      [hash + '-400.webp', form.get('v400')]
    ].filter(([, f]) => f && typeof f !== 'string');
    if (!parts.length) return json({ error: 'need "full" (webp); big files go to the release path automatically' }, 400);
    let anyNew = false;
    for (const [n, file] of parts) {
      const wrote = await putFile(env, repo, n, await file.arrayBuffer());
      anyNew = anyNew || wrote;
    }
    if (!anyNew) {
      return json({ hash, project, route: isPrivate ? 'private' : 'jsdelivr', existed: true, ...urlsFor(origin, project, hash, isPrivate) });
    }
    meta = { name, ts: new Date().toISOString(), w, h, route: isPrivate ? 'private' : 'jsdelivr', bytes: buf.byteLength };
  }

  await metaPut(env, repo, hash, meta);
  return json({ hash, project, route: meta.route, existed: false, bytes: buf.byteLength, ...urlsFor(origin, project, hash, isPrivate, meta.url) });
}

function urlsFor(origin, project, hash, isPrivate, releaseUrl) {
  if (releaseUrl) return { url: releaseUrl, thumb: null };
  if (isPrivate) return { url: origin + '/s/' + project + '/' + hash + '.webp', thumb: origin + '/s/' + project + '/' + hash + '-400.webp' };
  const base = CDN + OWNER + '/' + repoName(project) + '@' + BRANCH + '/';
  return { url: base + hash + '.webp', thumb: base + hash + '-400.webp', url800: base + hash + '-800.webp' };
}

async function releaseAsset(env, repo, hash, asset, buf, label) {
  const tag = 'asset-' + hash;
  const base = '/repos/' + OWNER + '/' + repo;
  let relJson = null;
  const found = await gh(env, base + '/releases/tags/' + tag);
  if (found.ok) relJson = await found.json();
  if (!relJson || !relJson.id) {
    const c = await gh(env, base + '/releases', {
      method: 'POST',
      body: JSON.stringify({ tag_name: tag, name: String(label).slice(0, 120), body: 'image-hub asset ' + hash })
    });
    if (!c.ok) throw new Error('release create: ' + c.status + ' ' + (await c.text()).slice(0, 160));
    relJson = await c.json();
  }
  if (!relJson || !relJson.id) throw new Error('release has no id');
  const listRes = await gh(env, base + '/releases/' + relJson.id + '/assets?per_page=100');
  const have = listRes.ok ? await listRes.json() : [];
  if (!have.some((a) => a.name === asset)) {
    const up = await fetch(UPL + base + '/releases/' + relJson.id + '/assets?name=' + encodeURIComponent(asset), {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.GITHUB_TOKEN, 'content-type': 'application/octet-stream', 'user-agent': 'image-hub' },
      body: buf
    });
    if (!up.ok && up.status !== 422) throw new Error('asset upload: ' + up.status + ' ' + (await up.text()).slice(0, 160));
  }
  return 'https://github.com' + base + '/releases/download/' + tag + '/' + asset;
}

/* ---------------- catalogue ---------------- */

async function list(env, origin) {
  const reposRes = await gh(env, '/user/repos?per_page=100&affiliation=owner&sort=updated');
  if (!reposRes.ok) return json({ error: 'repo list failed: ' + reposRes.status }, 502);
  const repos = (await reposRes.json()).filter((r) => r.name.startsWith(PREFIX)).map((r) => r.name);

  const projects = {};
  const images = [];
  await Promise.all(repos.map(async (repo) => {
    const isPrivate = repo.endsWith('-private');
    const project = repo.slice(PREFIX.length).replace(/-private$/, '');
    projects[project] = { project, private: isPrivate };
    const [treeRes, meta] = await Promise.all([
      gh(env, '/repos/' + OWNER + '/' + repo + '/git/trees/' + BRANCH + '?recursive=1'),
      metaGet(env, repo)
    ]);
    if (!treeRes.ok) return;
    const tree = await treeRes.json();
    const seen = new Map();
    for (const f of tree.tree || []) {
      if (f.type !== 'blob') continue;
      const m = f.path.match(/^([0-9a-f]{6,64})(?:-(\d+))?\.(webp|png|jpe?g|gif|avif|svg)$/i);
      if (!m) continue;
      const hash = m[1].toLowerCase();
      if (m[2]) continue;
      seen.set(hash, f.size || 0);
    }
    for (const [h, mm] of Object.entries(meta)) {
      if (mm && mm.route === 'release' && !seen.has(h)) seen.set(h, mm.bytes || 0);
    }
    for (const [hash, bytes] of seen) {
      const mm = meta[hash] || {};
      const route = mm.route || (isPrivate ? 'private' : 'jsdelivr');
      const u = route === 'release'
        ? { url: mm.url || null, thumb: null }
        : urlsFor(origin, project, hash, isPrivate);
      images.push({ project, private: isPrivate, hash, name: mm.name || '', ts: mm.ts || '', bytes: mm.bytes || bytes, route, ...u });
    }
  }));

  images.sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
  return json({
    count: images.length,
    projects: Object.values(projects).sort((a, b) => a.project.localeCompare(b.project)),
    images
  });
}

/* ---------------- delete ---------------- */

async function del(req, env) {
  const body = await req.json().catch(() => ({}));
  const project = String(body.project || '').toLowerCase();
  const hash = String(body.hash || '').toLowerCase();
  const isPrivate = body.private === true;
  if (!slug(project) || !/^[0-9a-f]{6,64}$/.test(hash)) return json({ error: 'bad project or hash' }, 400);
  if (String(body.confirm || '').toLowerCase() !== hash) return json({ error: 'confirm must equal the hash' }, 400);

  const repo = repoName(project, isPrivate);
  const meta = await metaGet(env, repo);
  const entry = meta[hash] || {};
  const removed = [];

  if (entry.route === 'release') {
    const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/releases/tags/asset-' + hash, { method: 'DELETE' });
    if (r.ok) removed.push('release asset-' + hash);
  } else {
    for (const n of [hash + '.webp', hash + '-800.webp', hash + '-400.webp']) {
      const cur = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/' + n + '?ref=' + BRANCH);
      if (!cur.ok) continue;
      const j = await cur.json();
      const d = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/' + n, {
        method: 'DELETE',
        body: JSON.stringify({ message: 'delete ' + n, sha: j.sha, branch: BRANCH })
      });
      if (d.ok) removed.push(n);
    }
  }
  delete meta[hash];
  await metaWrite(env, repo, meta);
  return json({ deleted: removed.length > 0, removed, hash, project });
}

/* ---------------- signed links ---------------- */

async function sign(req, env, origin) {
  const body = await req.json().catch(() => ({}));
  const project = String(body.project || '').toLowerCase();
  const hash = String(body.hash || '').toLowerCase();
  const ttl = Math.min(Math.max(Number(body.ttl) || 3600, 60), 30 * 24 * 3600);
  if (!slug(project) || !/^[0-9a-f]{6,64}$/.test(hash)) return json({ error: 'bad project or hash' }, 400);
  const file = hash + '.webp';
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = await hmac(env.SIGNING_KEY, project + '/' + file + ':' + exp);
  const t = exp + '.' + sig;
  return json({
    url: origin + '/s/' + project + '/' + file + '?t=' + t,
    thumb: origin + '/s/' + project + '/' + hash + '-400.webp?t=' + exp + '.' + (await hmac(env.SIGNING_KEY, project + '/' + hash + '-400.webp:' + exp)),
    expires: new Date(exp * 1000).toISOString()
  });
}

async function checkToken(env, token, path) {
  if (!token || !token.includes('.')) return false;
  const i = token.indexOf('.');
  const exp = Number(token.slice(0, i));
  const sig = token.slice(i + 1);
  if (!exp || exp * 1000 < Date.now()) return false;
  const want = await hmac(env.SIGNING_KEY, path + ':' + exp);
  return equal(sig, want);
}

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(key)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
}

/* ---------------- auth ---------------- */

async function login(req, env) {
  const body = await req.json().catch(() => ({}));
  if (!env.ADMIN_PASSWORD || !equal(String(body.password || ''), env.ADMIN_PASSWORD)) {
    return json({ error: 'wrong password' }, 401);
  }
  const exp = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
  const sig = await hmac(env.SIGNING_KEY, 'admin:' + exp);
  return json({ ok: true }, 200, {
    'set-cookie': 'ih=' + exp + '.' + sig + '; Path=/; Max-Age=' + (30 * 24 * 3600) + '; HttpOnly; Secure; SameSite=Lax'
  });
}

async function authed(req, env) {
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)ih=([^;]+)/);
  if (m && await checkAdminCookie(env, m[1])) return true;
  const h = req.headers.get('authorization') || '';
  if (/^basic /i.test(h)) {
    try {
      const dec = atob(h.slice(6).trim());
      const i = dec.indexOf(':');
      if (i > -1 && env.ADMIN_PASSWORD && equal(dec.slice(i + 1), env.ADMIN_PASSWORD)) return true;
    } catch (e) { /* ignore */ }
  }
  return false;
}

async function checkAdminCookie(env, v) {
  const i = v.indexOf('.');
  if (i < 0) return false;
  const exp = Number(v.slice(0, i));
  if (!exp || exp * 1000 < Date.now()) return false;
  return equal(v.slice(i + 1), await hmac(env.SIGNING_KEY, 'admin:' + exp));
}

/* ---------------- stats ---------------- */

async function stats(env) {
  if (!env.CF_TOKEN || !env.CF_ACCOUNT) return json({ available: false, reason: 'CF_TOKEN / CF_ACCOUNT not set' });
  const now = new Date();
  const iso = (d) => d.toISOString().slice(0, 19) + 'Z';
  const q = 'query($a:String!,$s:String!,$f:Time!,$u:Time!){viewer{accounts(filter:{accountTag:$a}){' +
    'workersInvocationsAdaptive(limit:10000,filter:{scriptName:$s,datetime_geq:$f,datetime_leq:$u}){sum{requests errors}}}}}';
  const run = async (from) => {
    const r = await fetch(GH.replace('api.github.com', 'api.cloudflare.com/client/v4') + '/graphql', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env.CF_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({ query: q, variables: { a: env.CF_ACCOUNT, s: env.SCRIPT_NAME || SCRIPT, f: iso(from), u: iso(now) } })
    });
    const j = await r.json();
    if (j.errors && j.errors.length) throw new Error('analytics: ' + JSON.stringify(j.errors).slice(0, 240));
    const rows = (j.data && j.data.viewer && j.data.viewer.accounts && j.data.viewer.accounts[0] && j.data.viewer.accounts[0].workersInvocationsAdaptive) || [];
    return rows;
  };
  const total = (rows) => rows.reduce((a, r) => {
    a.requests += (r.sum && r.sum.requests) || 0;
    a.errors += (r.sum && r.sum.errors) || 0;
    return a;
  }, { requests: 0, errors: 0 });
  const d1 = await run(new Date(now.getTime() - 86400000));
  const d7 = await run(new Date(now.getTime() - 7 * 86400000));
  return json({ available: true, script: SCRIPT, last24h: total(d1), last7d: total(d7), source: 'Cloudflare Workers analytics, this script only' });
}

/* ---------------- github helpers ---------------- */

function slug(s) { return /^[a-z0-9][a-z0-9-]{0,30}$/.test(s); }
function repoName(project, isPrivate) { return PREFIX + project + (isPrivate ? '-private' : ''); }
function extOf(name) { const m = String(name).match(/(\.[A-Za-z0-9]{1,5})$/); return m ? m[1].toLowerCase() : ''; }

async function gh(env, path, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('authorization', 'Bearer ' + env.GITHUB_TOKEN);
  if (!headers.has('accept')) headers.set('accept', 'application/vnd.github+json');
  headers.set('user-agent', 'image-hub');
  if (init.body) headers.set('content-type', 'application/json');
  return fetch(GH + path, { ...init, headers });
}

async function exists(env, repo, name) {
  const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/' + name + '?ref=' + BRANCH);
  return r.ok;
}

async function ensureRepo(env, repo, isPrivate) {
  const r = await gh(env, '/repos/' + OWNER + '/' + repo);
  if (r.ok) return;
  const c = await gh(env, '/user/repos', {
    method: 'POST',
    body: JSON.stringify({
      name: repo, private: !!isPrivate, auto_init: true,
      description: (isPrivate ? 'Private image store' : 'Public image store') + ' — managed by image-hub'
    })
  });
  if (!c.ok) throw new Error('repo create ' + repo + ': ' + c.status + ' ' + (await c.text()).slice(0, 200));
}

async function metaGet(env, repo) {
  const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/meta/index.json?ref=' + BRANCH);
  if (!r.ok) return {};
  try { const j = await r.json(); return JSON.parse(new TextDecoder().decode(unb64(j.content))); } catch (e) { return {}; }
}

async function metaPut(env, repo, hash, record) {
  for (let i = 0; i < 3; i++) {
    const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/meta/index.json?ref=' + BRANCH);
    let meta = {}; let sha = null;
    if (r.ok) { const j = await r.json(); sha = j.sha; try { meta = JSON.parse(new TextDecoder().decode(unb64(j.content))); } catch (e) { meta = {}; } }
    meta[hash] = record;
    const put = await metaWrite(env, repo, meta, sha);
    if (put) return;
  }
}

async function metaWrite(env, repo, meta, sha) {
  const body = { message: 'meta update', content: b64(new TextEncoder().encode(JSON.stringify(meta, null, 1))), branch: BRANCH };
  if (sha) body.sha = sha;
  else {
    const cur = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/meta/index.json?ref=' + BRANCH);
    if (cur.ok) { try { body.sha = (await cur.json()).sha; } catch (e) { /* ignore */ } }
  }
  const r = await gh(env, '/repos/' + OWNER + '/' + repo + '/contents/meta/index.json', { method: 'PUT', body: JSON.stringify(body) });
  return r.ok;
}

/* ---------------- misc ---------------- */

function htmlHeaders() { return { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }; }
function ctype(name) {
  const e = extOf(name).slice(1);
  return ({ webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', pdf: 'application/pdf', mp4: 'video/mp4' })[e] || 'application/octet-stream';
}
function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
}
function toHex(b) { return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(String(str).replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const LOGIN_HTML = '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>image-hub</title>' +
  '<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#0e1013;color:#e7e9ee;font:14px -apple-system,Segoe UI,Roboto,sans-serif}' +
  'form{background:#16191e;border:1px solid #272c34;border-radius:14px;padding:26px;width:280px}label{display:block;color:#9aa3b0;font-size:12px;margin-bottom:6px}' +
  'input{width:100%;box-sizing:border-box;background:#1d2128;border:1px solid #272c34;color:#e7e9ee;border-radius:9px;padding:10px;font:inherit;outline:none}' +
  'button{margin-top:14px;width:100%;background:#4ade80;color:#08120c;border:0;border-radius:9px;padding:10px;font:inherit;font-weight:600;cursor:pointer}' +
  'p{color:#f87171;font-size:12.5px;margin:10px 0 0;min-height:16px}</style>' +
  '<form id=f><label for=p>Password</label><input id=p type=password autocomplete=current-password autofocus><button>Enter</button><p id=e></p></form>' +
  '<script>document.getElementById("f").onsubmit=async(e)=>{e.preventDefault();' +
  'const r=await fetch("/api/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:document.getElementById("p").value})});' +
  'if(r.ok){location.reload()}else{document.getElementById("e").textContent="Wrong password"}};</script>';
