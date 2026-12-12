# Emberstage landing

Standalone source for <https://emberstage.live> and <https://www.emberstage.live>. Private repository: <https://github.com/Rotimiiam/emberstage-landing>.

The native app remains in `Rotimiiam/emberstage-desk`; the account portal and relay remain in `Rotimiiam/emberstage`. This repo does not deploy either.

## Develop

Use Node 24, then `npm ci`, `npm test`, and `npm run build`. Serve `dist/` with any static server. The build has no network fetches, app framework or runtime dependencies. Wrangler is pinned for CI deployment only.

`public/` contains all 112 deployed files, including legal, availability and docs pages and historical screenshots. `assets.json` is the explicit publication allowlist; update it deliberately with any addition/removal. Root documentation, tests, configuration and secrets are never published. `public/README.md` is a legacy public asset retained byte-for-byte for migration preservation, not current operational instructions.

## Localization

Pricing, downloads, the three docs guides, privacy and terms ship as generated locale trees (`public/<lang>/pricing.html`, `public/<lang>/downloads.html`, `public/<lang>/docs/*.html`, `public/<lang>/privacy.html`, `public/<lang>/terms.html` for `es`, `fr`, `pt`, `de`, `ar`, `ha`, `ig`, `yo`), built by `scripts/build-locales.mjs` from keyed English sources and `locales/<lang>/*.json` string tables. The home page is not localized yet (its film.js-injected copy is a separate wave). Generated pages are committed and listed in `assets.json`; `npm run build` copies them unchanged. All eight locales are AI-draft **beta** pending native review (see `locales/README.md`): they are reached via footer switcher links and `hreflang`, and the first-visit redirect on `/` deliberately does not auto-redirect to beta locales yet. Arabic ships `dir="rtl"` (from `locales/ar/meta.json`) with logical-property CSS; bundled Noto Sans / Noto Sans Arabic faces cover the glyphs IBM Plex Sans and JetBrains Mono lack (Arabic script, Yoruba/Hausa/Igbo letters) via cmap fallback.

## Automatic deployment

Cloudflare's existing Direct Upload project cannot acquire native Git integration. GitHub Actions runs the focused tests/build and uploads `dist/` using pinned Wrangler to the same Pages project, `emberstage`, account `f21a69cc332850946af3ef0eda93a2b2`. Both domains and DNS remain unchanged.

- `Validate` runs for pushes and pull requests without deployment credentials.
- `Pages` serializes deployments, rejects stale main commits, verifies the destination, uploads, then checks the deployment manifest and both domains.
- Main changes to public assets, build/test code, dependencies or the Pages workflow deploy automatically only when repository variable `PRODUCTION_DEPLOY_ENABLED` is `true`.
- `CLOUDFLARE_API_TOKEN` is stored only as an encrypted Actions secret. Its account-level Pages Edit scope is **not project-isolated**; it has no DNS permission. Credentials are exposed only to deploy/check steps, never PR checks or dependency installation.
- Manual `Pages` dispatch defaults to `preview`, a first-migration preservation gate, not an ongoing preview service: it deliberately refuses after production leaves the migration baseline. Production dispatch also requires the enable variable. No pull-request deployment receives secrets.
- Main requires the `Validate` check and rejects force pushes/deletion. Repository administrators retain their normal bypass; workflow deployment checks still run.

## Migration provenance

The initial source exports the committed landing at Desk `4db6d73` with its share-image metadata fix. Legal pages/CSS came from the existing local portal repository `site/`; screenshots came from existing local Desk landing assets. Historical `public/README.md` was recovered from Desk commit `97b2e72cffcfe7ece132ead12368a5b59ee4c175`. All 28 non-index assets matched production's exact Pages hashes; only index.html changes (`ab2777fde6235115d41bd531d09bc797`). No cloud file was transferred through the Mac.

`migration/baseline.json` records the 29-path production manifest for `be197b56-01d4-45b8-b6f8-6ed6ddc34914`. Both this deployment and older visual rollback `9c40465f-d7d0-4403-9b73-31b59c440a0b` were verified available before migration. There are no deployed Functions, custom `_headers` or `_redirects` files. Existing Pages clean-URL behavior is retained.

Approved designs and known browser/accessibility limitations remain documented in `DESIGN.md`. The source move and social metadata do not change the rendered story. Actual WhatsApp cache refresh is not implied by a successful crawler fetch.

## Rollback

1. Set `PRODUCTION_DEPLOY_ENABLED=false`, disable the `Pages` workflow and reconcile/cancel any in-flight deployment. A Git revert alone is not rollback.
2. Verify current Cloudflare deployment and choose a retained successful production deployment. For this migration the prior deployment is `be197b56-01d4-45b8-b6f8-6ed6ddc34914`.
3. Use the existing project's **Manage deployment → Rollback** action. Do not create a replacement project or edit DNS. Verify both domains and their legal/download routes.
4. Reconcile source to the intended deployed version and run checks before re-enabling automation.

Production activation is recorded in `migration/2026-12-04.json`. Automatic deployment is enabled. The first production run used verified source `a693b21845cc706d8bcfa82baf8063db67c80dca`; it changed only index.html in the existing 29-file deployment.
