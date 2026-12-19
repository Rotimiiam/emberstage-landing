import {readFile, readdir, lstat, mkdir, copyFile, rm, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';

export const files = JSON.parse(await readFile(new URL('../assets.json', import.meta.url), 'utf8'));
export async function inventory(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    assert(!entry.isSymbolicLink(), 'Symbolic links are not publishable');
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await inventory(path.join(directory, entry.name), name + '/'));
    else { assert(entry.isFile(), 'Only regular assets are publishable'); result.push(name); }
  }
  return result.sort();
}

assert.equal(new Set(files).size, files.length, 'Duplicate asset');
assert(files.every(name => /^[a-zA-Z0-9_.\/-]+$/.test(name) && !name.startsWith('/') && !name.split('/').includes('..')), 'Unsafe asset path');
assert.deepEqual(await inventory('public'), [...files].sort(), 'Update assets.json deliberately when adding or removing public files');
function resolveLocalHref(name, href) {
  if (href.startsWith('/')) return href.slice(1);
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')).split('/') : [];
  const parts = [...dir];
  for (const seg of href.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const DEFAULT_PRELOAD_FONT = 'IBMPlexSans.woff2';

function assertFontPreload(name, text, {localized = false, preloadFont = DEFAULT_PRELOAD_FONT} = {}) {
  const expectedFont = preloadFont.replace(/^\/+/, '');
  const head = text.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  assert(head, `${name} missing <head>`);
  const preloads = [...head.matchAll(/<link\b[^>]*\brel="preload"[^>]*>/gi)];
  assert.equal(preloads.length, 1, `${name} must declare exactly one font preload link`);
  const tag = preloads[0][0];
  const href = tag.match(/\bhref="([^"]+)"/i)?.[1] ?? '';
  assert.equal(resolveLocalHref(name, href), expectedFont, `${name} preload must target ${expectedFont}`);
  if (localized) assert.equal(href, `/${expectedFont}`, `${name} localized preload href must be /${expectedFont}`);
  assert(/\bas="font"/i.test(tag), `${name} font preload missing as="font"`);
  assert(/\btype="font\/woff2"/i.test(tag), `${name} font preload missing type="font/woff2"`);
  assert(/\bcrossorigin(?:\s*=\s*"(?:|anonymous)")?(?=[\s>])/i.test(tag), `${name} font preload missing crossorigin`);
  const stylesheetIndex = head.search(/<link\b[^>]*\brel="stylesheet"[^>]*>/i);
  assert(stylesheetIndex !== -1, `${name} missing stylesheet link`);
  assert(preloads[0].index < stylesheetIndex, `${name} font preload must appear before stylesheet link`);
}

// Derived from locales/<lang>/meta.json presence (W5a generalization).
const derivedLangs = [];
for (const entry of await readdir('locales', {withFileTypes: true})) {
  if (!entry.isDirectory() || entry.name === 'en') continue;
  try { await lstat(`locales/${entry.name}/meta.json`); derivedLangs.push(entry.name); } catch {}
}
for (const lang of derivedLangs) {
  const meta = JSON.parse(await readFile(path.join('locales', lang, 'meta.json'), 'utf8'));
  const preloadFont = (meta.preloadFont || DEFAULT_PRELOAD_FONT).replace(/^\/+/, '');
  assert(files.includes(preloadFont), `Missing preload font ${preloadFont} for ${lang} in assets.json`);
  assert(files.includes(`${lang}/docs/search-index.json`), `Missing generated search index ${lang}/docs/search-index.json in assets.json`);
  for (const page of ['pricing', 'downloads', 'docs/index', 'docs/desk-quickstart', 'docs/portal-guide', 'docs/migration-guide', 'docs/obs-plugin-guide', 'docs/troubleshooting', 'status', 'support', 'privacy', 'terms']) {
    const name = `${lang}/${page}.html`;
    assert(files.includes(name), `Missing generated locale page ${name} in assets.json`);
    const text = await readFile(path.join('public', name), 'utf8');
    const scriptCheckText = page === 'downloads'
      ? text.replace(/<script src="\/downloads\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
      : page === 'support'
        ? text.replace(/<script src="\/support\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
        : page.startsWith('docs/')
          ? text.replace(/<script src="\/docs-search\.js\?v=[a-zA-Z0-9._-]+" defer><\/script>/, '')
          : text;
    assert(!/<script\b|<form\b/i.test(scriptCheckText), `${name} must stay script/form-free`);
    assert(!/data-i18n/.test(text), `${name} must not ship data-i18n attributes`);
    assert(text.includes(`<html lang="${lang}"`), `${name} missing lang="${lang}"`);
    assert(text.includes(`dir="${meta.dir}"`), `${name} missing dir="${meta.dir}" from locales/${lang}/meta.json`);
    assertFontPreload(name, text, {localized: true, preloadFont});
  }
}
for (const name of files) {
  if (!name.endsWith('.html') || derivedLangs.some(lang => name.startsWith(`${lang}/`))) continue;
  assertFontPreload(name, await readFile(path.join('public', name), 'utf8'));
}
assert(!(await lstat('public')).isSymbolicLink());
await rm('dist', {recursive: true, force: true});
for (const name of files) {
  await mkdir(path.dirname(path.join('dist', name)), {recursive: true});
  await copyFile(path.join('public', name), path.join('dist', name));
}
// Landing version = deploy commit SHA. Emitted only into dist/ (never into
// public/, which stays the hand-curated allowlist); served as /version.json.
const version = {
  app: 'emberstage-landing',
  sha: process.env.GITHUB_SHA || 'dev',
  builtAt: new Date().toISOString(),
  assets: files.length,
};
await writeFile(path.join('dist', 'version.json'), JSON.stringify(version, null, 2) + '\n');
// Cloudflare Pages edge headers. Emitted only into dist/ (never into public/
// or assets.json) so structure checks and Pages details.files stay unchanged.
// No catch-all /* Cache-Control rule so Cloudflare does not append duplicate
// header values; unversioned /downloads/Emberstage-Camera.apk is omitted.
const headers = [
  '/*.woff2',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/*.webp',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/*.css',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/*.js',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/*.html',
  '  Cache-Control: public, max-age=0, must-revalidate',
  '',
  '/docs/search-index.json',
  '  Cache-Control: public, max-age=3600, stale-while-revalidate=86400',
  '',
  '/*/docs/search-index.json',
  '  Cache-Control: public, max-age=3600, stale-while-revalidate=86400',
  '',
  '/version.json',
  '  Cache-Control: public, max-age=0, must-revalidate',
  '',
].join('\n');
await writeFile(path.join('dist', '_headers'), headers);
console.log(`Built ${files.length} static assets; no network or runtime configuration.`);
