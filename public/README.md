# Emberstage landing

This is the authoritative Stitch v5.2 landing design made deployable as a standalone static page. Serve this directory directly on a static host; no build step is required. The shared brand's `logo.svg` and `logo.png` are copied unchanged, and all three brand images use `./logo.svg`.

## Local preview

From `landing/`, run:

```sh
python3 -m http.server
```

Open http://localhost:8000. Tailwind CDN and Google Fonts are retained, so fully styled previews require internet access.

## Design copy, not shipping claims

The mock's capability claims—including NDI 5.6, Dante, DeckLink, SRT failover, 4K60 NVENC, Stream Deck plugin, and ProRes—are **ASPIRATIONAL design copy, not verified implemented features**. Do not treat them as shipping claims. Version, availability, performance, and download language likewise remain mock copy; download links are placeholders, not release artifacts.

## Screenshots

The six product images are REAL captures of the Emberstage Studio app (not the
blurry Stitch design mocks). Bundled locally under `screenshots/`, captured
2026-11-22 from the running 1400×770 window at 2× device scale (2972×1674
source). Detail crops are Lanczos-upscaled. They show the live Studio console,
PTZ dock, audio mixer, scripture/cue deck, transition hub, and scenes/sources
docks with honest "device not connected" / n/a state — no fabricated feed.
Regenerate them from the app when v1.0 is ready.

Google Fonts and Tailwind CDN are still loaded from their CDNs (fully styled
preview requires internet). Local HTML parsing is structural verification only,
not visual acceptance.
