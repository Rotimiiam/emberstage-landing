// Build-time docs search index generator (static Cloudflare Pages, zero runtime deps).
// Extracts page titles, section headings, anchor IDs, and plain-text snippets from
// English and all localized docs guides into public/docs/search-index.json and
// public/<lang>/docs/search-index.json.
import {readFile, writeFile, readdir, access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DOC_GUIDES = [
  'desk-quickstart',
  'portal-guide',
  'migration-guide',
  'obs-plugin-guide',
  'troubleshooting',
];

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITY_MAP[name.toLowerCase()] ?? match);
}

export function stripHtml(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function makeSnippet(text, maxLength = 180) {
  if (text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength);
  const boundary = sliced.lastIndexOf(' ');
  const trimmed = boundary > 80 ? sliced.slice(0, boundary) : sliced;
  return trimmed.replace(/[,:;.\-\s]+$/, '') + '...';
}

export function extractGuideEntries(html, slug, lang) {
  const article = html.match(/<article\b[^>]*class="article-main"[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? html;
  const pageTitle = stripHtml(article.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? slug);
  const eyebrow = stripHtml(article.match(/<p\b[^>]*class="eyebrow"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '');
  const pageUrl = lang === 'en' ? `/docs/${slug}` : `/${lang}/docs/${slug}`;

  const entries = [];
  const sectionRegex = /<section\b[^>]*class="doc-section"[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/section>/gi;
  for (const match of article.matchAll(sectionRegex)) {
    const id = match[1];
    const bodyHtml = match[2];
    const rawHeading = bodyHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? '';
    const heading = stripHtml(rawHeading.replace(/<span\b[^>]*class="index"[^>]*>[\s\S]*?<\/span>/gi, ' '));
    const withoutHeading = bodyHtml.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/i, ' ');
    const plainText = stripHtml(withoutHeading);
    entries.push({
      id,
      pageTitle,
      eyebrow,
      heading,
      url: `${pageUrl}#${id}`,
      snippet: makeSnippet(plainText, 180),
      text: plainText.slice(0, 1200),
    });
  }
  return entries;
}

async function discoverLocales() {
  const langs = ['en'];
  const entries = await readdir(path.join(root, 'locales'), {withFileTypes: true});
  for (const entry of entries.filter(e => e.isDirectory() && e.name !== 'en').sort((a, b) => a.name.localeCompare(b.name))) {
    try {
      await access(path.join(root, 'locales', entry.name, 'meta.json'));
      langs.push(entry.name);
    } catch {}
  }
  return langs;
}

async function buildLocaleIndex(lang) {
  const dir = lang === 'en' ? path.join(root, 'public', 'docs') : path.join(root, 'public', lang, 'docs');
  const entries = [];
  for (const slug of DOC_GUIDES) {
    const html = await readFile(path.join(dir, `${slug}.html`), 'utf8');
    entries.push(...extractGuideEntries(html, slug, lang));
  }
  const payload = {lang, entries};
  const outPath = path.join(dir, 'search-index.json');
  await writeFile(outPath, JSON.stringify(payload, null, 2) + '\n');
  return {lang, count: entries.length, outPath: path.relative(root, outPath)};
}

async function main() {
  const langs = await discoverLocales();
  for (const lang of langs) {
    const result = await buildLocaleIndex(lang);
    console.log(`${result.lang}: indexed ${result.count} sections -> ${result.outPath}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
