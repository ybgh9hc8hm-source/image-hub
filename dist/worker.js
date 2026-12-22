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

const ADMIN_HTML = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>image-hub</title>\n<style>\n  :root{\n    --bg:#0e1013; --panel:#16191e; --panel2:#1d2128; --line:#272c34;\n    --text:#e7e9ee; --dim:#9aa3b0; --accent:#4ade80; --warn:#fbbf24; --bad:#f87171;\n  }\n  *{box-sizing:border-box}\n  body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif}\n  a{color:var(--accent);text-decoration:none}\n  header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 24px;border-bottom:1px solid var(--line)}\n  header h1{font-size:16px;margin:0;letter-spacing:.3px;font-weight:600}\n  header .meta{color:var(--dim);font-size:12px}\n  main{max-width:1180px;margin:0 auto;padding:24px}\n  .drop{border:1.5px dashed #333a45;border-radius:14px;padding:34px 20px;text-align:center;background:var(--panel);cursor:pointer;transition:.15s}\n  .drop.hot{border-color:var(--accent);background:#141a17}\n  .drop strong{display:block;font-size:15px;margin-bottom:6px}\n  .drop span{color:var(--dim);font-size:13px}\n  .queue{margin-top:14px;display:flex;flex-direction:column;gap:6px}\n  .row{display:flex;align-items:center;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 12px;font-size:13px}\n  .row .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n  .row .st{color:var(--dim);font-variant-numeric:tabular-nums}\n  .row.ok .st{color:var(--accent)} .row.err .st{color:var(--bad)} .row.dup .st{color:var(--warn)}\n  section{margin-top:28px}\n  .bar{display:flex;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap}\n  .bar h2{font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:var(--dim);margin:0;font-weight:600}\n  input[type=search]{background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:9px;padding:8px 11px;font-size:13px;min-width:220px;outline:none}\n  input[type=search]:focus{border-color:#3a4250}\n  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}\n  .stat{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:13px 15px}\n  .stat .k{color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.6px}\n  .stat .v{font-size:21px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:3px}\n  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}\n  .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}\n  .thumb{aspect-ratio:1/1;background:#0b0d10 url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\"><rect width=\"8\" height=\"8\" fill=\"%23181c22\"/><rect x=\"8\" y=\"8\" width=\"8\" height=\"8\" fill=\"%23181c22\"/></svg>') repeat;background-size:16px 16px;display:block}\n  .thumb img{width:100%;height:100%;object-fit:cover;display:block}\n  .card .body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:7px}\n  .card .t{font-size:12.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n  .card .h{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dim)}\n  .btns{display:flex;gap:6px;flex-wrap:wrap}\n  button{font:inherit;font-size:12px;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:5px 9px;cursor:pointer}\n  button:hover{border-color:#3d4655;background:#222832}\n  button.primary{background:var(--accent);color:#08120c;border-color:var(--accent);font-weight:600}\n  .empty{color:var(--dim);padding:24px;text-align:center;border:1px dashed var(--line);border-radius:12px}\n  .note{color:var(--dim);font-size:12px;margin-top:10px}\n  code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}\n  .toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(20px);background:#1f2a24;border:1px solid #2f4a3a;color:#c9f5d9;padding:9px 16px;border-radius:10px;opacity:0;transition:.2s;pointer-events:none;font-size:13px}\n  .toast.show{opacity:1;transform:translateX(-50%) translateY(0)}\n</style>\n</head>\n<body>\n<header>\n  <h1>image-hub</h1>\n  <div class=\"meta\" id=\"repoMeta\">content-hashed WebP &middot; GitHub + jsDelivr &middot; Cloudflare Worker</div>\n</header>\n<main>\n  <div class=\"drop\" id=\"drop\">\n    <strong>Drop images here, or click to choose</strong>\n    <span>Several at once is fine. Each image is renamed by its content hash and gets 1600 / 800 / 400&nbsp;px WebP versions.</span>\n    <input type=\"file\" id=\"file\" accept=\"image/*\" multiple hidden>\n  </div>\n  <div class=\"queue\" id=\"queue\"></div>\n\n  <section>\n    <div class=\"bar\">\n      <h2>Requests</h2>\n      <span class=\"meta\" id=\"statsNote\" style=\"color:var(--dim);font-size:12px\"></span>\n    </div>\n    <div class=\"stats\" id=\"stats\"></div>\n  </section>\n\n  <section>\n    <div class=\"bar\">\n      <h2>Uploaded</h2>\n      <input type=\"search\" id=\"q\" placeholder=\"filter by name or hash\">\n      <span class=\"meta\" id=\"count\" style=\"color:var(--dim);font-size:12px\"></span>\n    </div>\n    <div class=\"grid\" id=\"grid\"></div>\n    <div class=\"empty\" id=\"empty\" hidden>Nothing uploaded yet.</div>\n    <div class=\"note\">Every URL is permanent: a changed picture gets a new hash, so a new URL, and the old one keeps working. Point a project at <code>/i/&lt;hash&gt;.webp</code>.</div>\n  </section>\n</main>\n<div class=\"toast\" id=\"toast\"></div>\n\n<script>\nconst $ = (s) => document.querySelector(s);\nlet IMAGES = [];\n\nfunction toast(msg){\n  const t = $('#toast'); t.textContent = msg; t.classList.add('show');\n  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1600);\n}\n\nasync function copy(text){\n  try { await navigator.clipboard.writeText(text); toast('Copied'); }\n  catch(e){ toast('Copy failed: ' + e.message); }\n}\n\nfunction fmtBytes(n){\n  if (!n) return '0 B';\n  if (n < 1024) return n + ' B';\n  if (n < 1024*1024) return (n/1024).toFixed(0) + ' KB';\n  return (n/1024/1024).toFixed(1) + ' MB';\n}\n\nfunction encode(bitmap, max, quality){\n  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));\n  const w = Math.max(1, Math.round(bitmap.width * scale));\n  const h = Math.max(1, Math.round(bitmap.height * scale));\n  const c = document.createElement('canvas');\n  c.width = w; c.height = h;\n  const ctx = c.getContext('2d');\n  ctx.imageSmoothingQuality = 'high';\n  ctx.drawImage(bitmap, 0, 0, w, h);\n  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/webp', quality));\n}\n\nfunction row(name){\n  const el = document.createElement('div');\n  el.className = 'row';\n  el.innerHTML = '<span class=\"nm\"></span><span class=\"st\">queued</span>';\n  el.querySelector('.nm').textContent = name;\n  $('#queue').appendChild(el);\n  return el;\n}\n\nasync function uploadOne(file){\n  const el = row(file.name);\n  const st = el.querySelector('.st');\n  try {\n    st.textContent = 'reading';\n    const bitmap = await createImageBitmap(file);\n    st.textContent = 'encoding';\n    const [full, v800, v400] = await Promise.all([\n      encode(bitmap, 1600, 0.84),\n      encode(bitmap, 800, 0.82),\n      encode(bitmap, 400, 0.82)\n    ]);\n    if (!full) throw new Error('this browser cannot encode WebP');\n    const fd = new FormData();\n    fd.append('orig', file, file.name);\n    fd.append('full', full, 'full.webp');\n    fd.append('v800', v800, '800.webp');\n    fd.append('v400', v400, '400.webp');\n    fd.append('name', file.name);\n    fd.append('w', String(bitmap.width));\n    fd.append('h', String(bitmap.height));\n    st.textContent = 'uploading';\n    const res = await fetch('/api/upload', { method: 'POST', body: fd });\n    const data = await res.json();\n    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));\n    el.classList.add(data.existed ? 'dup' : 'ok');\n    st.textContent = data.existed ? 'already there' : 'done';\n    return data;\n  } catch (e) {\n    el.classList.add('err');\n    st.textContent = e.message;\n    return null;\n  }\n}\n\nasync function uploadFiles(files){\n  const list = [...files].filter((f) => f.type.startsWith('image/'));\n  if (!list.length) return;\n  let last = null;\n  for (const f of list) last = (await uploadOne(f)) || last;\n  await loadList();\n  if (list.length === 1 && last) toast('Uploaded');\n  else toast(list.length + ' files handled');\n}\n\n$('#drop').addEventListener('click', () => $('#file').click());\n$('#file').addEventListener('change', (e) => uploadFiles(e.target.files));\n['dragenter','dragover'].forEach((ev) => $('#drop').addEventListener(ev, (e) => { e.preventDefault(); $('#drop').classList.add('hot'); }));\n['dragleave','drop'].forEach((ev) => $('#drop').addEventListener(ev, (e) => { e.preventDefault(); $('#drop').classList.remove('hot'); }));\n$('#drop').addEventListener('drop', (e) => uploadFiles(e.dataTransfer.files));\nwindow.addEventListener('paste', (e) => { if (e.clipboardData && e.clipboardData.files.length) uploadFiles(e.clipboardData.files); });\n\nfunction card(img){\n  const el = document.createElement('div');\n  el.className = 'card';\n  const thumb = document.createElement('a');\n  thumb.className = 'thumb'; thumb.href = img.full || '#'; thumb.target = '_blank'; thumb.rel = 'noopener';\n  const i = document.createElement('img');\n  i.loading = 'lazy'; i.src = img.w400 || img.full || '';\n  thumb.appendChild(i);\n  const body = document.createElement('div');\n  body.className = 'body';\n  const t = document.createElement('div'); t.className = 't'; t.textContent = img.name || '(no name)'; t.title = img.name || '';\n  const h = document.createElement('div'); h.className = 'h'; h.textContent = img.hash + '  ·  ' + fmtBytes(img.bytes);\n  const btns = document.createElement('div'); btns.className = 'btns';\n  const mk = (label, value, primary) => {\n    const b = document.createElement('button');\n    b.textContent = label; if (primary) b.className = 'primary';\n    b.addEventListener('click', () => copy(value));\n    return b;\n  };\n  if (img.full) btns.appendChild(mk('Copy URL', img.full, true));\n  if (img.w400) btns.appendChild(mk('400', img.w400));\n  if (img.w800) btns.appendChild(mk('800', img.w800));\n  btns.appendChild(mk('HTML', '<img src=\"' + (img.full || '') + '\" srcset=\"' + (img.w400 || '') + ' 400w, ' + (img.w800 || '') + ' 800w, ' + (img.full || '') + ' 1600w\" sizes=\"(max-width:600px) 400px, 800px\" alt=\"\" loading=\"lazy\">'));\n  body.append(t, h, btns);\n  el.append(thumb, body);\n  return el;\n}\n\nfunction render(){\n  const q = $('#q').value.trim().toLowerCase();\n  const list = IMAGES.filter((i) => !q || (i.name || '').toLowerCase().includes(q) || i.hash.includes(q));\n  const grid = $('#grid');\n  grid.textContent = '';\n  list.forEach((i) => grid.appendChild(card(i)));\n  $('#empty').hidden = IMAGES.length > 0;\n  $('#count').textContent = list.length + ' of ' + IMAGES.length + ' images';\n}\n\n$('#q').addEventListener('input', render);\n\nasync function loadList(){\n  const res = await fetch('/api/list');\n  const data = await res.json();\n  if (!res.ok) { toast('List failed: ' + (data.error || res.status)); return; }\n  IMAGES = data.images || [];\n  render();\n}\n\nasync function loadStats(){\n  const res = await fetch('/api/stats');\n  const data = await res.json();\n  const el = $('#stats');\n  el.textContent = '';\n  if (!data.available) {\n    $('#statsNote').textContent = data.reason || 'unavailable';\n    return;\n  }\n  const cells = [\n    ['requests · 24h', data.last24h.requests],\n    ['requests · 7d', data.last7d.requests],\n    ['errors · 7d', data.last7d.errors],\n    ['subrequests · 7d', data.last7d.subrequests]\n  ];\n  cells.forEach(([k, v]) => {\n    const d = document.createElement('div'); d.className = 'stat';\n    d.innerHTML = '<div class=\"k\"></div><div class=\"v\"></div>';\n    d.querySelector('.k').textContent = k;\n    d.querySelector('.v').textContent = Number(v).toLocaleString();\n    el.appendChild(d);\n  });\n  $('#statsNote').textContent = data.source || '';\n}\n\nloadList();\nloadStats();\n</script>\n</body>\n</html>\n";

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
