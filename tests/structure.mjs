import assert from 'node:assert/strict';
import {readFileSync, existsSync, lstatSync, readdirSync} from 'node:fs';
import {tagUntranslatedSections, findUntranslatedKeys, isAllowlistedUntranslated} from '../scripts/build-locales.mjs';
const files = JSON.parse(readFileSync('assets.json'));
assert.equal(new Set(files).size, files.length);
for (const file of files) {
  assert(existsSync(`public/${file}`), `Missing ${file}`);
  assert(lstatSync(`public/${file}`).isFile(), `Not a regular file: ${file}`);
}
// Derived from locales/<lang>/meta.json presence (W5a generalization).
const derivedLangs = readdirSync('locales', {withFileTypes: true}).filter(e => e.isDirectory() && e.name !== 'en' && existsSync(`locales/${e.name}/meta.json`)).map(e => e.name);
const localePages = derivedLangs.flatMap(lang => [`${lang}/pricing`, `${lang}/downloads`, `${lang}/docs/index`, `${lang}/docs/desk-quickstart`, `${lang}/docs/portal-guide`, `${lang}/docs/migration-guide`, `${lang}/docs/obs-plugin-guide`, `${lang}/docs/troubleshooting`, `${lang}/status`, `${lang}/support`, `${lang}/privacy`, `${lang}/terms`]);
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
for (const page of ['privacy', 'terms', 'pricing', 'downloads', 'status', 'support', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', 'docs/migration-guide', 'docs/obs-plugin-guide', 'docs/troubleshooting', ...localePages]) {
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
assert.match(docsCss, /button:focus-visible/, 'docs.css must style button:focus-visible');
for (const [name, sheet] of [['docs.css', docsCss], ['legal.css', legalCss], ['pricing.css', pricingCss]]) {
  assert.match(sheet, /\.locale-switcher\s*\{[^}]*flex-wrap:\s*wrap/, `${name} must style .locale-switcher with flex-wrap`);
  assert.match(sheet, /\.locale-switcher a\s*\{[^}]*min-height:\s*44px/, `${name} must style .locale-switcher a with min-height: 44px`);
}
assert.match(docsCss, /\.docs-search-input\s*\{[^}]*min-height:\s*44px[^}]*padding-inline:/, 'docs.css must style .docs-search-input with >=44px height and logical padding-inline');
assert.match(docsCss, /\.docs-search-link\s*\{[^}]*min-height:\s*44px[^}]*padding-inline:[^}]*border-inline-start:/, 'docs.css must style .docs-search-link with >=44px height and logical inline properties');
for (const docPage of ['docs/desk-quickstart', 'docs/portal-guide', 'docs/migration-guide', 'docs/obs-plugin-guide', 'docs/troubleshooting', ...derivedLangs.flatMap(l => [`${l}/docs/desk-quickstart`, `${l}/docs/portal-guide`, `${l}/docs/migration-guide`, `${l}/docs/obs-plugin-guide`, `${l}/docs/troubleshooting`])]) {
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
const copyButtonContext = [
  ['desk-copy-sha256-windows', 'desk-sha256-windows', 'desk-platform-windows', 'desk-platforms'],
  ['obs-copy-sha256-windows', 'obs-sha256-windows', 'obs-platform-windows', 'obs-product'],
  ['obs-copy-sha256-macos', 'obs-sha256-macos', 'obs-platform-macos', 'obs-product'],
  ['obs-copy-sha256-linux', 'obs-sha256-linux', 'obs-platform-linux', 'obs-product'],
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
  const copyButtons = [...dlHtml.matchAll(/<button\b[^>]*class="[^"]*\bcopy-sha256\b[^"]*"[^>]*>/g)];
  assert.equal(copyButtons.length, copyButtonContext.length, `${dlPage}: expected ${copyButtonContext.length} .copy-sha256 buttons`);
  for (const [btnTag] of copyButtons) {
    assert(!/\baria-live=/.test(btnTag), `${dlPage}: .copy-sha256 button must not set aria-live`);
  }
  for (const [btnId, shaKeyId, platformId, productId] of copyButtonContext) {
    for (const ref of [btnId, shaKeyId, platformId, productId]) {
      assert(ids.has(ref), `${dlPage}: missing copy-button context #${ref}`);
    }
    const btnMatch = dlHtml.match(new RegExp(`<button\\b[^>]*\\bid="${btnId}"[^>]*>`));
    assert(btnMatch, `${dlPage}: #${btnId} must be a <button> element`);
    const expectedLabelledBy = `${btnId} ${shaKeyId} ${platformId} ${productId}`;
    const labelledBy = btnMatch[0].match(/\baria-labelledby="([^"]+)"/)?.[1];
    assert.equal(labelledBy, expectedLabelledBy, `${dlPage}: #${btnId} must use self-first aria-labelledby="${expectedLabelledBy}"`);
  }
  const mainHtml = dlHtml.match(/<main id="main">([\s\S]*?)<\/main>/)?.[1] ?? '';
  assert(mainHtml, `${dlPage}: missing <main id="main">`);
  assert.match(
    mainHtml,
    /<div class="sr-only" id="copy-status" role="status" aria-live="polite" aria-atomic="true" data-copy-status><\/div>/,
    `${dlPage}: <main id="main"> must contain dedicated .sr-only role="status" live region`,
  );
  const copiedMsg = mainHtml.match(/<span hidden data-copy-msg="copied"[^>]*>([^<]+)<\/span>/)?.[1]?.trim();
  const selectedMsg = mainHtml.match(/<span hidden data-copy-msg="selected"[^>]*>([^<]+)<\/span>/)?.[1]?.trim();
  assert(copiedMsg, `${dlPage}: missing localized copied status message`);
  assert(selectedMsg, `${dlPage}: missing localized selected fallback status message`);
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
for (const page of ['privacy', 'terms', 'pricing', 'downloads', 'status', 'support', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', 'docs/migration-guide', 'docs/obs-plugin-guide', 'docs/troubleshooting', ...localePages]) {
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
// WCAG 2.2 SC 3.1.2: auto-tag untranslated locale <section> blocks with lang="en" (and dir="ltr" on RTL).
{
  const sampleSection = '<section id="dmca"><h2 data-i18n="dmca.title">DMCA</h2><p data-i18n="dmca.p1">Notice text</p></section>';
  const enSample = {'dmca.title': 'DMCA', 'dmca.p1': 'Notice text'};
  assert.match(
    tagUntranslatedSections(sampleSection, enSample, enSample, {dir: 'ltr'}),
    /^<section id="dmca" lang="en">/,
    'build-locales: untranslated section in LTR locale must receive lang="en"',
  );
  assert.match(
    tagUntranslatedSections(sampleSection, enSample, enSample, {dir: 'rtl'}),
    /^<section id="dmca" lang="en" dir="ltr">/,
    'build-locales: untranslated section in RTL locale must receive lang="en" dir="ltr"',
  );
  assert.match(
    tagUntranslatedSections(sampleSection, {'dmca.title': 'حقوق النشر', 'dmca.p1': 'نص'}, enSample, {dir: 'rtl'}),
    /^<section id="dmca">/,
    'build-locales: translated section must not receive lang="en" or dir="ltr"',
  );
  assert.match(
    tagUntranslatedSections(sampleSection, {'dmca.title': 'DMCA', 'dmca.p1': 'Traduit'}, enSample, {dir: 'ltr'}),
    /^<section id="dmca">/,
    'build-locales: partially translated section must not receive lang="en"',
  );
  // Untranslated key check unit tests: flags verbatim English prose, allows OS/proper nouns & locale cognates.
  assert.equal(isAllowlistedUntranslated('es', 'Windows'), true, 'Windows OS name must be allowlisted');
  assert.equal(isAllowlistedUntranslated('ar', 'macOS'), true, 'macOS OS name must be allowlisted');
  assert.equal(isAllowlistedUntranslated('fr', 'Linux'), true, 'Linux OS name must be allowlisted');
  assert.equal(isAllowlistedUntranslated('de', 'Downloads'), true, 'German cognate Downloads must be allowlisted');
  assert.equal(isAllowlistedUntranslated('ar', 'Downloads'), false, 'Arabic Downloads must not be allowlisted');
  const untranslatedHits = findUntranslatedKeys({
    lang: 'es',
    dict: 'docs-troubleshooting',
    enDict: {
      'installers.row1.platform': 'Windows',
      'intro.p1': 'Use this recovery guide during rehearsal.',
      'heading': 'Live stream error recovery',
    },
    langDict: {
      'installers.row1.platform': 'Windows',
      'intro.p1': 'Use this recovery guide during rehearsal.',
      'heading': 'Recuperación de errores en directo',
    },
  });
  assert.deepEqual(
    untranslatedHits.map(hit => `${hit.lang}/${hit.dict}:${hit.key}`),
    ['es/docs-troubleshooting:intro.p1'],
    'findUntranslatedKeys must flag non-allowlisted verbatim English strings and ignore allowlisted/translated ones',
  );
}
const enTermsDict = JSON.parse(readFileSync('locales/en/terms.json', 'utf8'));
const dmcaKeys = ['dmca.title', 'dmca.p1', 'dmca.p2', 'dmca.p3', 'dmca.p4'];
for (const lang of derivedLangs) {
  const termsHtml = readFileSync(`public/${lang}/terms.html`, 'utf8');
  const termsDict = JSON.parse(readFileSync(`locales/${lang}/terms.json`, 'utf8'));
  const dmcaTag = termsHtml.match(/<section\b[^>]*\bid="dmca"[^>]*>/)?.[0] ?? '';
  assert(dmcaTag, `${lang}/terms: missing <section id="dmca">`);
  const dmcaUntranslated = dmcaKeys.every(k => termsDict[k] === enTermsDict[k]);
  if (dmcaUntranslated) {
    assert.match(dmcaTag, /\blang="en"/, `${lang}/terms: untranslated #dmca section must set lang="en"`);
    if (lang === 'ar') assert.match(dmcaTag, /\bdir="ltr"/, 'ar/terms: untranslated #dmca section must set dir="ltr"');
  } else {
    assert(!/\blang="en"/.test(dmcaTag), `${lang}/terms: translated #dmca section must not set lang="en"`);
  }
}
// WCAG 2.2 SC 2.1.1 / SC 2.4.7 / SC 1.3.1: focusable scrollable pricing table region.
assert.match(pricingCss, /\.pricing-table-wrap:focus-visible[^{]*\{[^}]*outline:/, 'pricing.css must define :focus-visible outline for .pricing-table-wrap');
for (const pricingPage of ['pricing', ...derivedLangs.map(l => `${l}/pricing`)]) {
  const pricingHtml = readFileSync(`public/${pricingPage}.html`, 'utf8');
  const langPrefix = pricingPage.includes('/') ? `/${pricingPage.split('/')[0]}` : '';
  assert.match(
    pricingHtml,
    /<div class="pricing-table-wrap" tabindex="0" role="region" aria-labelledby="compare-plans-heading">/,
    `${pricingPage}: .pricing-table-wrap must be a keyboard-focusable labeled region`,
  );
  assert.match(pricingHtml, /<h2 id="compare-plans-heading"/, `${pricingPage}: missing #compare-plans-heading`);
  // Unified primary header (Pricing with aria-current="page", Docs, Account, Download Desk)
  const navBlock = pricingHtml.match(/<nav class="primary-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  assert(navBlock, `${pricingPage}: must ship unified <nav class="primary-nav">`);
  assert.match(navBlock, new RegExp(`href="${langPrefix}/pricing"[^>]*aria-current="page"`), `${pricingPage}: Pricing nav link must carry aria-current="page"`);
  assert.match(navBlock, new RegExp(`href="${langPrefix}/docs"`), `${pricingPage}: primary nav must link Docs`);
  assert.match(navBlock, /href="https:\/\/account\.emberstage\.live\/app"/, `${pricingPage}: primary nav must link Account`);
  assert.match(navBlock, new RegExp(`class="nav-cta"[^>]*href="${langPrefix}/downloads"`), `${pricingPage}: primary nav must link Download Desk CTA`);
  // Full footer (Docs, Troubleshooting, Downloads, Status, Support, Privacy, Terms)
  const footerBlock = pricingHtml.match(/<nav class="footer-links"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  assert(footerBlock, `${pricingPage}: must ship unified <nav class="footer-links">`);
  for (const href of [`${langPrefix}/docs`, `${langPrefix}/docs/troubleshooting`, `${langPrefix}/downloads`, `${langPrefix}/status`, `${langPrefix}/support`, `${langPrefix}/privacy`, `${langPrefix}/terms`]) {
    assert(footerBlock.includes(`href="${href}"`), `${pricingPage}: footer must link ${href}`);
  }
  // Region switcher, active region label, and expanded Billing FAQ
  assert.match(pricingHtml, /<nav class="billing-switcher region-switcher"[^>]*data-pricing-region-switcher/, `${pricingPage}: must include region switcher`);
  for (const regionKey of ['ngn', 'usd10', 'usd11']) {
    assert.match(pricingHtml, new RegExp(`data-pricing-region="${regionKey}"`), `${pricingPage}: region switcher missing ${regionKey}`);
    assert.match(pricingHtml, new RegExp(`data-pricing-region-label="${regionKey}"`), `${pricingPage}: active region label missing ${regionKey}`);
    assert.match(pricingHtml, new RegExp(`data-pricing-rate-item="${regionKey}"`), `${pricingPage}: regional rate item missing ${regionKey}`);
  }
  const faqCount = (pricingHtml.match(/<details class="pricing-faq-item">/g) || []).length;
  assert.equal(faqCount, 6, `${pricingPage}: expected 6 Billing FAQ items, found ${faqCount}`);
  // Visible Pro auto-renewal disclosure directly on the Pro card (outside <details>) linking /terms#services.
  const proCard = pricingHtml.match(/<section class="pricing-card pricing-card-pro"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
  assert(proCard, `${pricingPage}: missing .pricing-card-pro section`);
  assert(!/<details\b/i.test(proCard), `${pricingPage}: .pricing-card-pro must not hide renewal terms inside <details>`);
  const renewalBlock = proCard.match(/<p class="plan-renewal-terms"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
  assert(renewalBlock, `${pricingPage}: .pricing-card-pro must render .plan-renewal-terms`);
  assert(renewalBlock.replace(/<[^>]+>/g, '').trim().length > 0, `${pricingPage}: .plan-renewal-terms must have non-empty text`);
  assert(renewalBlock.includes(`href="${langPrefix}/terms#services"`), `${pricingPage}: .plan-renewal-terms must link to ${langPrefix}/terms#services`);
}
// WCAG 2.2 SC 1.3.1: semantic <th scope="row"> row headers in docs tables.
assert.match(docsCss, /\.doc-table thead th\s*\{\s*background:\s*var\(--card\);\s*\}/, 'docs.css must scope card background to .doc-table thead th');
assert(!/\.doc-table th\s*\{[^}]*background:\s*var\(--card\)/.test(docsCss), 'docs.css must not apply card background to all .doc-table th');
for (const [docBase, expectedRows] of [['docs/desk-quickstart', 11], ['docs/portal-guide', 3], ['docs/migration-guide', 7], ['docs/obs-plugin-guide', 3], ['docs/troubleshooting', 5]]) {
  for (const docPage of [docBase, ...derivedLangs.map(l => `${l}/${docBase}`)]) {
    const docHtml = readFileSync(`public/${docPage}.html`, 'utf8');
    const tbody = docHtml.match(/<table class="doc-table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? '';
    assert(tbody, `${docPage}: missing .doc-table tbody`);
    const rowHeaders = [...tbody.matchAll(/<th scope="row"[^>]*>/g)];
    assert.equal(rowHeaders.length, expectedRows, `${docPage}: expected ${expectedRows} <th scope="row"> cells, found ${rowHeaders.length}`);
    assert(!/<tr><td[^>]*><strong>/.test(tbody), `${docPage}: must not use <td><strong> for table row headers`);
  }
}
// WCAG 2.2 SC 1.3.1: Downloads Help section level-2 heading before h3 cards.
for (const dlPage of ['downloads', ...derivedLangs.map(l => `${l}/downloads`)]) {
  const dlHtml = readFileSync(`public/${dlPage}.html`, 'utf8');
  const helpSection = dlHtml.match(/<section class="cards-2"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
  assert(helpSection, `${dlPage}: missing Help section.cards-2`);
  assert.match(helpSection, /^<section class="cards-2" aria-labelledby="help-heading">/, `${dlPage}: Help section must use aria-labelledby="help-heading"`);
  assert(!/^<section[^>]*\baria-label=/.test(helpSection), `${dlPage}: Help section must not use aria-label`);
  const h2Index = helpSection.search(/<h2 id="help-heading" class="sr-only"[^>]*>/);
  const h3Index = helpSection.search(/<h3\b/);
  assert(h2Index !== -1 && h3Index !== -1 && h2Index < h3Index, `${dlPage}: #help-heading <h2> must precede <h3> cards in Help section`);
}
// WCAG 2.2 SC 1.3.1: storefront publishing steps use semantic <ol>/<li>/<h3>.
{
  const pluginHtml = readFileSync('store-site/plugin.html', 'utf8');
  const storeCss = readFileSync('store-site/styles.css', 'utf8');
  const stepsList = pluginHtml.match(/<ol class="steps">([\s\S]*?)<\/ol>/)?.[1] ?? '';
  assert(stepsList, 'store-site/plugin.html: publishing steps must use <ol class="steps">');
  assert.equal((stepsList.match(/<li class="step">/g) || []).length, 3, 'store-site/plugin.html: expected 3 <li class="step"> items');
  assert.equal((stepsList.match(/<h3 class="step-title">/g) || []).length, 3, 'store-site/plugin.html: expected 3 <h3 class="step-title"> headings');
  assert(!/<div class="steps">|<div class="step">|<p class="step-title">/.test(pluginHtml), 'store-site/plugin.html: must not use div/p for publishing steps');
  assert.match(storeCss, /\.steps\s*\{[^}]*list-style:\s*none[^}]*padding:\s*0[^}]*margin:\s*0 0 24px/, 'store-site/styles.css: .steps must reset list-style, padding, and margin');
}
// WCAG 2.2 SC 4.1.2: no prohibited aria-label on generic div.document-body.
for (const legalPage of ['privacy', 'terms', ...derivedLangs.flatMap(l => [`${l}/privacy`, `${l}/terms`])]) {
  const legalHtml = readFileSync(`public/${legalPage}.html`, 'utf8');
  const bodyTag = legalHtml.match(/<div\b[^>]*class="[^"]*\bdocument-body\b[^"]*"[^>]*>/)?.[0] ?? '';
  assert(bodyTag, `${legalPage}: missing div.document-body`);
  assert(!/\baria-label=/.test(bodyTag), `${legalPage}: generic div.document-body must not set aria-label`);
}
// Unified footers: every English and localized page must link Status and Support.
for (const page of ['index', 'privacy', 'terms', 'pricing', 'downloads', 'status', 'support', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', 'docs/migration-guide', 'docs/obs-plugin-guide', 'docs/troubleshooting', ...localePages]) {
  const text = readFileSync(`public/${page}.html`, 'utf8');
  const footer = text.match(/<footer class="site-footer"[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? '';
  assert(footer, `${page}: missing <footer class="site-footer">`);
  const langPrefix = page.includes('/') && derivedLangs.includes(page.split('/')[0]) ? `/${page.split('/')[0]}` : '';
  assert(footer.includes(`href="${langPrefix}/status"`), `${page}: footer must link ${langPrefix}/status`);
  assert(footer.includes(`href="${langPrefix}/support"`), `${page}: footer must link ${langPrefix}/support`);
}
console.log('Complete asset inventory, legal/availability links and approved mobile navigation structure checks passed (source only, not rendered geometry).');
