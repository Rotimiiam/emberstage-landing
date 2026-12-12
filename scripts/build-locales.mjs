// Build-time locale generator (Localization W1/W2, static Cloudflare Pages).
// Reads the English source pages in public/ (keyed with data-i18n attributes)
// plus locales/<lang>/<page>.json string tables and writes COMMITTED generated
// pages to public/<lang>/<page>.html. scripts/build.mjs then copies them via
// the assets.json allowlist unchanged. Re-run this script after editing any
// en.json or keyed template, then commit the regenerated files together.
//
// Conventions:
//   data-i18n="key"            element text (placeholders: {arrow} {link})
//   data-i18n-title="key"      <title> text
//   data-i18n-meta="key"       content="..." of the <meta> carrying the attr
//                              (meta description, og:title, og:description...)
//   data-i18n-aria-label="key" aria-label="..." of the element carrying it
//   data-i18n-alt="key"        alt="..." of the element carrying it
// All data-i18n* (and data-locale-switcher) attributes are stripped from
// generated output, so locale pages stay pure script-free static HTML.
//
// Missing keys fall back to English with a printed warning. Run with
// --strict (or LOCALES_STRICT=1) to fail the build on any warning; CI should
// use strict mode before promoting a locale out of beta.
//
// Scope notes (W1): only pricing/downloads are generated, so only links to
// those pages are locale-prefixed (/pricing -> /<lang>/pricing). Links to
// not-yet-localized pages (/, /docs, /privacy, /terms) stay at the root
// English URLs until their waves land. Relative asset hrefs/srcs are re-rooted
// to /... so they resolve from the locale tree. Arabic ships strings-first
// with dir="ltr" this wave (see locales/<lang>/meta.json); RTL layout is a
// later wave.
import {readFile, mkdir, writeFile, access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Order matters: hreflang alternates are emitted in this order, en first.
const ORDER = ['en', 'es', 'fr', 'pt', 'de', 'ar'];
const PAGES = ['pricing', 'downloads'];
const PREFIX_PAGES = new Set(PAGES);
const BASE = 'https://emberstage.live';
const strict = process.argv.includes('--strict') || process.env.LOCALES_STRICT === '1';
const warnings = [];

const readJson = async rel => JSON.parse(await readFile(path.join(root, rel), 'utf8'));
const exists = async rel => { try { await access(path.join(root, rel)); return true; } catch { return false; } };
const escapeText = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = value => escapeText(value).replace(/"/g, '&quot;');
const tokensOf = value => (value.match(/\{[a-z]+\}/g) ?? []).sort().join(',');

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

// Restore preserved inner markup ({arrow} span, {link} anchor) the template
// carried, so mixed-content strings keep their links/arrows in translation.
function restorePlaceholders(escaped, inner, where, key) {
  const arrow = inner.match(/<span aria-hidden="true">[\s\S]*?<\/span>/)?.[0];
  const link = inner.match(/<a\b[^>]*>[\s\S]*?<\/a>/)?.[0];
  let out = escaped.replace('{arrow}', () => arrow ?? '').replace('{link}', () => link ?? '');
  if (arrow && !escaped.includes('{arrow}')) { warnings.push(`${where}: key "${key}" drops {arrow}, appended`); out += arrow; }
  if (link && !escaped.includes('{link}')) { warnings.push(`${where}: key "${key}" drops {link}, appended`); out += link; }
  return out;
}

const pageUrl = (lang, page) => lang === 'en' ? `${BASE}/${page}` : `${BASE}/${lang}/${page}`;

function generate(page, lang, meta, source, langDict, enDict) {
  const where = `${lang}/${page}`;
  const valueFor = key => lookup(langDict, enDict, key, where);
  let html = source;

  html = html.replace(/<html lang="en">/, meta.dir ? `<html lang="${lang}" dir="${meta.dir}">` : `<html lang="${lang}">`);

  html = html.replace(/<title[^>]*\bdata-i18n-title="([^"]+)"[^>]*>([\s\S]*?)<\/title>/gi, (m, key) => {
    const value = valueFor(key);
    return value === null ? m : m.replace(/>([\s\S]*)<\/title>$/, `>${escapeText(value)}</title>`);
  });

  html = html.replace(/<meta\b[^>]*\bdata-i18n-meta="([^"]+)"[^>]*>/gi, (tag, key) => {
    const value = valueFor(key);
    return value === null ? tag : tag.replace(/content="[^"]*"/, `content="${escapeAttr(value)}"`);
  });

  for (const attr of ['aria-label', 'alt']) {
    const pattern = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bdata-i18n-${attr}="([^"]+)"[^>]*>`, 'gi');
    html = html.replace(pattern, (tag, _el, key) => {
      const value = valueFor(key);
      return value === null ? tag : tag.replace(new RegExp(`${attr}="[^"]*"`), `${attr}="${escapeAttr(value)}"`);
    });
  }

  html = html.replace(/<([a-z][a-z0-9]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/gi, (m, _el, key, inner) => {
    const value = valueFor(key);
    if (value === null) return m;
    const open = m.slice(0, m.indexOf('>', m.indexOf(key)) + 1);
    const close = `</${_el}>`;
    return open + restorePlaceholders(escapeText(value), inner, where, key) + close;
  });

  // Canonical + hreflang alternates (all locales + x-default=en).
  html = html.replace(new RegExp(`(<link rel="canonical" href=")${BASE}/${page}(">)`), `$1${pageUrl(lang, page)}$2`);
  html = html.replace(/[ \t]*<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n/g, '');
  const alternates = [...ORDER, 'x-default'].map(code => {
    const target = code === 'x-default' ? 'en' : code;
    return `<link rel="alternate" hreflang="${code}" href="${pageUrl(target, page)}">`;
  });
  html = html.replace(/^([ \t]*)<link rel="canonical"[^>]*>$/m, (line, indent) => line + '\n' + alternates.map(a => indent + a).join('\n'));

  // Internal links to generated pages get the locale prefix; switcher links
  // (data-locale-switcher) already carry absolute locale paths and are exempt.
  html = html.replace(/<a\b[^>]*>/gi, tag => {
    if (tag.includes('data-locale-switcher')) return tag;
    return tag.replace(/href="\/([a-z]+)([?#][^"]*)?"/g, (m, target, suffix) =>
      PREFIX_PAGES.has(target) ? `href="/${lang}/${target}${suffix ?? ''}"` : m);
  });

  // Relative assets stay at the root: film.css -> /film.css, img src likewise.
  html = html.replace(/\b(href|src)="(?!(?:[a-z][a-z0-9+.-]*:|\/|#))([^"]+)"/gi, '$1="/$2"');

  html = html.replace(/\sdata-i18n(?:-[a-z-]+)?="[^"]*"/g, '').replace(/\sdata-locale-switcher(?=[\s>])/g, '');

  if (/<script\b|<form\b/i.test(html)) throw new Error(`${where}: generated page must stay script/form-free`);
  if (/data-i18n/.test(html)) throw new Error(`${where}: data-i18n attribute leaked into output`);
  if (!html.includes(`<html lang="${lang}"`)) throw new Error(`${where}: lang attribute missing`);
  return html;
}

const langs = [];
for (const lang of ORDER.slice(1)) {
  if (await exists(`locales/${lang}/meta.json`)) langs.push(lang);
}
if (!langs.length) throw new Error('No locale meta.json files found under locales/<lang>/');

let generated = 0;
for (const page of PAGES) {
  const source = await readFile(path.join(root, 'public', `${page}.html`), 'utf8');
  const enDict = await readJson(`locales/en/${page}.json`);
  for (const lang of langs) {
    const meta = await readJson(`locales/${lang}/meta.json`);
    const langDict = await readJson(`locales/${lang}/${page}.json`);
    const html = generate(page, lang, meta, source, langDict, enDict);
    const out = path.join(root, 'public', lang, `${page}.html`);
    await mkdir(path.dirname(out), {recursive: true});
    await writeFile(out, html);
    generated++;
    console.log(`${lang}/${page}.html (${Object.keys(enDict).length} keys${meta.beta ? ', beta' : ''})`);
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
