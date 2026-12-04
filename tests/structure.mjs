import assert from 'node:assert/strict';
import {readFileSync, existsSync, lstatSync} from 'node:fs';
const files = JSON.parse(readFileSync('assets.json'));
assert.equal(new Set(files).size, files.length);
for (const file of files) {
  assert(existsSync(`public/${file}`), `Missing ${file}`);
  assert(lstatSync(`public/${file}`).isFile(), `Not a regular file: ${file}`);
}
for (const page of ['privacy', 'terms', 'pricing', 'downloads']) {
  const text = readFileSync(`public/${page}.html`, 'utf8');
  assert.match(text, /<!doctype html>/i);
  assert.match(text, /<h1\b/i);
  for (const match of text.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const url = match[1].split(/[?#]/)[0];
    if (/^(https?:|mailto:|tel:|\/\/)/.test(url)) continue;
    const local = url.replace(/^\//, '') || 'index.html';
    assert(files.includes(local) || files.includes(`${local}.html`), `${page}: missing local resource ${url}`);
  }
}
assert(!files.some(file => /(^|\/)(?:\.env|\.git|\.wrangler|_worker\.js|_redirects|_headers)/.test(file)), 'Unexpected executable, configuration or private asset');
console.log('Complete asset inventory and legal/availability link checks passed.');
