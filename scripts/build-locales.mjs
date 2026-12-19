// Build-time locale generator (Localization W1/W2, static Cloudflare Pages).
// Reads the English source pages in public/ (keyed with data-i18n attributes)
// plus locales/<lang>/<page>.json string tables and writes COMMITTED generated
// pages to public/<lang>/... scripts/build.mjs then copies them via the
// assets.json allowlist unchanged. Re-run this script after editing any
// en.json or keyed template, then commit the regenerated files together.
//
// Conventions:
//   data-i18n="key"            element text (placeholders below)
//   data-i18n-title="key"      <title> text
//   data-i18n-meta="key"       content="..." of the <meta> carrying the attr
//                              (meta description, og:title, og:description...)
//   data-i18n-aria-label="key" aria-label="..." of the element carrying it
//   data-i18n-alt="key"        alt="..." of the element carrying it
// All data-i18n* (and data-locale-switcher) attributes are stripped from
// generated output, so locale pages stay pure script-free static HTML.
//
// Mixed-content placeholders (must match English exactly; tokensOf parity):
//   {arrow}                 the <span aria-hidden="true">→</span> (verbatim)
//   {link}...{endlink}      the single inline <a> with translated link text;
//                           a bare {link} keeps the whole original anchor
//                           (W1 back-compat). Multiple anchors in one string
//                           use numbered {link1}...{endlink1}, {link2}...
//   {strong1}...{endstrong1}, {em1}...{endem1}, {time1}...{endtime1}
//                           inline element with translated inner text; the
//                           original opening tag (attributes) is restored.
//                           Numbering follows document order per tag type.
//   {code1}...{endcode1}, {span1}...{endspan1}
//                           restored VERBATIM from the English template —
//                           the translated inner text is discarded, so
//                           <code> contents (and index/number spans) are
//                           byte-identical in every locale. Never put
//                           data-i18n on <code>/<pre> itself.
//
// Missing keys fall back to English with a printed warning. Run with
// --strict (or LOCALES_STRICT=1) to fail the build on any warning; CI should
// use strict mode before promoting a locale out of beta.
//
// Scope notes (W2): pricing, downloads, the three docs guides, privacy and
// terms are generated. Internal links to generated pages are locale-prefixed
// (/docs/portal-guide -> /<lang>/docs/portal-guide, .html suffix preserved).
// The home page (/) and its film.js-injected copy are NOT localized this
// wave, so brand/home links stay at the root English URL. Relative asset
// hrefs/srcs are resolved against the English source directory and re-rooted
// to /... (docs shots: shots/x.png -> /docs/shots/x.png, ../docs.css ->
// /docs.css). Direction comes from locales/<lang>/meta.json `dir` and is
// emitted on <html>: Arabic ships dir="rtl" with logical-property CSS in
// docs.css/legal.css/film.css (LTR pages render identically).
import {readFile, mkdir, writeFile, access, readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Order matters: hreflang alternates are emitted in this order, en first.
const ORDER = ['en', 'es', 'fr', 'pt', 'de', 'ar'];
// dict:    locales/<lang>/<dict>.json string table name
// source:  English template under public/
// canonical: clean URL path (no leading/trailing slash) of the English page
// sourceDir: directory segments of the source under public/ (for resolving
//            relative asset/link URLs before re-rooting)
const PAGES = [
  {dict: 'pricing', source: 'pricing.html', canonical: 'pricing', sourceDir: []},
  {dict: 'downloads', source: 'downloads.html', canonical: 'downloads', sourceDir: []},
  {dict: 'docs-index', source: 'docs/index.html', canonical: 'docs', sourceDir: ['docs']},
  {dict: 'docs-desk-quickstart', source: 'docs/desk-quickstart.html', canonical: 'docs/desk-quickstart', sourceDir: ['docs']},
  {dict: 'docs-portal-guide', source: 'docs/portal-guide.html', canonical: 'docs/portal-guide', sourceDir: ['docs']},
  {dict: 'docs-migration-guide', source: 'docs/migration-guide.html', canonical: 'docs/migration-guide', sourceDir: ['docs']},
  {dict: 'docs-obs-plugin-guide', source: 'docs/obs-plugin-guide.html', canonical: 'docs/obs-plugin-guide', sourceDir: ['docs']},
  {dict: 'docs-troubleshooting', source: 'docs/troubleshooting.html', canonical: 'docs/troubleshooting', sourceDir: ['docs']},
  {dict: 'status', source: 'status.html', canonical: 'status', sourceDir: []},
  {dict: 'support', source: 'support.html', canonical: 'support', sourceDir: []},
  {dict: 'privacy', source: 'privacy.html', canonical: 'privacy', sourceDir: []},
  {dict: 'terms', source: 'terms.html', canonical: 'terms', sourceDir: []},
];
const outRel = (page, lang) => path.join(lang, ...page.source.split('/'));
const LOCALIZED_PATHS = new Set(PAGES.map(page => page.canonical));
const BASE = 'https://emberstage.live';
const strict = process.argv.includes('--strict') || process.env.LOCALES_STRICT === '1';
const checkUntranslated = process.argv.includes('--check-untranslated') || process.env.LOCALES_CHECK_UNTRANSLATED === '1';
const warnings = [];

// Proper nouns, OS names, product/plan names, and documented English UI literals
// that legitimately match locales/en/*.json verbatim in any locale.
const UNTRANSLATED_ALLOWLIST_GLOBAL = new Set([
  'Windows',
  'Windows 10',
  'Windows 11',
  'macOS',
  'Linux',
  'Android',
  'Desk',
  'Emberstage for OBS',
  'Starter Free',
  'Emberstage Pro',
  'SHA-256',
  'OBS Studio 31+',
  'v0.2.0 · Windows 10/11 · 608 MB',
  // Literal English Desk settings section names & Portal role names (see locales/README.md).
  'General',
  'Stream',
  'Output & Encoding',
  'Audio',
  'Video & Canvas',
  'Hotkeys',
  'Capture & PTZ',
  'Privacy & Permissions',
  'Church & Presentation',
  'Songs',
  'Open docks',
  'Owner',
  'Operator',
  'Finance',
]);

// Verified short cognates and loanwords scoped per locale.
const UNTRANSLATED_ALLOWLIST_BY_LANG = {
  de: new Set([
    'Audio',
    '{span1}06{endspan1} Audio',
    'Downloads',
    'Downloads — Emberstage',
    'Managed Relay',
    'Nigeria',
    'Nigeria (NGN)',
    'Songs',
    'Status',
    'Support',
    'Support — Emberstage',
    'Support & Status',
    'Symptom',
    'Version',
  ]),
  es: new Set([
    'Audio',
    '{span1}06{endspan1} Audio',
    'Nigeria',
    'Nigeria (NGN)',
  ]),
  fr: new Set([
    '1 destination',
    '3 destinations',
    'Audio',
    '{span1}06{endspan1} Audio',
    'Contact',
    '{span1}07.{endspan1} Contact',
    '{span1}08.{endspan1} Contact',
    'Destinations',
    'Europe',
    'Europe (USD)',
    'Menu',
    'Nigeria',
    'Nigeria (NGN)',
    'Version',
  ]),
  pt: new Set([
    'Downloads',
    'Downloads — Emberstage',
    'Menu',
    'Status',
  ]),
  ha: new Set([
    'Account Portal',
    'Billing API',
    'Managed Relay',
    'Menu',
  ]),
  ig: new Set([
    'Account Portal',
    'Billing API',
    'Managed Relay',
    'Menu',
  ]),
  yo: new Set([
    'Account Portal',
    'Billing API',
    'Managed Relay',
  ]),
};

export function isAllowlistedUntranslated(lang, value) {
  if (UNTRANSLATED_ALLOWLIST_GLOBAL.has(value)) return true;
  return UNTRANSLATED_ALLOWLIST_BY_LANG[lang]?.has(value) ?? false;
}

export function findUntranslatedKeys({lang, dict, langDict, enDict}) {
  const found = [];
  for (const [key, enVal] of Object.entries(enDict)) {
    const localVal = langDict[key];
    if (localVal === undefined || localVal !== enVal) continue;
    if (isAllowlistedUntranslated(lang, enVal)) continue;
    found.push({lang, dict, key, value: enVal});
  }
  return found;
}

const readJson = async rel => JSON.parse(await readFile(path.join(root, rel), 'utf8'));
const exists = async rel => { try { await access(path.join(root, rel)); return true; } catch { return false; } };
const escapeText = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = value => escapeText(value).replace(/"/g, '&quot;');
const tokensOf = value => (value.match(/\{[^}]+\}/g) ?? []).sort().join(',');

function lookup(langDict, enDict, key, where) {
  const en = enDict[key];
  if (en === undefined) { warnings.push(`${where}: key "${key}" missing in en.json too, source text kept`); return null; }
  const local = langDict[key];
  if (local === undefined) { warnings.push(`${where}: key "${key}" missing, en fallback`); return en; }
  if (tokensOf(local) !== tokensOf(en)) {
    warnings.push(`${where}: key "${key}" placeholder mismatch (en: ${tokensOf(en) || 'none'}, local: ${tokensOf(local) || 'none'}), en fallback`);
    return en;
  }
  return local;
}

// Restore preserved inner markup the template carried, so mixed-content
// strings keep their links/arrows/emphasis in translation. {codeN} and
// {spanN} contents are restored verbatim from English (never translated);
// {strongN}/{emN}/{timeN} keep the translated text inside the original tag;
// {link} pairs keep translated link text inside the original anchor.
const VERBATIM_TYPES = new Set(['code', 'span']);
const NUMBERED_TYPES = ['code', 'span', 'time', 'em', 'strong'];

function restoreAnchors(out, inner, state) {
  const {warn, appends} = state;
  const anchors = [...inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map(match => ({
    full: match[0],
    open: match[0].slice(0, match[0].indexOf('>') + 1),
  }));
  for (const [index, anchor] of anchors.entries()) {
    const numbered = new RegExp(`\\{link${index + 1}\\}([\\s\\S]*?)\\{endlink${index + 1}\\}`);
    const barePair = /\{link\}([\s\S]*?)\{endlink\}/;
    if (numbered.test(out)) {
      out = out.replace(numbered, (m, text) => anchor.open + text + '</a>');
    } else if (anchors.length === 1 && barePair.test(out)) {
      out = out.replace(barePair, (m, text) => anchor.open + text + '</a>');
    } else if (out.includes('{link}')) {
      // Bare {link}: whole original anchor (W1 strings keep English link text).
      out = out.replace('{link}', () => anchor.full);
    } else {
      warn(`drops {link${anchors.length > 1 ? index + 1 : ''}}, appended`);
      appends.push(anchor.full);
    }
  }
  return out;
}

function restoreNumberedType(out, inner, type, state) {
  const {warn, appends} = state;
  const originals = [...inner.matchAll(new RegExp(`<${type}\\b[^>]*>([\\s\\S]*?)</${type}>`, 'g'))]
    .map(match => ({full: match[0], open: match[0].slice(0, match[0].indexOf('>') + 1)}))
    // The {arrow} span is restored by the arrow rule, not {spanN}.
    .filter(original => !(type === 'span' && original.open.includes('aria-hidden')));
  for (const [index, original] of originals.entries()) {
    const n = index + 1;
    const token = new RegExp(`\\{${type}${n}\\}([\\s\\S]*?)\\{end${type}${n}\\}`);
    if (token.test(out)) {
      out = out.replace(token, (m, text) =>
        VERBATIM_TYPES.has(type) ? original.full : original.open + text + `</${type}>`);
    } else {
      warn(`drops {${type}${n}}, appended`);
      appends.push(original.full);
    }
  }
  return out;
}

function restorePlaceholders(escaped, inner, where, key) {
  const warn = message => warnings.push(`${where}: key "${key}" ${message}`);
  const appends = [];
  let out = escaped;

  const arrow = inner.match(/<span aria-hidden="true">[\s\S]*?<\/span>/)?.[0];
  if (arrow) {
    if (out.includes('{arrow}')) out = out.replaceAll('{arrow}', () => arrow);
    else { warn('drops {arrow}, appended'); appends.push(arrow); }
  }

  const state = {warn, appends};
  out = restoreAnchors(out, inner, state);
  for (const type of NUMBERED_TYPES) out = restoreNumberedType(out, inner, type, state);

  return out + appends.join('');
}

const pageUrl = (lang, page) => lang === 'en' ? `${BASE}/${page.canonical}` : `${BASE}/${lang}/${page.canonical}`;

// Resolve one href/src value from a generated page: scheme/fragment URLs are
// untouched; links to generated pages get the locale prefix; everything else
// is resolved against the English source directory and re-rooted at /.
function splitUrlSuffix(value) {
  const suffixAt = value.search(/[?#]/);
  return suffixAt === -1
    ? {urlPath: value, suffix: ''}
    : {urlPath: value.slice(0, suffixAt), suffix: value.slice(suffixAt)};
}

function urlSegments(urlPath, sourceDir) {
  const segments = urlPath.startsWith('/') ? [] : [...sourceDir];
  for (const seg of urlPath.split('/')) {
    if (seg === '..') segments.pop();
    else if (seg && seg !== '.') segments.push(seg);
  }
  return segments;
}

function resolveUrl(value, lang, sourceDir) {
  if (lang && lang !== 'en' && value.startsWith('https://account.emberstage.live/app?')) {
    if (!/(?:[?&]|&amp;)lang=/.test(value)) {
      return `${value}&amp;lang=${lang}`;
    }
    return value;
  }
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(value)) return value;
  const {urlPath, suffix} = splitUrlSuffix(value);
  const joined = urlSegments(urlPath, sourceDir).join('/');
  if (!joined) return '/' + suffix;
  const hadHtml = joined.endsWith('.html');
  const clean = hadHtml ? joined.slice(0, -'.html'.length) : joined;
  if (LOCALIZED_PATHS.has(clean)) return `/${lang}/${clean}${hadHtml ? '.html' : ''}${suffix}`;
  return `/${joined}${suffix}`;
}

// Canonical + hreflang alternates (all locales + x-default=en).
function applyCanonical(html, page, lang) {
  const alternates = [...ORDER, 'x-default'].map(code => {
    const target = code === 'x-default' ? 'en' : code;
    return `<link rel="alternate" hreflang="${code}" href="${pageUrl(target, page)}">`;
  });
  return html
    .replace(new RegExp(`(<link rel="canonical" href=")${BASE}/${page.canonical}(">)`), `$1${pageUrl(lang, page)}$2`)
    .replace(/[ \t]*<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n/g, '')
    .replace(/^([ \t]*)<link rel="canonical"[^>]*>$/m, (line, indent) => line + '\n' + alternates.map(a => indent + a).join('\n'));
}

function resolveSrcset(value, lang, sourceDir) {
  return value.split(',').map(candidate =>
    candidate.replace(/^(\s*)(\S+)([\s\S]*)$/, (_m, lead, url, rest) =>
      `${lead}${resolveUrl(url, lang, sourceDir)}${rest}`)
  ).join(',');
}

// Internal links to generated pages get the locale prefix; relative assets
// are re-rooted at /. Switcher links (data-locale-switcher) already carry
// absolute locale paths and are exempt. Absolute/scheme/fragment URLs
// (canonical, hreflang, external, mailto) pass through resolveUrl intact.
function applyLinkResolution(html, page, lang) {
  return html.replace(/<[^>]+>/g, tag => {
    if (tag.includes('data-locale-switcher')) return tag;
    return tag
      .replace(/\b(href|src)="([^"]*)"/gi, (_m, attr, value) => `${attr}="${resolveUrl(value, lang, page.sourceDir)}"`)
      .replace(/\bsrcset="([^"]*)"/gi, (_m, value) => `srcset="${resolveSrcset(value, lang, page.sourceDir)}"`);
  });
}

function applyPatternSubstitutions(html, valueFor, where) {
  html = html.replace(/<title[^>]*\bdata-i18n-title="([^"]+)"[^>]*>([\s\S]*?)<\/title>/gi, (m, key) => {
    const value = valueFor(key);
    return value === null ? m : m.replace(/>([\s\S]*)<\/title>$/, `>${escapeText(value)}</title>`);
  });

  html = html.replace(/<meta\b[^>]*\bdata-i18n-meta="([^"]+)"[^>]*>/gi, (tag, key) => {
    const value = valueFor(key);
    return value === null ? tag : tag.replace(/content="[^"]*"/, `content="${escapeAttr(value)}"`);
  });

  for (const attr of ['aria-label', 'alt', 'placeholder']) {
    const pattern = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bdata-i18n-${attr}="([^"]+)"[^>]*>`, 'gi');
    html = html.replace(pattern, (tag, _el, key) => {
      const value = valueFor(key);
      return value === null ? tag : tag.replace(new RegExp(`(?<=\\s)${attr}="[^"]*"`), `${attr}="${escapeAttr(value)}"`);
    });
  }

  html = html.replace(/<([a-z][a-z0-9]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/gi, (m, _el, key, inner) => {
    const value = valueFor(key);
    if (value === null) return m;
    const open = m.slice(0, m.indexOf('>', m.indexOf(key)) + 1);
    const close = `</${_el}>`;
    return open + restorePlaceholders(escapeText(value), inner, where, key) + close;
  });
  return html;
}

export function tagUntranslatedSections(html, langDict, enDict, meta) {
  return html.replace(/<section\b([^>]*)>([\s\S]*?)<\/section>/gi, (match, attrs, inner) => {
    const keys = [...match.matchAll(/\bdata-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map(m => m[1]);
    if (!keys.length) return match;
    const allMatchEnglish = keys.every(key =>
      enDict[key] !== undefined && (langDict[key] === undefined || langDict[key] === enDict[key]),
    );
    if (!allMatchEnglish) return match;
    let nextAttrs = attrs;
    if (!/\blang=/i.test(nextAttrs)) nextAttrs += ' lang="en"';
    if (meta?.dir === 'rtl' && !/\bdir=/i.test(nextAttrs)) nextAttrs += ' dir="ltr"';
    return `<section${nextAttrs}>${inner}</section>`;
  });
}

const DEFAULT_PRELOAD_FONT = 'IBMPlexSans.woff2';

function applyFontPreload(html, meta) {
  const preloadFont = (meta?.preloadFont || DEFAULT_PRELOAD_FONT).replace(/^\/+/, '');
  if (preloadFont === DEFAULT_PRELOAD_FONT) return html;
  return html.replace(
    /<link\b[^>]*\brel="preload"[^>]*>/i,
    tag => tag.replace(/\bhref="[^"]*"/i, `href="/${preloadFont}"`),
  );
}

export function generate({page, lang, meta, source, langDict, enDict}) {
  const where = `${lang}/${page.dict}`;
  const valueFor = key => lookup(langDict, enDict, key, where);
  let html = source;

  html = html.replace(/<html lang="en">/, meta.dir ? `<html lang="${lang}" dir="${meta.dir}">` : `<html lang="${lang}">`);

  html = tagUntranslatedSections(html, langDict, enDict, meta);
  html = applyPatternSubstitutions(html, valueFor, where);

  html = applyCanonical(html, page, lang);
  html = applyLinkResolution(html, page, lang);
  html = applyFontPreload(html, meta);

  html = html.replace(/\sdata-i18n(?:-[a-z-]+)?="[^"]*"/g, '').replace(/\sdata-locale-switcher(?=[\s>])/g, '');

  const scriptCheckHtml = page.dict === 'downloads'
    ? html.replace(/<script src="\/downloads\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
    : page.dict === 'support'
      ? html.replace(/<script src="\/support\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
      : page.canonical.startsWith('docs')
        ? html.replace(/<script src="\/docs-search\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
        : html;
  if (/<script\b|<form\b/i.test(scriptCheckHtml)) throw new Error(`${where}: generated page must stay script/form-free`);
  if (/data-i18n/.test(html)) throw new Error(`${where}: data-i18n attribute leaked into output`);
  if (!html.includes(`<html lang="${lang}"`)) throw new Error(`${where}: lang attribute missing`);
  return html;
}

async function main() {
  const langs = [];
  for (const lang of ORDER.slice(1)) {
    if (await exists(`locales/${lang}/meta.json`)) langs.push(lang);
  }
  // Generalized discovery (W5a): any further locales/<lang>/meta.json present on
  // disk joins the build after the preferred ORDER above, alphabetically, so
  // adding a locale never requires editing this script or drifting hreflang.
  for (const entry of (await readdir(path.join(root, 'locales'), {withFileTypes: true})).filter(e => e.isDirectory()).map(e => e.name).sort()) {
    if (entry === 'en' || langs.includes(entry)) continue;
    if (await exists(`locales/${entry}/meta.json`)) langs.push(entry);
  }
  for (const lang of langs) if (!ORDER.includes(lang)) ORDER.push(lang);
  if (!langs.length) throw new Error('No locale meta.json files found under locales/<lang>/');

  let generated = 0;
  for (const page of PAGES) {
    const source = await readFile(path.join(root, 'public', page.source), 'utf8');
    const enDict = await readJson(`locales/en/${page.dict}.json`);
    for (const lang of langs) {
      const meta = await readJson(`locales/${lang}/meta.json`);
      const langDict = await readJson(`locales/${lang}/${page.dict}.json`);
      if (checkUntranslated) {
        for (const item of findUntranslatedKeys({lang, dict: page.dict, langDict, enDict})) {
          warnings.push(`${item.lang}/${item.dict}.json: key "${item.key}" matches English verbatim (untranslated)`);
        }
      }
      const html = generate({page, lang, meta, source, langDict, enDict});
      const out = path.join(root, 'public', outRel(page, lang));
      await mkdir(path.dirname(out), {recursive: true});
      await writeFile(out, html);
      generated++;
      console.log(`${lang}/${page.source} -> ${outRel(page, lang)} (${Object.keys(enDict).length} keys${meta.beta ? ', beta' : ''})`);
    }
  }

  if (warnings.length) {
    console.log(`\n${warnings.length} warning(s):`);
    for (const warning of warnings) console.log(`  WARN ${warning}`);
  }
  console.log(`Generated ${generated} locale pages into public/<lang>/.`);
  if (strict && warnings.length) {
    console.error(`Strict locale build failed with ${warnings.length} warning(s).`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
