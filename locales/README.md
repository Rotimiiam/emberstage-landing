# Landing localization

Static, build-time localization for `emberstage.live` (design:
`emberstage-desk/docs/LOCALIZATION-DESIGN.md` §§3.2/4.1/7-W2). English stays
canonical at the root; each locale is a generated tree under
`public/<lang>/`, committed to git and published through the `assets.json`
allowlist by the unchanged `scripts/build.mjs` copy pipeline. No runtime JS,
no new dependencies (Node stdlib only).

## Status (Wave 1)

| Locale | Pages | Status |
|---|---|---|
| `es` Español | pricing, downloads | AI draft — **beta** |
| `fr` Français | pricing, downloads | AI draft — **beta** |
| `pt` Português | pricing, downloads | AI draft — **beta** |
| `de` Deutsch | pricing, downloads | AI draft — **beta** |
| `ar` العربية | pricing, downloads | AI draft — **beta**, strings-first `dir="ltr"` (RTL layout is a later wave) |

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

1. Edit English copy in `public/pricing.html` / `public/downloads.html` and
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
English: `{arrow}` (the `<span aria-hidden="true">→</span>`) and `{link}`
(the single inline `<a>`), e.g. `obs.footnote`.

## URL rules

- Canonical + `hreflang` alternates (all locales + `x-default`→en) on every
  generated page and on the English sources.
- Internal links to generated pages are prefixed: `/pricing` →
  `/<lang>/pricing`. Links to not-yet-localized pages (`/`, `/docs`,
  `/privacy`, `/terms`) stay at the English root until their waves land —
  see `PREFIX_PAGES` in `scripts/build-locales.mjs`.
- Relative assets are re-rooted (`film.css` → `/film.css`).
- Footer switchers are plain links (`data-locale-switcher` in the English
  source exempts them from prefixing); no JS on pricing/downloads, ever —
  `tests/verify.mjs` enforces the script/form-free invariant in every locale.

## Adding a locale or page (later waves)

Add `locales/<lang>/meta.json` (`beta: true`) + string tables, extend
`ORDER` in the generator, add the page to `PAGES`/`PREFIX_PAGES`, add the
switcher/hreflang entries to the English source, regenerate, extend the
test locale lists, and update `assets.json`.
