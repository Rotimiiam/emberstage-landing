import assert from 'node:assert/strict';
import {readFileSync, existsSync, lstatSync, readdirSync} from 'node:fs';
const files = JSON.parse(readFileSync('assets.json'));
assert.equal(new Set(files).size, files.length);
for (const file of files) {
  assert(existsSync(`public/${file}`), `Missing ${file}`);
  assert(lstatSync(`public/${file}`).isFile(), `Not a regular file: ${file}`);
}
// Derived from locales/<lang>/meta.json presence (W5a generalization).
const derivedLangs = readdirSync('locales', {withFileTypes: true}).filter(e => e.isDirectory() && e.name !== 'en' && existsSync(`locales/${e.name}/meta.json`)).map(e => e.name);
const localePages = derivedLangs.flatMap(lang => [`${lang}/pricing`, `${lang}/downloads`, `${lang}/docs/index`, `${lang}/docs/desk-quickstart`, `${lang}/docs/portal-guide`, `${lang}/privacy`, `${lang}/terms`]);
function assertLocalResource(rawUrl, dir, page) {
  const url = rawUrl.split(/[?#]/)[0];
  if (!url || /^(https?:|mailto:|tel:|\/\/)/.test(url)) return;
  const parts = url.startsWith('/') ? [] : [...dir];
  for (const seg of (url.startsWith('/') ? url.slice(1).split('/') : url.split('/'))) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  const local = parts.join('/') || 'index.html';
  assert(files.includes(local) || files.includes(`${local}.html`) || files.includes(`${local}/index.html`), `${page}: missing local resource ${url}`);
}
for (const page of ['privacy', 'terms', 'pricing', 'downloads', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', ...localePages]) {
  const text = readFileSync(`public/${page}.html`, 'utf8');
  assert.match(text, /<!doctype html>/i);
  assert.match(text, /<h1\b/i);
  const dir = page.includes('/') ? page.slice(0, page.lastIndexOf('/')).split('/') : [];
  for (const match of text.matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
    assertLocalResource(match[1], dir, page);
  }
  for (const match of text.matchAll(/\bsrcset="([^"]+)"/g)) {
    for (const candidate of match[1].split(',')) {
      const token = candidate.trim().split(/\s+/)[0];
      if (token) assertLocalResource(token, dir, page);
    }
  }
}
const shotFiles = readdirSync('public/docs/shots');
assert(!shotFiles.some(name => /\.png$/i.test(name)), 'Unoptimized .png screenshots must not ship in public/docs/shots/');
assert(!files.some(file => /^docs\/shots\/.*\.png$/i.test(file)), 'Unoptimized docs/shots/*.png must not ship in assets.json');
const shotsTotalBytes = shotFiles.reduce((sum, name) => sum + lstatSync(`public/docs/shots/${name}`).size, 0);
assert(shotsTotalBytes <= 1_100_000, `public/docs/shots/ byte budget exceeded: ${shotsTotalBytes} bytes > 1,100,000 bytes`);
assert(!files.some(file => /\.ttf$/i.test(file)), 'Uncompressed .ttf fonts must not ship in assets.json');
assert(!files.some(file => /(^|\/)(?:\.env|\.git|\.wrangler|_worker\.js|_redirects|_headers)/.test(file)), 'Unexpected executable, configuration or private asset');
const html = readFileSync('public/index.html', 'utf8'), css = readFileSync('public/film.css', 'utf8');
assert.match(html, /<body><a class="skip-link" href="#main">.*?<\/nav>.*?<\/header>\s*<div class="story-options" id="main" tabindex="-1">/s,
  'Skip link must land on focusable story controls after site navigation');
const header = html.match(/<header class="header">(.*?)<\/header>/s)[1];
assert.match(header, /<span>Emberstage<\/span>/);
assert.match(header, /src="emberstage-mark.svg"/);
assert.deepEqual([...header.matchAll(/<a\b[^>]*>([^<]+)<\/a>/g)].map(match => match[1]), ['Pricing', 'Docs', 'Account', 'Download Desk']);
assert(!/>Downloads<|>Menu<|<details\b/i.test(html), 'No duplicate Downloads or mobile menu');
assert.match(html, /class="opening-details"><p>Scripture, songs, slides and video\. Together\.<\/p><a id="opening-download" class="desk-download opening-download" href="\/downloads">Download Desk<\/a>/);
assert.match(html, /<\/main><\/div><footer class="site-footer"[^>]*><div class="footer-action"><a class="desk-download footer-download" href="\/downloads">Download Desk<\/a><\/div>/, 'Footer action follows the runway in normal flow');
assert.match(css, /\.opening-download,\.footer-action\{display:none\}/, 'Mobile-only actions hidden on desktop');
assert.match(css, /#film \.header \.desk-download\{display:none\}/, 'Header CTA hidden on mobile');
assert.match(css, /#film \.header\{display:flex;flex-wrap:wrap;gap:0 8px;padding:calc\(12px \+ env\(safe-area-inset-top\)\)/);
assert.match(css, /#film \.header\{padding-top:calc\(4px \+ env\(safe-area-inset-top\)\)\}/);
assert.match(css, /#film \.site-navigation a\{font-size:13px;padding:0;min-width:64px;min-height:44px\}/);
assert.match(css, /#film \.site-navigation a\[href="\/pricing"\]\{min-width:56px\}/);
assert.match(css, /min-width:152px;min-height:44px;max-width:100%/);
assert(!/#film\b[^{}]*\.brand span\{[^}]*clip-path/.test(css), 'Full mobile wordmark survives later short-phone macros');
assert.match(css, /#film\[data-opening="false"\]:is\(\[data-focus="audio"\],\[data-focus="health"\]\) \.caption\{bottom:60px!important\}/);
assert.match(css, /\.caption h2\{font-size:22px;line-height:1\.08;margin-bottom:6px\}/);
assert.match(css, /\.caption>p:last-child\{font-size:13px;line-height:1\.4\}/);
assert.match(css, /\.disclosure\{bottom:2px\}/);
console.log('Complete asset inventory, legal/availability links and approved mobile navigation structure checks passed (source only, not rendered geometry).');
