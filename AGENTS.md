# Emberstage landing

This repository owns only the marketing site at emberstage.live and www.emberstage.live. Native Desk is Rotimiiam/emberstage-desk; account/relay is Rotimiiam/emberstage.

- Keep every published asset in public/ and the explicit assets.json inventory. Build only copies that inventory to dist/. Never upload the repo root.
- Preserve existing motion, accessibility, legal/availability pages and approved artwork. New visual changes require owner-approved Google Stitch designs (project 8643902531629831640); record the screen in the commit. Metadata-only fixes and source moves are not redesigns.
- Run npm test, npm run build and git diff --check before committing. Verify the Rotimiiam identity before pushing; do not switch global GitHub identity.
- Once enabled, qualifying main pushes automatically deploy to the existing Cloudflare Pages project emberstage. Use a branch/PR for review. Do not change DNS, custom domains, account services, billing or native apps.
- See README.md before rollback. Stop automatic deployment first. Never put API tokens in files or logs.
