# Emberstage Plugins store (store-site)

Static preview of the plugin store for `plugins.emberstage.live`, built from the
owner-approved Stitch screens (project 8643902531629831640):

- Store home: `9129a9fc0d534efe8d7d194d57baa313`
- Plugin detail + publish: `51f78ec3e8ae4aaf8dce2b0d47b52f1c`

## Why this is not in `public/`

The landing site publishes only the files listed in `../assets.json` from
`../public/`. This directory sits **outside** `public/` on purpose, so nothing
here can deploy to `emberstage.live` through landing CI. It will become
`plugins.emberstage.live` only via the separate Phase 3 Pages project below.

## Contents

| File | What it is |
|---|---|
| `index.html` | Store home: header, hero, search + category-chip filtering (small inline script; cards render without JS), plugin cards, trust explainer, code-execution honesty banner. |
| `plugin.html` | Plugin detail (default: the Acme example) + Publish section (3 steps, disabled upload mock, publisher-key explainer). `?id=emberstage.sunday-gold-pack` swaps hero/copy for the second fixture. |
| `styles.css` | Standalone styles. Tokens copied from landing `public/docs.css`; no `/docs.css` imports. Fonts are copied into `fonts/`; brand marks into `assets/`. |
| `index.json` | **Example-fixture registry only** — the two design-mock plugins below. Not a live registry. |
| `index.json.sig` | **Placeholder, not a signature** (`placeholder-unsigned-fixture`). Never fake a valid signature in this directory. |

## Fixture data (not real listings)

Only two entries, both from the approved design mocks, each labelled
“Example fixture” on the pages and in `index.json` (`"fixture": true`):

1. `acme.countdown-clock` — “Service Countdown Clock”, Acme Media Team
   (example publisher), MCP server, v1.1.0. Mocks show it as Verified.
2. `emberstage.sunday-gold-pack` — “Sunday Gold Pack”, Emberstage,
   content pack, v2.3.1. Mocks show it as Official.

Versions, dates, tools and permissions come from the Stitch mocks and are
example data. Screenshot frames on the detail page are empty labelled frames —
no fake screenshots. Install buttons point at the inert `#install` anchor with
a placeholder package URL shown as text; there are no downloads to fetch.
The Publish “Upload” button is disabled: “Uploads open with store launch.”

## Honesty invariants (from the screens)

- MCP/WASM plugins **run programs** on the user's computer. Pages say so and
  show what each plugin asks Desk for; Desk verifies the publisher signature
  before anything installs.
- Content packs are **data only** — no code runs.
- Trust badges mean: Official = made by Emberstage, signed with the
  Emberstage plugin key; Verified = publisher known, key countersigned;
  Community = signed by its author, not reviewed by Emberstage.

## Phase 3 deploy plan (not done here)

1. Separate Cloudflare Pages project serving this directory as
   `plugins.emberstage.live` (DNS + custom domain are Phase 3 externals).
2. Packages hosted from R2 (e.g. `plugins.emberstage.live/packages/…`
   redirects/objects); URLs in `index.json` become real.
3. Real `index.json` generated from the publish pipeline, then signed:
   `PLUGIN_STORE_SIGNING_KEY` (a secret, never in this repo) signs the index
   and the result replaces `index.json.sig`. Desk verifies that signature
   before trusting the registry.
4. Publish/upload flow (signed-package upload, signature/permission checks,
   unpack safety) replaces the disabled mock button.

Until Phase 3, this directory is deploy-ready static code with fixture data
only — no backend, no uploads, no real signing keys, no live downloads.
