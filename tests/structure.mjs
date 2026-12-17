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
const initialFilmFonts = ['IBMPlexSans.woff2', 'JetBrainsMono-Regular.woff2', 'JetBrainsMono-Bold.woff2', 'MaterialSymbolsOutlined.woff2'];
const initialFilmFontBytes = initialFilmFonts.reduce((sum, name) => sum + lstatSync(`public/${name}`).size, 0);
assert(initialFilmFontBytes <= 250_000, `Initial film.css WOFF2 font budget exceeded: ${initialFilmFontBytes} bytes > 250,000 bytes`);
for (const fontName of initialFilmFonts.slice(0, 3)) {
  assert(
    readFileSync(`public/${fontName}`).equals(readFileSync(`store-site/fonts/${fontName}`)),
    `store-site/fonts/${fontName} must stay byte-identical to public/${fontName}`,
  );
}
assert(!files.some(file => /\.ttf$/i.test(file)), 'Uncompressed .ttf fonts must not ship in assets.json');
assert(!files.some(file => /(^|\/)(?:\.env|\.git|\.wrangler|_worker\.js|_redirects|_headers)/.test(file)), 'Unexpected executable, configuration or private asset');
const html = readFileSync('public/index.html', 'utf8'), css = readFileSync('public/film.css', 'utf8'), filmJs = readFileSync('public/film.js', 'utf8');
for (const match of html.matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
  assertLocalResource(match[1], [], 'index');
}
for (const match of [...html.matchAll(/\bsrcset="([^"]+)"/g), ...filmJs.matchAll(/\bsrcset="([^"]+)"/g)]) {
  for (const candidate of match[1].split(',')) {
    const token = candidate.trim().split(/\s+/)[0];
    if (token) assertLocalResource(token, [], 'index');
  }
}
const landingRasterRefs = new Set([
  ...[...html.matchAll(/<img\b[^>]*\bsrc="([^"#]+)"/g)].map(m => m[1].split(/[?#]/)[0]),
  ...[...html.matchAll(/\bsrcset="([^"]+)"/g), ...filmJs.matchAll(/\bsrcset="([^"]+)"/g)]
    .flatMap(m => m[1].split(',').map(c => c.trim().split(/\s+/)[0]).filter(Boolean)),
  ...[...filmJs.matchAll(/<img\b[^>]*\bsrc="([^"#]+)"/g)].map(m => m[1].split(/[?#]/)[0]),
].filter(name => !name.endsWith('.svg')));
assert(landingRasterRefs.size > 0, 'Landing page must reference responsive WebP rasters');
for (const asset of landingRasterRefs) {
  assert(files.includes(asset), `Landing raster ${asset} must be registered in assets.json`);
  assert(/\.webp$/i.test(asset), `Landing raster ${asset} must be WebP, not unoptimized PNG/JPEG`);
  assert(lstatSync(`public/${asset}`).size <= 165_000, `Landing raster ${asset} exceeds 165,000 B cap`);
}
const desktopRasterBytes = lstatSync('public/booth-detail-2400w.webp').size + lstatSync('public/stage-480w.webp').size;
const mobileRasterBytes = lstatSync('public/booth-detail-960w.webp').size + lstatSync('public/stage-480w.webp').size;
assert(desktopRasterBytes <= 175_000, `Desktop landing raster budget exceeded: ${desktopRasterBytes} B > 175,000 B`);
assert(mobileRasterBytes <= 95_000, `Mobile landing raster budget exceeded: ${mobileRasterBytes} B > 95,000 B`);
assert.match(html, /<body><a class="skip-link" href="#main">.*?<header class="header">.*?<\/nav>.*?<\/header>\s*<main id="film"[^>]*>\s*<div class="story-options" id="main" tabindex="-1">/s,
  'Header landmark must precede main and skip link must land on focusable story controls after site navigation');
assert(!/<main id="film"[^>]*>[\s\S]*?<header class="header">/.test(html), 'Landing page must not nest <header class="header"> inside <main id="film">');
const header = html.match(/<header class="header">(.*?)<\/header>/s)[1];
assert.match(header, /<span>Emberstage<\/span>/);
assert.match(header, /src="emberstage-mark.svg"/);
assert.deepEqual([...header.matchAll(/<a\b[^>]*>([^<]+)<\/a>/g)].map(match => match[1]), ['Pricing', 'Docs', 'Account', 'Download Desk']);
assert(!/>Downloads<|>Menu<|<details\b/i.test(html), 'No duplicate Downloads or mobile menu');
assert.match(html, /class="opening-details"><p>Scripture, songs, slides and video\. Together\.<\/p><a id="opening-download" class="desk-download opening-download" href="\/downloads">Download Desk<\/a>/);
assert.match(html, /<\/main><\/div><footer class="site-footer"[^>]*><div class="footer-action"><a class="desk-download footer-download" href="\/downloads">Download Desk<\/a><\/div>/, 'Footer action follows the runway in normal flow');
assert.match(css, /\.opening-download,\.footer-action\{display:none\}/, 'Mobile-only actions hidden on desktop');
assert.match(css, /#film-runway \.header \.desk-download\{display:none\}/, 'Header CTA hidden on mobile');
assert.match(css, /#film-runway \.header\{display:flex;flex-wrap:wrap;gap:0 8px;padding:calc\(12px \+ env\(safe-area-inset-top\)\)/);
assert.match(css, /#film-runway \.header\{padding-top:calc\(4px \+ env\(safe-area-inset-top\)\)\}/);
assert.match(css, /#film-runway \.site-navigation a\{font-size:13px;padding:0;min-width:64px;min-height:44px\}/);
assert.match(css, /#film-runway \.site-navigation a\[href="\/pricing"\]\{min-width:56px\}/);
assert.match(css, /min-width:152px;min-height:44px;max-width:100%/);
assert(!/#film(?:-runway)?\b[^{}]*\.brand span\{[^}]*clip-path/.test(css), 'Full mobile wordmark survives later short-phone macros');
assert.match(css, /#film\[data-opening="false"\]:is\(\[data-focus="audio"\],\[data-focus="health"\]\) \.caption\{bottom:60px!important\}/);
assert.match(css, /\.caption h2\{font-size:22px;line-height:1\.08;margin-bottom:6px\}/);
assert.match(css, /\.caption>p:last-child\{font-size:13px;line-height:1\.4\}/);
assert.match(css, /\.disclosure\{bottom:2px\}/);
// WCAG 2.2 accessibility structure checks: native TOC disclosure in DOM order,
// styled locale switcher with lang/dir/localized aria-label, and semantic downloads headings.
const docsCss = readFileSync('public/docs.css', 'utf8');
const legalCss = readFileSync('public/legal.css', 'utf8');
const pricingCss = readFileSync('public/pricing.css', 'utf8');
assert(!/\.toc-toggle\b/.test(docsCss), 'docs.css must not ship checkbox .toc-toggle hack');
assert(!/order:\s*-1/.test(docsCss), 'docs.css must not visually reorder .article-rail with order: -1');
assert.match(docsCss, /summary:focus-visible/, 'docs.css must style summary:focus-visible');
for (const [name, sheet] of [['docs.css', docsCss], ['legal.css', legalCss], ['pricing.css', pricingCss]]) {
  assert.match(sheet, /\.locale-switcher\s*\{[^}]*flex-wrap:\s*wrap/, `${name} must style .locale-switcher with flex-wrap`);
  assert.match(sheet, /\.locale-switcher a\s*\{[^}]*min-height:\s*44px/, `${name} must style .locale-switcher a with min-height: 44px`);
}
for (const docPage of ['docs/desk-quickstart', 'docs/portal-guide', ...derivedLangs.flatMap(l => [`${l}/docs/desk-quickstart`, `${l}/docs/portal-guide`])]) {
  const docHtml = readFileSync(`public/${docPage}.html`, 'utf8');
  assert(docHtml.indexOf('<aside class="article-rail">') !== -1 && docHtml.indexOf('<aside class="article-rail">') < docHtml.indexOf('<article class="article-main">'),
    `${docPage}: <aside class="article-rail"> must precede <article class="article-main">`);
  assert.match(docHtml, /<details class="toc-disclosure" open>/, `${docPage}: TOC must use native <details class="toc-disclosure" open>`);
  assert.match(docHtml, /<summary class="toc-summary rail-title"[^>]*>/, `${docPage}: TOC must use native <summary class="toc-summary rail-title">`);
  assert(!/toc-toggle/.test(docHtml), `${docPage}: must not contain checkbox toc-toggle`);
}
function assertUniqueIds(htmlText, label) {
  const ids = [...htmlText.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const idSet = new Set(ids);
  assert.equal(idSet.size, ids.length, `${label}: duplicate id attribute detected`);
  return idSet;
}
const downloadLinkContext = [
  ['desk-download-windows', 'desk-platforms'],
  ['camera-download-android', 'camera-heading'],
  ['obs-download-windows', 'obs-product'],
  ['obs-download-macos', 'obs-product'],
  ['obs-download-linux', 'obs-product'],
];
for (const dlPage of ['downloads', ...derivedLangs.map(l => `${l}/downloads`)]) {
  const dlHtml = readFileSync(`public/${dlPage}.html`, 'utf8');
  const ids = assertUniqueIds(dlHtml, `public/${dlPage}.html`);
  assert.match(dlHtml, /<h2 class="section-title" id="desk-platforms"/, `${dlPage}: #desk-platforms must be <h2>`);
  assert.match(dlHtml, /<h2 class="section-title" id="camera-heading"/, `${dlPage}: #camera-heading must be <h2>`);
  assert(ids.has('obs-product'), `${dlPage}: must define #obs-product`);
  for (const [linkId, productId] of downloadLinkContext) {
    assert(ids.has(linkId), `${dlPage}: missing download link #${linkId}`);
    assert(ids.has(productId), `${dlPage}: missing product context #${productId}`);
    const anchorMatch = dlHtml.match(new RegExp(`<a\\b[^>]*\\bid="${linkId}"[^>]*>`));
    assert(anchorMatch, `${dlPage}: #${linkId} must be an <a> element`);
    const labelledBy = anchorMatch[0].match(/\baria-labelledby="([^"]+)"/)?.[1];
    assert.equal(labelledBy, `${linkId} ${productId}`, `${dlPage}: #${linkId} must use self-first aria-labelledby="${linkId} ${productId}"`);
  }
}
const storeHtml = readFileSync('store-site/index.html', 'utf8');
const storeIds = assertUniqueIds(storeHtml, 'store-site/index.html');
const pluginCards = [...storeHtml.matchAll(/<article\b[^>]*class="[^"]*\bplugin-card\b[^"]*"[^>]*>([\s\S]*?)<\/article>/g)];
assert(pluginCards.length >= 2, 'store-site/index.html: expected at least 2 .plugin-card elements');
for (const [index, [, cardInner]] of pluginCards.entries()) {
  const headingId = cardInner.match(/<h[1-6]\b[^>]*\bid="([^"]+)"[^>]*>/)?.[1];
  assert(headingId && storeIds.has(headingId), `store-site/index.html: plugin card #${index + 1} heading must define a unique id`);
  const installMatch = cardInner.match(/<a\b([^>]*)>\s*Install\s*<\/a>/);
  assert(installMatch, `store-site/index.html: plugin card #${index + 1} must contain an Install link`);
  const attrs = installMatch[1];
  const linkId = attrs.match(/\bid="([^"]+)"/)?.[1];
  const labelledBy = attrs.match(/\baria-labelledby="([^"]+)"/)?.[1];
  assert(linkId && storeIds.has(linkId), `store-site/index.html: plugin card #${index + 1} Install link must define a unique id`);
  assert(labelledBy, `store-site/index.html: plugin card #${index + 1} Install link must set aria-labelledby`);
  const refs = labelledBy.trim().split(/\s+/);
  assert.equal(refs[0], linkId, `store-site/index.html: #${linkId} aria-labelledby must be self-first`);
  assert(refs.includes(headingId), `store-site/index.html: #${linkId} aria-labelledby must reference heading #${headingId}`);
  for (const ref of refs) assert(storeIds.has(ref), `store-site/index.html: #${linkId} aria-labelledby references missing id #${ref}`);
}
for (const page of ['privacy', 'terms', 'pricing', 'downloads', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', ...localePages]) {
  const text = readFileSync(`public/${page}.html`, 'utf8');
  const navMatch = text.match(/<nav class="locale-switcher" aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/nav>/);
  assert(navMatch, `${page}: must wrap locale links in <nav class="locale-switcher" aria-label="...">`);
  const [, ariaLabel, navInner] = navMatch;
  if (page.includes('/') && derivedLangs.includes(page.split('/')[0])) {
    assert.notEqual(ariaLabel, 'Language', `${page}: locale switcher aria-label must be localized`);
  }
  for (const code of ['en', ...derivedLangs]) {
    const dirAttr = code === 'ar' ? ' dir="rtl"' : '';
    assert(navInner.includes(`hreflang="${code}" lang="${code}"${dirAttr}`), `${page}: locale switcher link for ${code} must include lang="${code}"${dirAttr}`);
  }
}
console.log('Complete asset inventory, legal/availability links and approved mobile navigation structure checks passed (source only, not rendered geometry).');
