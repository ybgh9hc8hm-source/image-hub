import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync(new URL('./admin.html', import.meta.url), 'utf8');
const src = readFileSync(new URL('./worker.src.js', import.meta.url), 'utf8');
if (!src.includes('__ADMIN_HTML__')) throw new Error('placeholder missing in worker.src.js');
const out = src.replace('__ADMIN_HTML__', JSON.stringify(html));
writeFileSync(new URL('../dist/worker.js', import.meta.url), out);
console.log('dist/worker.js', out.length, 'bytes');
