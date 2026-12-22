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
const ADMIN_HTML = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>image-hub</title>\n<style>\n:root{--bg:#0e1013;--panel:#16191e;--panel2:#1d2128;--line:#272c34;--text:#e7e9ee;--dim:#9aa3b0;--accent:#4ade80;--warn:#fbbf24;--bad:#f87171;--blue:#7dd3fc}\n*{box-sizing:border-box}\nbody{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif}\na{color:var(--accent);text-decoration:none}\nheader{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 22px;border-bottom:1px solid var(--line);position:sticky;top:0;background:rgba(14,16,19,.94);backdrop-filter:blur(8px);z-index:5}\nheader h1{font-size:15px;margin:0;font-weight:600;letter-spacing:.3px}\nheader .meta{color:var(--dim);font-size:12px}\nmain{max-width:1200px;margin:0 auto;padding:22px}\n.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px}\n.row{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}\nlabel{display:block;color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.6px;margin-bottom:5px}\ninput,select{background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:9px;padding:9px 11px;font:inherit;font-size:13px;outline:none}\ninput:focus,select:focus{border-color:#3a4250}\n.drop{margin-top:14px;border:1.5px dashed #333a45;border-radius:12px;padding:26px 18px;text-align:center;cursor:pointer;transition:.15s}\n.drop.hot{border-color:var(--accent);background:#141a17}\n.drop strong{display:block;margin-bottom:5px}\n.drop span{color:var(--dim);font-size:12.5px}\n.queue{margin-top:12px;display:flex;flex-direction:column;gap:6px}\n.q{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:9px;padding:8px 11px;font-size:13px;background:var(--panel)}\n.q .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.q .st{color:var(--dim)}.q.ok .st{color:var(--accent)}.q.err .st{color:var(--bad)}.q.dup .st{color:var(--warn)}\nsection{margin-top:26px}\nh2{font-size:12px;text-transform:uppercase;letter-spacing:.8px;color:var(--dim);margin:0 0 12px;font-weight:600}\n.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}\n.stat{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px}\n.stat .k{color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.6px}\n.stat .v{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:2px}\ntable{width:100%;border-collapse:collapse;font-size:13px}\nth{text-align:left;color:var(--dim);font-size:11px;text-transform:uppercase;letter-spacing:.6px;font-weight:600;padding:0 10px 9px;border-bottom:1px solid var(--line)}\ntd{padding:9px 10px;border-bottom:1px solid #1c2027;vertical-align:middle}\ntr:hover td{background:#12151a}\n.thumb{width:44px;height:44px;border-radius:7px;object-fit:cover;background:#0b0d10;display:block}\n.badge{display:inline-block;font-size:10.5px;padding:2px 7px;border-radius:99px;border:1px solid var(--line);color:var(--dim);text-transform:uppercase;letter-spacing:.4px}\n.badge.pub{color:#9ae6b4;border-color:#2c4a37}\n.badge.rel{color:var(--warn);border-color:#4a3d22}\n.badge.priv{color:var(--blue);border-color:#26414d}\n.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dim)}\nbutton{font:inherit;font-size:12px;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:5px 9px;cursor:pointer;white-space:nowrap}\nbutton:hover{border-color:#3d4655;background:#222832}\nbutton.p{background:var(--accent);color:#08120c;border-color:var(--accent);font-weight:600}\nbutton.d{color:var(--bad)}\n.empty{color:var(--dim);padding:22px;text-align:center;border:1px dashed var(--line);border-radius:12px}\n.toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%) translateY(20px);background:#1f2a24;border:1px solid #2f4a3a;color:#c9f5d9;padding:9px 16px;border-radius:10px;opacity:0;transition:.2s;pointer-events:none;font-size:13px;z-index:20}\n.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}\n.modal{position:fixed;inset:0;background:rgba(5,7,9,.72);display:none;place-items:center;z-index:30;padding:20px}\n.modal.show{display:grid}\n.modal .box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px;max-width:420px;width:100%}\n.modal h3{margin:0 0 8px;font-size:15px}\n.modal p{color:var(--dim);font-size:13px;margin:0 0 14px}\n.note{color:var(--dim);font-size:12px;margin-top:12px}\ncode{font-family:ui-monospace,Menlo,monospace;font-size:12px}\n</style>\n</head>\n<body>\n<header>\n  <h1>image-hub</h1>\n  <div class=\"meta\" id=\"hdr\">public images go straight to cdn.jsdelivr.net · this Worker only runs the admin</div>\n</header>\n<main>\n  <div class=\"panel\">\n    <div class=\"row\">\n      <div style=\"flex:1;min-width:160px\">\n        <label for=\"project\">Project</label>\n        <input id=\"project\" list=\"projects\" placeholder=\"fares\" value=\"\">\n        <datalist id=\"projects\"></datalist>\n      </div>\n      <div>\n        <label for=\"vis\">Visibility</label>\n        <select id=\"vis\"><option value=\"public\">public (jsDelivr)</option><option value=\"private\">private (signed links)</option></select>\n      </div>\n    </div>\n    <div class=\"drop\" id=\"drop\">\n      <strong>Drop images here, or click to choose</strong>\n      <span>Several at once. WebP at 1600 / 800 / 400 px, named by content hash. Over 20 MB goes to GitHub Releases instead.</span>\n      <input type=\"file\" id=\"file\" multiple hidden>\n    </div>\n    <div class=\"queue\" id=\"queue\"></div>\n  </div>\n\n  <section>\n    <h2>Requests</h2>\n    <div class=\"stats\" id=\"stats\"></div>\n    <div class=\"note\" id=\"statsNote\"></div>\n  </section>\n\n  <section>\n    <div class=\"row\" style=\"margin-bottom:12px\">\n      <div style=\"flex:1;min-width:200px\"><h2 style=\"margin:0\">Catalogue</h2></div>\n      <input id=\"q\" type=\"search\" placeholder=\"search name, project or hash\" style=\"min-width:240px\">\n      <select id=\"pf\"><option value=\"\">all projects</option></select>\n      <button id=\"exp\">Export JSON</button>\n      <span class=\"mono\" id=\"count\"></span>\n    </div>\n    <table>\n      <thead><tr><th></th><th>Name</th><th>Project</th><th>Route</th><th>Size</th><th>Added</th><th></th></tr></thead>\n      <tbody id=\"rows\"></tbody>\n    </table>\n    <div class=\"empty\" id=\"empty\" hidden>Nothing uploaded yet.</div>\n    <div class=\"note\">Public URLs are permanent and served by jsDelivr, not by this Worker. Private files only load with a signed link that expires.</div>\n  </section>\n</main>\n\n<div class=\"modal\" id=\"modal\"><div class=\"box\">\n  <h3>Delete this asset?</h3>\n  <p id=\"mtext\"></p>\n  <div class=\"row\" style=\"justify-content:flex-end\">\n    <button id=\"mcancel\">Cancel</button>\n    <button class=\"d\" id=\"mok\">Delete permanently</button>\n  </div>\n</div></div>\n<div class=\"toast\" id=\"toast\"></div>\n\n<script>\nconst $ = (s) => document.querySelector(s);\nlet IMAGES = [];\nlet pending = null;\n\nfunction toast(m){ const t=$('#toast'); t.textContent=m; t.classList.add('show'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('show'),1700); }\nasync function copy(v){ try{ await navigator.clipboard.writeText(v); toast('Copied'); }catch(e){ toast('Copy failed'); } }\nfunction fmt(n){ if(!n) return '0 B'; if(n<1024) return n+' B'; if(n<1048576) return (n/1024).toFixed(0)+' KB'; return (n/1048576).toFixed(1)+' MB'; }\nfunction esc(s){ return String(s).replace(/[&<>\"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c])); }\n\nfunction encode(bmp, max, q){\n  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));\n  const w = Math.max(1, Math.round(bmp.width*sc)), h = Math.max(1, Math.round(bmp.height*sc));\n  const c = document.createElement('canvas'); c.width=w; c.height=h;\n  const x = c.getContext('2d'); x.imageSmoothingQuality='high'; x.drawImage(bmp,0,0,w,h);\n  return new Promise((r)=>c.toBlob(r,'image/webp',q));\n}\n\nfunction qrow(name){\n  const el=document.createElement('div'); el.className='q';\n  el.innerHTML='<span class=\"nm\"></span><span class=\"st\">queued</span>';\n  el.querySelector('.nm').textContent=name; $('#queue').appendChild(el); return el;\n}\n\nasync function one(file){\n  const project = ($('#project').value||'').trim().toLowerCase();\n  const vis = $('#vis').value;\n  if(!/^[a-z0-9][a-z0-9-]{0,30}$/.test(project)){ toast('Set a project first (a-z, 0-9, dashes)'); $('#project').focus(); return null; }\n  const el=qrow(file.name); const st=el.querySelector('.st');\n  try{\n    const fd=new FormData();\n    fd.append('orig',file,file.name); fd.append('project',project); fd.append('visibility',vis); fd.append('name',file.name);\n    const isImage = file.type.startsWith('image/');\n    if(isImage && file.size <= 20*1024*1024){\n      st.textContent='encoding';\n      const bmp = await createImageBitmap(file);\n      const [full,v800,v400] = await Promise.all([encode(bmp,1600,.84),encode(bmp,800,.82),encode(bmp,400,.82)]);\n      if(full){ fd.append('full',full,'full.webp'); fd.append('v800',v800,'800.webp'); fd.append('v400',v400,'400.webp'); fd.append('w',bmp.width); fd.append('h',bmp.height); }\n    }\n    st.textContent='uploading';\n    const r=await fetch('/api/upload',{method:'POST',body:fd});\n    const d=await r.json();\n    if(!r.ok) throw new Error(d.error||('HTTP '+r.status));\n    el.classList.add(d.existed?'dup':'ok');\n    st.textContent = d.existed ? 'already there' : (d.route==='release' ? 'release asset' : 'done');\n    return d;\n  }catch(e){ el.classList.add('err'); st.textContent=e.message; return null; }\n}\n\nasync function uploadFiles(list){\n  const files=[...list];\n  if(!files.length) return;\n  for(const f of files) await one(f);\n  await load();\n}\n\n$('#drop').addEventListener('click',()=>$('#file').click());\n$('#file').addEventListener('change',(e)=>{uploadFiles(e.target.files); e.target.value='';});\n['dragenter','dragover'].forEach((ev)=>$('#drop').addEventListener(ev,(e)=>{e.preventDefault();$('#drop').classList.add('hot');}));\n['dragleave','drop'].forEach((ev)=>$('#drop').addEventListener(ev,(e)=>{e.preventDefault();$('#drop').classList.remove('hot');}));\n$('#drop').addEventListener('drop',(e)=>uploadFiles(e.dataTransfer.files));\nwindow.addEventListener('paste',(e)=>{ if(e.clipboardData&&e.clipboardData.files.length) uploadFiles(e.clipboardData.files); });\n\nfunction badge(img){\n  if(img.route==='release') return '<span class=\"badge rel\">release</span>';\n  if(img.private) return '<span class=\"badge priv\">private</span>';\n  return '<span class=\"badge pub\">jsdelivr</span>';\n}\n\nfunction render(){\n  const q=($('#q').value||'').trim().toLowerCase();\n  const pf=$('#pf').value;\n  const list=IMAGES.filter((i)=> (!pf||i.project===pf) && (!q || (i.name||'').toLowerCase().includes(q) || i.hash.includes(q) || i.project.includes(q)));\n  const tb=$('#rows'); tb.textContent='';\n  list.forEach((img)=>{\n    const tr=document.createElement('tr');\n    const src = img.private ? '' : (img.thumb||img.url||'');\n    tr.innerHTML='<td>'+ (src? '<img class=\"thumb\" loading=\"lazy\" src=\"'+esc(src)+'\" alt=\"\" onerror=\"this.onerror=null;this.src=this.src.replace(&quot;cdn.jsdelivr.net/gh/&quot;,&quot;raw.githubusercontent.com/&quot;).replace(&quot;@main/&quot;,&quot;/main/&quot;)\">':'<div class=\"thumb\"></div>') +'</td>'+\n      '<td><div>'+esc(img.name||'(no name)')+'</div><div class=\"mono\">'+esc(img.hash)+'</div></td>'+\n      '<td>'+esc(img.project)+'</td>'+\n      '<td>'+badge(img)+'</td>'+\n      '<td class=\"mono\">'+fmt(img.bytes)+'</td>'+\n      '<td class=\"mono\">'+(img.ts? esc(img.ts.slice(0,10)) : '—')+'</td>'+\n      '<td style=\"text-align:right;white-space:nowrap\"></td>';\n    const cell=tr.lastElementChild;\n    const mk=(label,cls,fn)=>{ const b=document.createElement('button'); b.textContent=label; if(cls)b.className=cls; b.onclick=fn; cell.appendChild(b); cell.appendChild(document.createTextNode(' ')); return b; };\n    if(img.private){\n      mk('Signed link','p',async()=>{\n        const r=await fetch('/api/sign',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project:img.project,hash:img.hash,ttl:86400})});\n        const d=await r.json();\n        if(!r.ok){ toast(d.error||'sign failed'); return; }\n        await copy(d.url); toast('Signed link copied (24h)');\n      });\n    } else {\n      mk('Copy URL','p',()=>copy(img.url));\n      if(img.thumb) mk('Thumb',null,()=>copy(img.thumb));\n    }\n    mk('Delete','d',()=>askDelete(img));\n    tb.appendChild(tr);\n  });\n  $('#empty').hidden = IMAGES.length>0;\n  $('#count').textContent = list.length+' of '+IMAGES.length;\n}\n\nfunction askDelete(img){\n  pending=img;\n  $('#mtext').textContent = (img.name||img.hash)+' in '+img.project+' will be removed from the repo. Public URLs already in the wild stop working. This cannot be undone from here.';\n  $('#modal').classList.add('show');\n}\n$('#mcancel').onclick=()=>{ $('#modal').classList.remove('show'); pending=null; };\n$('#mok').onclick=async()=>{\n  if(!pending) return;\n  const img=pending; pending=null; $('#modal').classList.remove('show');\n  const r=await fetch('/api/delete',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project:img.project,hash:img.hash,private:img.private,confirm:img.hash})});\n  const d=await r.json();\n  toast(r.ok&&d.deleted ? 'Deleted' : ('Delete failed: '+(d.error||'nothing removed')));\n  await load();\n};\n\n$('#exp').onclick = () => {\n  const map = {};\n  IMAGES.forEach((i) => {\n    map[i.name || i.hash] = { url: i.url, thumb: i.thumb || null, hash: i.hash, project: i.project, route: i.route, bytes: i.bytes, ts: i.ts };\n  });\n  const blob = new Blob([JSON.stringify(map, null, 1)], { type: 'application/json' });\n  const a = document.createElement('a');\n  a.href = URL.createObjectURL(blob);\n  a.download = 'image-hub-map-' + new Date().toISOString().slice(0, 10) + '.json';\n  document.body.appendChild(a); a.click(); a.remove();\n  setTimeout(() => URL.revokeObjectURL(a.href), 2000);\n  toast('Exported ' + Object.keys(map).length + ' entries');\n};\n\n$('#q').addEventListener('input',render);\n$('#pf').addEventListener('change',render);\n\nasync function load(){\n  const r=await fetch('/api/list'); const d=await r.json();\n  if(!r.ok){ toast('Catalogue failed: '+(d.error||r.status)); return; }\n  IMAGES=d.images||[];\n  const dl=$('#projects'); dl.textContent='';\n  const pf=$('#pf'); const cur=pf.value; pf.textContent='';\n  const all=document.createElement('option'); all.value=''; all.textContent='all projects'; pf.appendChild(all);\n  (d.projects||[]).forEach((p)=>{\n    const o=document.createElement('option'); o.value=p.project; o.textContent=p.project; dl.appendChild(o);\n    const o2=document.createElement('option'); o2.value=p.project; o2.textContent=p.project; pf.appendChild(o2);\n  });\n  pf.value=cur;\n  if(!$('#project').value && d.projects && d.projects.length) $('#project').value=d.projects[0].project;\n  $('#hdr').textContent = IMAGES.length+' assets across '+((d.projects||[]).length)+' projects · public images load from cdn.jsdelivr.net';\n  render();\n}\n\nasync function loadStats(){\n  const r=await fetch('/api/stats'); const d=await r.json();\n  const el=$('#stats'); el.textContent='';\n  if(!d.available){ $('#statsNote').textContent=d.reason||'unavailable'; return; }\n  [['requests · 24h',d.last24h.requests],['requests · 7d',d.last7d.requests],['errors · 7d',d.last7d.errors]].forEach(([k,v])=>{\n    const c=document.createElement('div'); c.className='stat';\n    c.innerHTML='<div class=\"k\"></div><div class=\"v\"></div>';\n    c.querySelector('.k').textContent=k; c.querySelector('.v').textContent=Number(v).toLocaleString();\n    el.appendChild(c);\n  });\n  $('#statsNote').textContent=d.source||'';\n}\n\nload(); loadStats();\n</script>\n</body>\n</html>\n";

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
