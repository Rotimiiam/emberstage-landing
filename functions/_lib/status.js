// Edge platform status prober & HTML transformer for Cloudflare Pages Functions.
// Probes verified public endpoints with short timeouts, 45s TTL caching,
// in-flight coalescing, stale-while-revalidate, and failure cooldown.
// Never probes or exposes internal loopback endpoints (e.g. 127.0.0.1:8787).

export const DEFAULT_ACCOUNT_BASE = 'https://account.emberstage.live';
export const DEFAULT_LANDING_BASE = 'https://emberstage.live';
export const CACHE_TTL_MS = 45_000;
export const FAILURE_COOLDOWN_MS = 15_000;
export const FETCH_TIMEOUT_MS = 2_500;

const VALID_SEVERITIES = new Set(['info', 'maintenance', 'degraded', 'outage']);
const STATE_RANK = Object.freeze({
  operational: 0,
  unknown: 1,
  degraded: 2,
  outage: 3
});

const defaultCache = new Map();
const inflightByCache = new WeakMap();

function getInflightMap(cache) {
  let inflight = inflightByCache.get(cache);
  if (!inflight) {
    inflight = new Map();
    inflightByCache.set(cache, inflight);
  }
  return inflight;
}

function normalizeBase(base, fallback) {
  return String(base || fallback).trim().replace(/\/+$/, '');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatUtcTimestamp(ms) {
  const iso = new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

export async function probeEndpoint({ url, fetchImpl, timeoutMs = FETCH_TIMEOUT_MS, nowFn = Date.now }) {
  const started = nowFn();
  let response = null;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json, text/html;q=0.9, */*;q=0.8' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    const latencyMs = Math.max(0, Math.round(nowFn() - started));
    const status = Number(response?.status) || 0;
    const ok = Boolean(response?.ok) || (status >= 200 && status < 400);
    return {
      url,
      ok,
      status,
      latencyMs,
      error: ok ? null : `HTTP ${status || 'error'}`
    };
  } catch (err) {
    const latencyMs = Math.max(0, Math.round(nowFn() - started));
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      url,
      ok: false,
      status: 0,
      latencyMs,
      error: isTimeout ? 'timeout' : 'unreachable'
    };
  } finally {
    try {
      await response?.body?.cancel?.();
    } catch {
      // Ignore stream cancellation errors so valid probes still resolve cleanly.
    }
  }
}

function summarizeSingleProbe(probe) {
  if (probe.ok) {
    return {
      state: 'operational',
      latencyMs: probe.latencyMs,
      status: probe.status,
      metric: `HTTP ${probe.status} · ${probe.latencyMs} ms`
    };
  }
  const metric = probe.status > 0
    ? `HTTP ${probe.status} · ${probe.latencyMs} ms`
    : (probe.error === 'timeout' ? `Timeout (>${FETCH_TIMEOUT_MS} ms)` : 'Unreachable');
  return {
    state: probe.status >= 400 && probe.status < 500 ? 'degraded' : 'outage',
    latencyMs: probe.latencyMs,
    status: probe.status,
    metric
  };
}

function summarizePortalProbes(appProbe, authProbe) {
  const passed = (appProbe.ok ? 1 : 0) + (authProbe.ok ? 1 : 0);
  const maxLatency = Math.max(appProbe.latencyMs, authProbe.latencyMs);
  if (passed === 2) {
    return {
      state: 'operational',
      latencyMs: maxLatency,
      checksPassed: 2,
      checksTotal: 2,
      metric: `2/2 checks · ${maxLatency} ms`
    };
  }
  if (passed === 1) {
    const failed = appProbe.ok ? authProbe : appProbe;
    const reason = failed.status > 0 ? `HTTP ${failed.status}` : failed.error;
    return {
      state: 'degraded',
      latencyMs: maxLatency,
      checksPassed: 1,
      checksTotal: 2,
      metric: `1/2 checks (${reason}) · ${maxLatency} ms`
    };
  }
  const reason = appProbe.error === 'timeout' && authProbe.error === 'timeout'
    ? 'Timeout'
    : (appProbe.status > 0 ? `HTTP ${appProbe.status}` : 'Unreachable');
  return {
    state: 'outage',
    latencyMs: maxLatency,
    checksPassed: 0,
    checksTotal: 2,
    metric: `0/2 checks (${reason})`
  };
}

export function deriveOverallState(components, incident) {
  let worst = 'operational';
  for (const comp of Object.values(components || {})) {
    const state = comp?.state || 'unknown';
    if ((STATE_RANK[state] ?? 1) > (STATE_RANK[worst] ?? 0)) {
      worst = state;
    }
  }
  if (incident && (incident.severity === 'outage' || incident.severity === 'degraded')) {
    if ((STATE_RANK[incident.severity] ?? 0) > (STATE_RANK[worst] ?? 0)) {
      worst = incident.severity;
    }
  }
  return worst;
}

export function resolveIncidentNotice(env) {
  const title = typeof env?.STATUS_INCIDENT_TITLE === 'string' ? env.STATUS_INCIDENT_TITLE.trim() : '';
  const message = typeof env?.STATUS_INCIDENT_MESSAGE === 'string' ? env.STATUS_INCIDENT_MESSAGE.trim() : '';
  if (!title && !message) return null;
  const rawSeverity = typeof env?.STATUS_INCIDENT_SEVERITY === 'string'
    ? env.STATUS_INCIDENT_SEVERITY.trim().toLowerCase()
    : 'degraded';
  const severity = VALID_SEVERITIES.has(rawSeverity) ? rawSeverity : 'degraded';
  return {
    title: title || 'Service notice',
    message,
    severity
  };
}

function buildFallbackSnapshot(now, incident) {
  const components = {
    portal: { state: 'unknown', latencyMs: null, metric: 'Check unavailable' },
    billing: { state: 'unknown', latencyMs: null, metric: 'Check unavailable' },
    landing: { state: 'unknown', latencyMs: null, metric: 'Check unavailable' }
  };
  return {
    overall: deriveOverallState(components, incident),
    checkedAtMs: now,
    checkedAtIso: new Date(now).toISOString(),
    checkedAtUtc: formatUtcTimestamp(now),
    source: 'fallback',
    incident: incident || null,
    components
  };
}

function refreshStatus({
  cacheKey,
  accountBase,
  landingBase,
  fetchImpl,
  cache,
  cacheTtlMs,
  failureCooldownMs,
  timeoutMs,
  now,
  nowFn,
  incident
}) {
  const inflight = getInflightMap(cache);
  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const [appProbe, authProbe, billingProbe, landingProbe] = await Promise.all([
        probeEndpoint({ url: `${accountBase}/app`, fetchImpl, timeoutMs, nowFn }),
        probeEndpoint({ url: `${accountBase}/api/auth/config`, fetchImpl, timeoutMs, nowFn }),
        probeEndpoint({ url: `${accountBase}/api/billing/plan`, fetchImpl, timeoutMs, nowFn }),
        probeEndpoint({ url: `${landingBase}/version.json`, fetchImpl, timeoutMs, nowFn })
      ]);

      const components = {
        portal: summarizePortalProbes(appProbe, authProbe),
        billing: summarizeSingleProbe(billingProbe),
        landing: summarizeSingleProbe(landingProbe)
      };

      const allFailed = !appProbe.ok && !authProbe.ok && !billingProbe.ok && !landingProbe.ok;
      const checkedAtMs = now;
      const snapshot = {
        overall: deriveOverallState(components, incident),
        checkedAtMs,
        checkedAtIso: new Date(checkedAtMs).toISOString(),
        checkedAtUtc: formatUtcTimestamp(checkedAtMs),
        source: 'live',
        incident: incident || null,
        components
      };

      cache.set(cacheKey, {
        snapshot,
        expiresAt: checkedAtMs + (allFailed ? failureCooldownMs : cacheTtlMs),
        retryAfter: allFailed ? checkedAtMs + failureCooldownMs : 0
      });
      return snapshot;
    } catch {
      const prev = cache.get(cacheKey);
      cache.set(cacheKey, {
        snapshot: prev?.snapshot || null,
        expiresAt: prev?.expiresAt || 0,
        retryAfter: now + failureCooldownMs
      });
      if (prev?.snapshot) {
        return {
          ...prev.snapshot,
          incident: incident || null,
          overall: deriveOverallState(prev.snapshot.components, incident),
          source: 'stale'
        };
      }
      return buildFallbackSnapshot(now, incident);
    }
  })().finally(() => {
    if (inflight.get(cacheKey) === promise) {
      inflight.delete(cacheKey);
    }
  });

  inflight.set(cacheKey, promise);
  return promise;
}

export async function probePlatformStatus({
  accountBase = DEFAULT_ACCOUNT_BASE,
  landingBase = DEFAULT_LANDING_BASE,
  fetchImpl = globalThis.fetch,
  cache = defaultCache,
  cacheTtlMs = CACHE_TTL_MS,
  failureCooldownMs = FAILURE_COOLDOWN_MS,
  timeoutMs = FETCH_TIMEOUT_MS,
  now = Date.now(),
  nowFn = Date.now,
  waitUntil,
  incident = null
} = {}) {
  const normAccount = normalizeBase(accountBase, DEFAULT_ACCOUNT_BASE);
  const normLanding = normalizeBase(landingBase, DEFAULT_LANDING_BASE);
  const cacheKey = `${normAccount}|${normLanding}`;
  const cached = cache.get(cacheKey);

  if (cached?.snapshot && cached.expiresAt > now) {
    return {
      ...cached.snapshot,
      incident: incident || null,
      overall: deriveOverallState(cached.snapshot.components, incident),
      source: 'cache'
    };
  }

  if (cached && cached.retryAfter > now) {
    if (cached.snapshot) {
      return {
        ...cached.snapshot,
        incident: incident || null,
        overall: deriveOverallState(cached.snapshot.components, incident),
        source: 'stale'
      };
    }
    return buildFallbackSnapshot(now, incident);
  }

  if (cached?.snapshot && typeof waitUntil === 'function') {
    const bg = refreshStatus({
      cacheKey,
      accountBase: normAccount,
      landingBase: normLanding,
      fetchImpl,
      cache,
      cacheTtlMs,
      failureCooldownMs,
      timeoutMs,
      now,
      nowFn,
      incident
    });
    bg.catch(() => {});
    waitUntil(bg);
    return {
      ...cached.snapshot,
      incident: incident || null,
      overall: deriveOverallState(cached.snapshot.components, incident),
      source: 'stale'
    };
  }

  return refreshStatus({
    cacheKey,
    accountBase: normAccount,
    landingBase: normLanding,
    fetchImpl,
    cache,
    cacheTtlMs,
    failureCooldownMs,
    timeoutMs,
    now,
    nowFn,
    incident
  });
}

function setTagHidden(tag, shouldHide) {
  const stripped = tag.replace(/\s+hidden(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
  return shouldHide ? stripped.replace(/>$/, ' hidden>') : stripped;
}

function setAttr(tag, name, value) {
  const escaped = escapeHtml(value);
  const re = new RegExp(`\\b${name}="[^"]*"`, 'i');
  if (re.test(tag)) {
    return tag.replace(re, `${name}="${escaped}"`);
  }
  return tag.replace(/>$/, ` ${name}="${escaped}">`);
}

export function injectStatusHtml(html, snapshot) {
  let out = String(html);
  const overall = snapshot?.overall || 'unknown';
  const components = snapshot?.components || {};

  // Overall banner state attribute and localized headline spans
  out = out.replace(/<section\b[^>]*\bdata-status-overall="[^"]*"[^>]*>/i, (tag) => {
    return setAttr(tag, 'data-status-overall', overall);
  });
  out = out.replace(/<span\b[^>]*\bdata-overall-label="(operational|degraded|outage|unknown)"[^>]*>/gi, (tag, state) => {
    return setTagHidden(tag, state.toLowerCase() !== overall);
  });

  // Last-checked UTC timestamp
  if (snapshot?.checkedAtIso && snapshot?.checkedAtUtc) {
    out = out.replace(
      /(<time\b[^>]*\bdata-status-checked-at\b[^>]*>)([\s\S]*?)(<\/time>)/i,
      (_, open, _inner, close) => `${setAttr(open, 'datetime', snapshot.checkedAtIso)}${escapeHtml(snapshot.checkedAtUtc)}${close}`
    );
  }

  // Optional maintainer incident notice banner
  const incident = snapshot?.incident || null;
  out = out.replace(/<section\b[^>]*\bdata-status-incident\b[^>]*>/i, (tag) => {
    let next = setTagHidden(tag, !incident);
    if (incident) {
      next = setAttr(next, 'data-incident-severity', incident.severity);
    }
    return next;
  });
  if (incident) {
    out = out.replace(
      /(<h2\b[^>]*\bdata-incident-title\b[^>]*>)([\s\S]*?)(<\/h2>)/i,
      (_, open, _inner, close) => `${open}${escapeHtml(incident.title)}${close}`
    );
    out = out.replace(
      /(<p\b[^>]*\bdata-incident-message\b[^>]*>)([\s\S]*?)(<\/p>)/i,
      (_, open, _inner, close) => `${open}${escapeHtml(incident.message)}${close}`
    );
  }

  // Per-component status row state, localized badge spans, and metric text
  for (const key of ['portal', 'billing', 'landing']) {
    const comp = components[key] || { state: 'unknown', metric: 'Check unavailable' };
    const state = comp.state || 'unknown';

    out = out.replace(
      new RegExp(`<li\\b[^>]*\\bdata-status-row="${key}"[^>]*>`, 'i'),
      (tag) => setAttr(tag, 'data-status-state', state)
    );

    out = out.replace(
      new RegExp(`<span\\b[^>]*\\bdata-status-badge="${key}:(operational|degraded|outage|unknown)"[^>]*>`, 'gi'),
      (tag, labelState) => setTagHidden(tag, labelState.toLowerCase() !== state)
    );

    if (comp.metric) {
      out = out.replace(
        new RegExp(`(<span\\b[^>]*\\bdata-status-metric="${key}"[^>]*>)([\\s\\S]*?)(<\\/span>)`, 'i'),
        (_, open, _inner, close) => `${open}${escapeHtml(comp.metric)}${close}`
      );
    }
  }

  return out;
}

export async function handleStatusRequest(context, options = {}) {
  const accountBase = context.env?.STATUS_ACCOUNT_BASE_URL || context.env?.BILLING_API_BASE_URL || DEFAULT_ACCOUNT_BASE;
  const landingBase = context.env?.STATUS_LANDING_BASE_URL || DEFAULT_LANDING_BASE;
  const incident = options.incident !== undefined ? options.incident : resolveIncidentNotice(context.env);
  const waitUntil = typeof options.waitUntil === 'function'
    ? options.waitUntil
    : (typeof context.waitUntil === 'function' ? context.waitUntil.bind(context) : undefined);

  const nextPromise = context.next();
  const statusPromise = probePlatformStatus({
    accountBase,
    landingBase,
    fetchImpl: options.fetchImpl || globalThis.fetch,
    cache: options.cache || defaultCache,
    cacheTtlMs: options.cacheTtlMs ?? CACHE_TTL_MS,
    failureCooldownMs: options.failureCooldownMs ?? FAILURE_COOLDOWN_MS,
    timeoutMs: options.timeoutMs ?? FETCH_TIMEOUT_MS,
    now: options.now,
    nowFn: options.nowFn,
    waitUntil,
    incident
  });
  statusPromise.catch(() => {});

  const response = await nextPromise;
  const contentType = response.headers.get('content-type') || '';
  if (response.status !== 200 || !contentType.includes('text/html')) {
    return response;
  }

  const [html, snapshot] = await Promise.all([response.text(), statusPromise]);
  const transformed = injectStatusHtml(html, snapshot);
  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=30, s-maxage=45');
  headers.set('x-emberstage-status-source', snapshot.source);
  headers.set('x-emberstage-status-overall', snapshot.overall);

  return new Response(transformed, { status: 200, headers });
}
