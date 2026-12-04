# Emberstage cinematic landing

Static HTML/CSS/JavaScript. The approved whole-service opening precedes the six
existing illustrative Desk scenes: wireless camera, Auto Verse, media, planned
song following, captions and streaming. The existing E identity, IBM Plex fonts,
booth/monitor registration and native geometry remain. Readings are simulated;
no microphone, camera, CPU telemetry, streaming or account API is called.

## Approved source and pacing

Promoted from the owner-approved December3,2026 corrected opening preview:
Stitch project `8643902531629831640`, screen `c5b9221ad96748e2a344d66baa5bdf2a`.
Artifacts remain in the separate `whole-service-opening-review` study lane.
No generation was repeated. The approved higher-detail booth is `booth-detail.webp`
(4800×3584,558070 bytes). It is existing illustrative artwork, not documentary
footage or a native screenshot.

The selected opening is “Your whole service. / One production desk.” with a
uniform black.72 cast. One playhead spans0–45: a5s introduction at1×, then the
existing authored0–40 scenes at0.5× (approximately85 real seconds unimpeded).
Title fades3.5–4.4, cast releases3.5–5, first task caption appears4.7–5.
No camera feed/CUT/Start is consumed beneath the introduction. End holds; no loop/audio.

Native scrollY deltas add/subtract `delta ×45/9600`, capped at±2 playhead seconds
per event. Automatic progression resumes after400ms input quiet from the reached
position, without elapsed-time catch-up. Hidden/offscreen/focused/reduced-motion
and persistent hold gates stop advancement. Resume resets the timestamp baseline;
frame stalls are capped at100ms. No wheel/touch/global-key trapping or scroll writes.

## Keyboard and reduced motion

No visible Play/Pause or bottom options row, and no below-film review-summary
section is shipped. The focus-only options panel retains the native “Hold
automatic story” checkbox and “Explore the six scenes without motion” entry link.
Tab reveals that panel. The checkbox persists across blur; focus within the film
also holds automatic progression. Native checkbox Space is not a global shortcut.

Activating static entry holds the story at the original camera representative
frame. The existing quiet Previous/Next controls then access all six representative
frames, with Planned song-follow labeling and simulated-reading caveats. This works
both with normal motion and with OS reduced motion. No autoplay focus movement or
caption live-region chatter; only deliberate user choices update the status region.
Reduced motion retains the readable introduction and removes the long runway;
it never starts automatic movement. Preference changes preserve the playhead.

The focused harness does not establish WCAG conformance. Actual Tab discovery,
screen-reader names/status, text zoom, pointer accessibility of the owner-selected
focus-only stop presentation and native browser behavior require browser review.

## Existing destinations and metadata

Production title, description, canonical/favicon and account/legal footer remain.
Open Graph metadata uses the existing approved 400×400 `native-logo.png` at its
absolute public HTTPS URL for link-preview thumbnails. No new artwork is added.
Pricing, Downloads and Account remain legitimate links. `/downloads` is the
availability page, not an invented installer; `/pricing` is informational managed
streaming pricing, not a paid Desk checkout. `pricing.html` and `downloads.html`
are unchanged. Film CSS keeps the base destination styles and applies the approved
opening corrections afterward, in their reviewed cascade order.

## Focused checks

```sh
node --check public/film-clock.js
node --check public/film.js
npm test
```

The harness covers metadata/assets/cache paths, absence of the removed review
section/bottom row, one clock/intro/slow idle/scroll boost/reverse/caps, persistent
focus/hold and hidden/offscreen/reduced resume, keyboard static entry/all six
normal/reduced chapters, original CUT/Start/OFF AIR/planned-song/telemetry invariants.
It uses a mock DOM, not browser/native rendering. Parent owns actual browser
pixels, native input, pacing, CodeScene, Git and deployment acceptance.

December 3 promotion verification: hosted preview `0450bd85.emberstage.pages.dev`
matched the runtime asset hashes. Parent Chrome checks covered the opening at
1440×900, 400×844, 390×844 and 320×568, real Tab/static-entry navigation through
all six reduced-motion scenes, normal intro/autoplay, wheel boost/reverse,
short-phone Audio/Health composition and existing destination routes. No review
section or bottom options row remains. Physical phone swipes, other browser
engines, screen readers and full WCAG conformance are not claimed.

CodeScene check and interactive staged delta completed with acknowledged warnings,
not a clean gate: film Code Health 7.05 (previously 7.49), clock 10.00, harness 9.68.
New findings concern chapter/click conditionals and the mock harness complexity;
existing camera/render complexity remains. No unrelated runtime refactor is included.

## Deployment boundary

The December 3 promotion used a narrow overlay because the former Desk landing
folder lacked live legal assets. This standalone repository now owns the complete
29-file inventory in `public/`. Its build publishes only `assets.json`, never this
design document, tests, secrets or study evidence. See `README.md` for the Pages
workflow, first-migration verification and rollback boundary. Native Desk and the
account portal remain separate.
