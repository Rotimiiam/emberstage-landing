# Landing localization

Static, build-time localization for `emberstage.live` (design:
`emberstage-desk/docs/LOCALIZATION-DESIGN.md` §§3.2/4.1/7-W2). English stays
canonical at the root; each locale is a generated tree under
`public/<lang>/`, committed to git and published through the `assets.json`
allowlist by the unchanged `scripts/build.mjs` copy pipeline. No runtime JS,
no new dependencies (Node stdlib only).

## Status (Waves 1–2)

| Locale | Pages | Status |
|---|---|---|
| `es` Español | pricing, downloads, docs-index, docs-desk-quickstart, docs-portal-guide, privacy, terms | AI draft — **beta** |
| `fr` Français | pricing, downloads, docs-index, docs-desk-quickstart, docs-portal-guide, privacy, terms | AI draft — **beta** |
| `pt` Português | pricing, downloads, docs-index, docs-desk-quickstart, docs-portal-guide, privacy, terms | AI draft — **beta** |
| `de` Deutsch | pricing, downloads, docs-index, docs-desk-quickstart, docs-portal-guide, privacy, terms | AI draft — **beta** |
| `ar` العربية | pricing, downloads, docs-index, docs-desk-quickstart, docs-portal-guide, privacy, terms | AI draft — **beta**, `dir="rtl"` (logical-property CSS; bundled Noto Sans Arabic) |

The home page (`/`) is not localized yet: its copy is injected by `film.js`
and is a separate wave. Docs/privacy/terms strings keep literal UI strings
(control names, settings section names, role names) in English where the
prose quotes the current English interface.

Every locale is `beta: true` in its `locales/<lang>/meta.json` until a native
reviewer approves it. Beta is not cosmetic: the first-visit redirect on `/`
(`public/film.js`, `BETA_LOCALES`) mirrors those flags and deliberately does
**not** auto-redirect visitors to beta locales. Promotion = native review,
set `beta: false` in `meta.json`, remove the locale from `BETA_LOCALES` in
`film.js` (and bump the `film.js?v=` cache suffix in `index.html` +
`tests/verify.mjs` together), then rebuild.

Pricing amounts (₦3,000 today) are copied from the English source untouched;
regional pricing display is a separate lane and must not be bound to language.

## Workflow

1. Edit English copy in `public/pricing.html` / `public/downloads.html` /
   `public/docs/*.html` / `public/privacy.html` / `public/terms.html` and
   `locales/en/<page>.json` together — same change, verbatim copy. Mark
   strings with the attributes below; the English pages ship with inert
   `data-i18n*` attributes, generated locale pages have them stripped.
2. Translate `locales/<lang>/<page>.json`. Keep brand terms untranslated
   (Emberstage, Desk, OBS, GitHub Releases, file names, versions, SHA-256)
   and keep placeholders identical to English.
3. Regenerate: `node scripts/build-locales.mjs`
   (add `--strict` or set `LOCALES_STRICT=1` to fail on any warning —
   missing keys, placeholder mismatches. CI should run strict before a
   locale leaves beta.)
4. List new generated files in `assets.json` (sorted), then
   `npm test && npm run build`. Commit English source, string tables, and
   generated pages together — generated files are committed, not built in
   CI, so a stale tree is a reviewable diff.

Missing keys fall back to English with a printed warning (strict mode turns
warnings into a failed build).

## Key conventions

| Attribute | Replaces |
|---|---|
| `data-i18n="key"` | element text content |
| `data-i18n-title="key"` | `<title>` text |
| `data-i18n-meta="key"` | `content="…"` of that `<meta>` (description, og:title, og:description) |
| `data-i18n-aria-label="key"` | `aria-label="…"` |
| `data-i18n-alt="key"` | `alt="…"` |

Mixed-content strings keep their markup via placeholders that must match
English exactly: `{arrow}` (the `<span aria-hidden="true">→</span>`) and
`{link}` (the single inline `<a>`), e.g. `obs.footnote`. Docs/legal pages add
numbered inline tokens: `{strong1}…{endstrong1}`, `{em1}…{endem1}` and
`{time1}…{endtime1}` keep the translated text inside the original tag;
`{link1}…{endlink1}`, `{link2}…{endlink2}` do the same for multiple anchors
in one string. `{code1}…{endcode1}` and `{span1}…{endspan1}` (index/number
spans) are restored verbatim from English — their translated content is
discarded, so `<code>` text is byte-identical in every locale. Never put
`data-i18n` on `<code>`/`<pre>` itself.

## URL rules

- Canonical + `hreflang` alternates (all locales + `x-default`→en) on every
  generated page and on the English sources.
- Internal links to generated pages are prefixed: `/pricing` →
  `/<lang>/pricing`, `/docs/portal-guide` → `/<lang>/docs/portal-guide`
  (an `.html` suffix, where the English source uses one, is preserved).
  The not-yet-localized home page (`/`) stays at the English root — see
  `LOCALIZED_PATHS` in `scripts/build-locales.mjs`.
- Relative assets are resolved against the English source directory and
  re-rooted (`film.css` → `/film.css`, `../docs.css` → `/docs.css`,
  `shots/x.png` → `/docs/shots/x.png`).
- Footer switchers are plain links (`data-locale-switcher` in the English
  source exempts them from prefixing); no JS on pricing/downloads, ever —
  `tests/verify.mjs` enforces the script/form-free invariant in every locale.

## Adding a locale or page (later waves)

Add `locales/<lang>/meta.json` (`beta: true`) + string tables, extend
`ORDER` in the generator, add the page to `PAGES` (its canonical path joins
`LOCALIZED_PATHS` automatically), add the switcher/hreflang entries to the
English source, regenerate, extend the test locale lists, and update
`assets.json`.
