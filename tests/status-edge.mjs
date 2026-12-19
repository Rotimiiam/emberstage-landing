import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CACHE_TTL_MS,
  FAILURE_COOLDOWN_MS,
  FETCH_TIMEOUT_MS,
  deriveOverallState,
  formatUtcTimestamp,
  handleStatusRequest,
  injectStatusHtml,
  probeEndpoint,
  probePlatformStatus,
  resolveIncidentNotice
} from '../functions/_lib/status.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const enStatusHtml = fs.readFileSync(path.join(root, 'public/status.html'), 'utf8');
const arStatusHtml = fs.readFileSync(path.join(root, 'public/ar/status.html'), 'utf8');
const esStatusHtml = fs.readFileSync(path.join(root, 'public/es/status.html'), 'utf8');

// 1. Constants within spec bounds (30-60s TTL, <= 3s timeout)
assert(CACHE_TTL_MS >= 30_000 && CACHE_TTL_MS <= 60_000, `CACHE_TTL_MS must be 30-60s, got ${CACHE_TTL_MS}`);
assert(FETCH_TIMEOUT_MS <= 3_000, `FETCH_TIMEOUT_MS must be <= 3s, got ${FETCH_TIMEOUT_MS}`);
assert(FAILURE_COOLDOWN_MS >= 5_000, 'FAILURE_COOLDOWN_MS must be positive');

// 2. Probes exact verified public endpoints and caches for TTL (never probes 127.0.0.1:8787)
{
  const cache = new Map();
  const seenUrls = [];
  let t = 1_700_000_000_000;
  const mockFetch = async (url) => {
    seenUrls.push(url);
    assert(!url.includes('127.0.0.1'), 'Must never probe internal loopback relay endpoint');
    assert(!url.endsWith('/health'), 'Must not fabricate public /health endpoint');
    t += 25;
    return { ok: true, status: 200 };
  };

  const snap1 = await probePlatformStatus({
    fetchImpl: mockFetch,
    cache,
    now: 1_700_000_000_000,
    nowFn: () => t
  });
  assert.equal(snap1.source, 'live');
  assert.equal(snap1.overall, 'operational');
  assert.equal(snap1.components.portal.state, 'operational');
  assert.equal(snap1.components.billing.state, 'operational');
  assert.equal(snap1.components.landing.state, 'operational');
  assert.deepEqual(seenUrls.sort(), [
    'https://account.emberstage.live/api/auth/config',
    'https://account.emberstage.live/api/billing/plan',
    'https://account.emberstage.live/app',
    'https://emberstage.live/version.json'
  ]);

  // Cache hit within TTL does not call upstream again
  const snap2 = await probePlatformStatus({
    fetchImpl: mockFetch,
    cache,
    now: 1_700_000_000_000 + CACHE_TTL_MS - 1_000,
    nowFn: () => t
  });
  assert.equal(snap2.source, 'cache');
  assert.equal(seenUrls.length, 4);

  // Stale-while-revalidate after TTL with waitUntil returns stale immediately and refreshes in background
  const pending = [];
  const snap3 = await probePlatformStatus({
    fetchImpl: mockFetch,
    cache,
    now: 1_700_000_000_000 + CACHE_TTL_MS + 1_000,
    nowFn: () => t,
    waitUntil: (p) => pending.push(p)
  });
  assert.equal(snap3.source, 'stale');
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(seenUrls.length, 8);
}

// 3. In-flight request coalescing prevents thundering herd on cache miss
{
  const cache = new Map();
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, status: 200 };
  };
  const [a, b] = await Promise.all([
    probePlatformStatus({ fetchImpl: mockFetch, cache, now: 5_000 }),
    probePlatformStatus({ fetchImpl: mockFetch, cache, now: 5_000 })
  ]);
  assert.equal(calls, 4, 'Concurrent misses should coalesce to a single 4-endpoint probe batch');
  assert.equal(a.overall, 'operational');
  assert.equal(b.overall, 'operational');
}

// 4. Clean degradation on partial failure, timeout, and full outage + failure cooldown
{
  const cache = new Map();
  const partialFetch = async (url) => {
    if (url.endsWith('/api/auth/config')) {
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      throw err;
    }
    return { ok: true, status: 200 };
  };
  const degraded = await probePlatformStatus({ fetchImpl: partialFetch, cache, now: 10_000 });
  assert.equal(degraded.overall, 'degraded');
  assert.equal(degraded.components.portal.state, 'degraded');
  assert.match(degraded.components.portal.metric, /1\/2 checks \(timeout\)/);
  assert.equal(degraded.components.billing.state, 'operational');
  assert.equal(degraded.components.landing.state, 'operational');

  const outageCache = new Map();
  let outageCalls = 0;
  const downFetch = async () => {
    outageCalls++;
    const err = new Error('timed out');
    err.name = 'TimeoutError';
    throw err;
  };
  const outage = await probePlatformStatus({ fetchImpl: downFetch, cache: outageCache, now: 20_000 });
  assert.equal(outage.overall, 'outage');
  assert.equal(outage.components.portal.state, 'outage');
  assert.equal(outage.components.billing.state, 'outage');
  assert.equal(outage.components.landing.state, 'outage');
  assert.equal(outageCalls, 4);

  // Within failure cooldown, should serve cached outage without hammering upstream
  const cooled = await probePlatformStatus({ fetchImpl: downFetch, cache: outageCache, now: 25_000 });
  assert.equal(cooled.overall, 'outage');
  assert.equal(outageCalls, 4);
}

// 5. Incident notice resolution & overall state escalation
{
  assert.equal(resolveIncidentNotice({}), null);
  const inc = resolveIncidentNotice({
    STATUS_INCIDENT_TITLE: 'Relay maintenance <EU>',
    STATUS_INCIDENT_MESSAGE: 'Managed relay restart in progress.',
    STATUS_INCIDENT_SEVERITY: 'degraded'
  });
  assert.deepEqual(inc, {
    title: 'Relay maintenance <EU>',
    message: 'Managed relay restart in progress.',
    severity: 'degraded'
  });
  assert.equal(deriveOverallState({ portal: { state: 'operational' } }, inc), 'degraded');
}

// 6. Server-side HTML injection preserves localization, injects UTC timestamp & incident banner, and stays script/form-free
{
  const checkedAtMs = Date.UTC(2026, 11, 18, 22, 15, 0);
  const snapshot = {
    overall: 'operational',
    checkedAtMs,
    checkedAtIso: new Date(checkedAtMs).toISOString(),
    checkedAtUtc: formatUtcTimestamp(checkedAtMs),
    source: 'live',
    incident: null,
    components: {
      portal: { state: 'operational', metric: '2/2 checks · 42 ms' },
      billing: { state: 'operational', metric: 'HTTP 200 · 31 ms' },
      landing: { state: 'operational', metric: 'HTTP 200 · 12 ms' }
    }
  };

  const renderedEn = injectStatusHtml(enStatusHtml, snapshot);
  assert.match(renderedEn, /data-status-overall="operational"/);
  assert.match(renderedEn, /<span data-overall-label="operational"[^>]*>All monitored public services are operational<\/span>/);
  assert(!/<span data-overall-label="operational"[^>]*hidden/.test(renderedEn));
  assert.match(renderedEn, /<span data-overall-label="outage"[^>]*hidden>/);
  assert.match(renderedEn, /<time data-status-checked-at datetime="2026-12-18T22:15:00\.000Z">2026-12-18 22:15:00 UTC<\/time>/);
  assert.match(renderedEn, /<span class="status-metric" data-status-metric="portal">2\/2 checks · 42 ms<\/span>/);
  assert.match(renderedEn, /127\.0\.0\.1:8787\/health/);
  assert(!/<script\b|<form\b/i.test(renderedEn), 'EN /status must stay script/form-free');

  // Arabic RTL & Spanish preserve localized labels when injected
  const renderedAr = injectStatusHtml(arStatusHtml, snapshot);
  assert.match(renderedAr, /<html lang="ar" dir="rtl">/);
  assert.match(renderedAr, /جميع الخدمات العامّة المراقَبة تعمل بشكل طبيعي/);
  assert(!/<span data-status-badge="portal:operational"[^>]*hidden/.test(renderedAr));
  assert(!/<script\b|<form\b/i.test(renderedAr), 'AR /status must stay script/form-free');

  const renderedEs = injectStatusHtml(esStatusHtml, {
    ...snapshot,
    overall: 'degraded',
    incident: { title: 'Aviso <test>', message: 'Mantenimiento programado.', severity: 'degraded' }
  });
  assert.match(renderedEs, /data-status-overall="degraded"/);
  assert(!/<section class="status-incident"[^>]*hidden/.test(renderedEs));
  assert.match(renderedEs, /Aviso &lt;test&gt;/, 'Incident title must be HTML-escaped');
  assert.match(renderedEs, /Mantenimiento programado\./);
  assert(!/<script\b|<form\b/i.test(renderedEs), 'ES /status must stay script/form-free');
}

// 7. Full handleStatusRequest end-to-end with concurrent context.next() and headers
{
  const cache = new Map();
  const context = {
    request: new Request('https://emberstage.live/status'),
    env: {},
    next: async () => new Response(enStatusHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  };
  const res = await handleStatusRequest(context, {
    cache,
    fetchImpl: async () => ({ ok: true, status: 200 }),
    now: Date.UTC(2026, 11, 18, 22, 30, 0)
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=30, s-maxage=45');
  assert.equal(res.headers.get('x-emberstage-status-source'), 'live');
  assert.equal(res.headers.get('x-emberstage-status-overall'), 'operational');
  const body = await res.text();
  assert.match(body, /2026-12-18 22:30:00 UTC/);
  assert(!/<script\b|<form\b/i.test(body));
}

// 8. ReadableStream probe response bodies are cancelled immediately on 2xx, non-2xx, and rejecting cancel()
{
  const makeTrackedResponse = (status) => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([123, 125]));
      },
      cancel() {
        cancelled = true;
      }
    });
    return {
      response: new Response(stream, { status }),
      isCancelled: () => cancelled
    };
  };

  // 8a. All 4 probe streams cancel on 2xx responses
  {
    const cache = new Map();
    const trackers = [];
    const fetchImpl = async () => {
      const tracked = makeTrackedResponse(200);
      trackers.push(tracked);
      return tracked.response;
    };
    const snap = await probePlatformStatus({ fetchImpl, cache, now: 30_000 });
    assert.equal(snap.overall, 'operational');
    assert.equal(trackers.length, 4);
    assert.equal(
      trackers.filter((entry) => entry.isCancelled()).length,
      4,
      'All 4 probe response bodies must be cancelled on 2xx responses'
    );
  }

  // 8b. All 4 probe streams cancel on non-2xx responses (HTTP 503)
  {
    const cache = new Map();
    const trackers = [];
    const fetchImpl = async () => {
      const tracked = makeTrackedResponse(503);
      trackers.push(tracked);
      return tracked.response;
    };
    const snap = await probePlatformStatus({ fetchImpl, cache, now: 40_000 });
    assert.equal(snap.overall, 'outage');
    assert.equal(trackers.length, 4);
    assert.equal(
      trackers.filter((entry) => entry.isCancelled()).length,
      4,
      'All 4 probe response bodies must be cancelled on non-2xx responses'
    );
  }

  // 8c. Rejecting body.cancel() and null bodies do not fail a valid probe or inflate latencyMs
  {
    let t = 1_000;
    let cancelAttempts = 0;
    const probe = await probeEndpoint({
      url: 'https://account.emberstage.live/app',
      nowFn: () => t,
      fetchImpl: async () => {
        t += 18;
        return {
          ok: true,
          status: 200,
          body: {
            cancel: async () => {
              cancelAttempts++;
              t += 250;
              throw new Error('stream cancel failed');
            }
          }
        };
      }
    });
    assert.equal(cancelAttempts, 1, 'body.cancel() should be invoked once');
    assert.equal(probe.ok, true, 'Rejecting body.cancel() must not fail a valid probe');
    assert.equal(probe.status, 200);
    assert.equal(probe.latencyMs, 18, 'Stream cancellation must not inflate reported latencyMs');
    assert.equal(probe.error, null);

    const nullBodyProbe = await probeEndpoint({
      url: 'https://emberstage.live/version.json',
      fetchImpl: async () => new Response(null, { status: 204 })
    });
    assert.equal(nullBodyProbe.ok, true);
    assert.equal(nullBodyProbe.status, 204);
    assert.equal(nullBodyProbe.error, null);
  }
}

console.log('PASS: edge status prober, 45s TTL caching, coalescing, SWR, failure cooldown, timeout degradation, incident banner, and script-free localized HTML injection.');
