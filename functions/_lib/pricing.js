// Edge pricing resolver & HTML transformer for Cloudflare Pages Functions.
// Fetches live regional rates from GET /api/billing/plan with short-interval
// edge caching and falls back cleanly to static PLAN_REGISTRY defaults.

export const DEFAULT_BILLING_API_BASE = 'https://account.emberstage.live';
export const CACHE_TTL_MS = 300_000;
export const FAILURE_COOLDOWN_MS = 30_000;
export const FETCH_TIMEOUT_MS = 3_000;

export const FALLBACK_PLANS = Object.freeze([
  Object.freeze({ key: 'ngn', region: 'ngn', amount: 500000, currency: 'NGN', interval: 'monthly', label: 'Monthly' }),
  Object.freeze({ key: 'usd10', region: 'usd10', amount: 1000, currency: 'USD', interval: 'monthly', label: 'Monthly' }),
  Object.freeze({ key: 'usd11', region: 'usd11', amount: 1100, currency: 'USD', interval: 'monthly', label: 'Monthly' })
]);

export const FALLBACK_ANNUAL_PLANS = Object.freeze([
  Object.freeze({ key: 'ngn_annual', region: 'ngn', amount: 5000000, currency: 'NGN', interval: 'annually', label: 'Annually' }),
  Object.freeze({ key: 'usd10_annual', region: 'usd10', amount: 10000, currency: 'USD', interval: 'annually', label: 'Annually' }),
  Object.freeze({ key: 'usd11_annual', region: 'usd11', amount: 11000, currency: 'USD', interval: 'annually', label: 'Annually' })
]);

export const EUROPE_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
  'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES',
  'SE', 'GB', 'CH', 'NO', 'IS'
]);

export const AMERICAS_COUNTRIES = new Set([
  'US', 'CA', 'MX',
  'BZ', 'CR', 'SV', 'GT', 'HN', 'NI', 'PA',
  'AG', 'BS', 'BB', 'CU', 'DM', 'DO', 'GD', 'HT', 'JM', 'KN', 'LC', 'VC', 'TT',
  'PR', 'GY', 'SR',
  'AR', 'BO', 'BR', 'CL', 'CO', 'EC', 'GF', 'PY', 'PE', 'UY', 'VE'
]);

const REGION_LABELS = Object.freeze({
  ngn: 'Nigeria',
  usd10: 'Americas',
  usd11: 'Europe'
});

// A live payload is only trusted when it carries exactly one valid monthly plan
// per registry region. EXPECTED_CURRENCY pins each region/plan to its registry
// currency (mirrors the portal PLAN_REGISTRY) so a mislabeled tier cannot
// be presented under another region's key.
const REQUIRED_PLAN_KEYS = Object.freeze(Object.keys(REGION_LABELS));
const ANNUAL_PLAN_KEYS = Object.freeze(['ngn_annual', 'usd10_annual', 'usd11_annual']);
const EXPECTED_CURRENCY = Object.freeze({
  ngn: 'NGN',
  usd10: 'USD',
  usd11: 'USD',
  ngn_annual: 'NGN',
  usd10_annual: 'USD',
  usd11_annual: 'USD'
});

const WHOLE_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});
const FRACTIONAL_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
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

function recordFailureCooldown(cache, endpoint, now, failureCooldownMs) {
  const prev = cache.get(endpoint);
  cache.set(endpoint, {
    monthlyPlans: prev?.monthlyPlans || null,
    annualPlans: prev?.annualPlans || null,
    apiRegion: prev?.apiRegion || null,
    expiresAt: prev?.expiresAt || 0,
    retryAfter: now + failureCooldownMs
  });
}

function refreshPricing({ endpoint, fetchImpl, cache, cacheTtlMs, failureCooldownMs, now }) {
  const inflight = getInflightMap(cache);
  const existing = inflight.get(endpoint);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const response = await fetchImpl(endpoint, {
        headers: { Accept: 'application/json' },
        cf: { cacheTtl: Math.floor(cacheTtlMs / 1000), cacheEverything: true },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });
      if (response.ok) {
        const payload = await response.json();
        const parsed = normalizePlans(payload?.plans);
        if (parsed) {
          const apiRegion = typeof payload.region === 'string' && REGION_LABELS[payload.region]
            ? payload.region
            : null;
          cache.set(endpoint, {
            monthlyPlans: parsed.monthly,
            annualPlans: parsed.annual,
            apiRegion,
            expiresAt: now + cacheTtlMs,
            retryAfter: 0
          });
          return { monthlyPlans: parsed.monthly, annualPlans: parsed.annual, apiRegion, source: 'live' };
        }
      }
    } catch {
      // Fall back cleanly to static PLAN_REGISTRY defaults.
    }
    recordFailureCooldown(cache, endpoint, now, failureCooldownMs);
    const prev = cache.get(endpoint);
    if (prev?.monthlyPlans) {
      return {
        monthlyPlans: prev.monthlyPlans,
        annualPlans: prev.annualPlans,
        apiRegion: prev.apiRegion,
        source: 'live'
      };
    }
    return { monthlyPlans: null, annualPlans: null, apiRegion: null, source: 'fallback' };
  })().finally(() => {
    if (inflight.get(endpoint) === promise) {
      inflight.delete(endpoint);
    }
  });

  inflight.set(endpoint, promise);
  return promise;
}

export function tierForCountry(country) {
  const code = typeof country === 'string' ? country.trim().toUpperCase() : '';
  if (!code || code === 'NG') return 'ngn';
  if (EUROPE_COUNTRIES.has(code)) return 'usd11';
  if (AMERICAS_COUNTRIES.has(code)) return 'usd10';
  return 'usd10';
}

export function normalizeRegion(value) {
  const code = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return Object.hasOwn(REGION_LABELS, code) ? code : null;
}

export function normalizeInterval(value) {
  return String(value || '').trim().toLowerCase() === 'annually' ? 'annually' : 'monthly';
}

export function formatPlanAmount(plan) {
  const currency = String(plan?.currency || 'NGN').toUpperCase();
  const minor = Number(plan?.amount);
  if (!Number.isFinite(minor) || minor <= 0) return '₦5,000';
  const major = minor / 100;
  const whole = minor % 100 === 0;
  const formatted = (whole ? WHOLE_NUMBER_FORMATTER : FRACTIONAL_NUMBER_FORMATTER).format(major);
  if (currency === 'NGN') return `₦${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  return `${currency} ${formatted}`;
}

export function formatMonthlyEquivalent(plan) {
  const currency = String(plan?.currency || 'NGN').toUpperCase();
  const minor = Number(plan?.amount);
  if (!Number.isFinite(minor) || minor <= 0) return '₦4,167';
  if (currency === 'NGN') {
    const monthlyMajor = Math.round(minor / 1200);
    return `₦${WHOLE_NUMBER_FORMATTER.format(monthlyMajor)}`;
  }
  const monthlyMinor = Math.round(minor / 12);
  return formatPlanAmount({ currency, amount: monthlyMinor });
}

export function formatRegionalRates(plans) {
  return plans
    .map((plan) => {
      const region = plan.region || plan.key.replace(/_annual$/, '');
      return `${REGION_LABELS[region] || region} ${formatPlanAmount(plan)}`;
    })
    .join(' · ');
}

function regionFromPlanKey(key) {
  if (REGION_LABELS[key]) return key;
  const base = key.replace(/_annual$/, '');
  return REGION_LABELS[base] ? base : null;
}

// Returns the plans in registry order only when the payload is complete and
// valid: exactly one monthly entry per region, optional valid annual entries,
// positive integer minor-unit amounts, each region's registry currency, and a
// billing interval. Any partial or malformed payload returns null so the caller
// falls back to the complete static FALLBACK_PLANS.
function normalizePlan(item) {
  if (!item || typeof item.key !== 'string' || !EXPECTED_CURRENCY[item.key]) return null;
  const amount = Number(item.amount);
  if (!Number.isInteger(amount) || amount <= 0) return null;
  const currency = typeof item.currency === 'string' ? item.currency.toUpperCase() : '';
  if (currency !== EXPECTED_CURRENCY[item.key]) return null;
  if (typeof item.interval !== 'string' || !item.interval) return null;
  const isAnnualKey = item.key.endsWith('_annual');
  if (isAnnualKey && item.interval !== 'annually') return null;
  if (!isAnnualKey && item.interval !== 'monthly') return null;
  const region = regionFromPlanKey(item.key);
  return {
    key: item.key,
    region,
    amount,
    currency,
    interval: item.interval,
    label: typeof item.label === 'string' && item.label ? item.label : (isAnnualKey ? 'Annually' : 'Monthly')
  };
}

function normalizePlans(rawPlans) {
  if (!Array.isArray(rawPlans)) return null;
  const byKey = new Map();
  for (const item of rawPlans) {
    const plan = normalizePlan(item);
    if (!plan || byKey.has(plan.key)) return null;
    byKey.set(plan.key, plan);
  }
  if (REQUIRED_PLAN_KEYS.some((key) => !byKey.has(key))) return null;
  const monthly = REQUIRED_PLAN_KEYS.map((key) => byKey.get(key));
  const annual = ANNUAL_PLAN_KEYS.map((key) => byKey.get(key)).filter(Boolean);
  return { monthly, annual };
}

export async function fetchLivePricing({
  billingApiBase = DEFAULT_BILLING_API_BASE,
  country = null,
  interval = 'monthly',
  region = null,
  fetchImpl = globalThis.fetch,
  now = Date.now(),
  cache = defaultCache,
  cacheTtlMs = CACHE_TTL_MS,
  failureCooldownMs = FAILURE_COOLDOWN_MS,
  waitUntil
} = {}) {
  const activeInterval = normalizeInterval(interval);
  const overrideRegion = normalizeRegion(region);
  const endpoint = `${String(billingApiBase).replace(/\/+$/, '')}/api/billing/plan`;
  const cached = cache.get(endpoint);
  let monthlyPlans = null;
  let annualPlans = null;
  let apiRegion = null;
  let source = 'fallback';

  if (cached?.monthlyPlans && cached.expiresAt > now) {
    monthlyPlans = cached.monthlyPlans;
    annualPlans = cached.annualPlans;
    apiRegion = cached.apiRegion;
    source = 'live';
  } else if (cached?.monthlyPlans && typeof waitUntil === 'function') {
    monthlyPlans = cached.monthlyPlans;
    annualPlans = cached.annualPlans;
    apiRegion = cached.apiRegion;
    source = 'live';
    if (typeof fetchImpl === 'function' && !(cached.retryAfter > now)) {
      waitUntil(refreshPricing({ endpoint, fetchImpl, cache, cacheTtlMs, failureCooldownMs, now }));
    }
  } else if (cached && cached.retryAfter > now) {
    if (cached.monthlyPlans) {
      monthlyPlans = cached.monthlyPlans;
      annualPlans = cached.annualPlans;
      apiRegion = cached.apiRegion;
      source = 'live';
    }
  } else if (typeof fetchImpl === 'function') {
    const result = await refreshPricing({ endpoint, fetchImpl, cache, cacheTtlMs, failureCooldownMs, now });
    monthlyPlans = result.monthlyPlans;
    annualPlans = result.annualPlans;
    apiRegion = result.apiRegion;
    source = result.source;
  }

  const effectiveMonthly = monthlyPlans || FALLBACK_PLANS;
  const effectiveAnnual = REQUIRED_PLAN_KEYS.map((region) => {
    const key = `${region}_annual`;
    return annualPlans?.find((item) => item.key === key)
      || FALLBACK_ANNUAL_PLANS.find((item) => item.key === key);
  });
  const effectivePlans = activeInterval === 'annually' ? effectiveAnnual : effectiveMonthly;
  const requestedRegion = overrideRegion || (country ? tierForCountry(country) : (apiRegion || 'ngn'));
  // Validated live plans always contain every region. If one somehow does
  // not, fall back to the registry plan for the requested region — never
  // substitute whichever tier happens to be first in the list.
  const activePlan = effectivePlans.find((item) => (item.region || item.key) === requestedRegion)
    || (activeInterval === 'annually' ? FALLBACK_ANNUAL_PLANS : FALLBACK_PLANS)
      .find((item) => (item.region || item.key) === requestedRegion)
    || effectivePlans[0];
  const ratesByRegion = Object.fromEntries(
    effectivePlans.map((plan) => [plan.region || regionFromPlanKey(plan.key), formatPlanAmount(plan)])
  );

  return {
    interval: activeInterval,
    plans: effectivePlans,
    monthlyPlans: effectiveMonthly,
    annualPlans: effectiveAnnual,
    region: requestedRegion,
    activePlan,
    formattedAmount: formatPlanAmount(activePlan),
    formattedMonthlyEquiv: activeInterval === 'annually' ? formatMonthlyEquivalent(activePlan) : null,
    ratesByRegion,
    formattedRates: formatRegionalRates(effectivePlans),
    source
  };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setTagHidden(tag, shouldHide) {
  const withoutHidden = tag.replace(/\s+hidden(?:="[^"]*")?/i, '');
  return shouldHide ? withoutHidden.replace(/>$/, ' hidden>') : withoutHidden;
}

function setElementActiveClass(tag, isActive) {
  if (/\bclass="[^"]*"/i.test(tag)) {
    return tag.replace(/\bclass="([^"]*)"/i, (_, cls) => {
      const parts = cls.split(/\s+/).filter((c) => c && c !== 'is-active');
      if (isActive) parts.push('is-active');
      return parts.length ? `class="${parts.join(' ')}"` : '';
    }).replace(/\s+>/g, '>');
  }
  return isActive ? tag.replace(/>$/, ' class="is-active">') : tag;
}

function setHref(tag, nextHref) {
  return tag.replace(/\bhref="([^"]*)"/i, `href="${escapeHtml(nextHref)}"`);
}

function setSwitcherState(tag, isActive) {
  let next = tag.replace(/\s+aria-current="[^"]*"/i, '');
  next = next.replace(/\bclass="([^"]*)"/i, (_, cls) => {
    const parts = cls.split(/\s+/).filter((c) => c && c !== 'is-active');
    if (isActive) parts.push('is-active');
    return `class="${parts.join(' ')}"`;
  });
  if (isActive) next = next.replace(/>$/, ' aria-current="page">');
  return next;
}

function updateProCtaHref(tag, interval, region) {
  return tag.replace(/\bhref="([^"]*)"/i, (_, rawHref) => {
    const decoded = rawHref.replace(/&amp;/g, '&');
    let nextHref;
    try {
      const url = new URL(decoded);
      url.searchParams.set('plan', 'pro');
      url.searchParams.set('interval', interval);
      url.searchParams.set('region', region);
      nextHref = url.toString();
    } catch {
      nextHref = `https://account.emberstage.live/app?plan=pro&interval=${interval}&region=${region}`;
    }
    return `href="${escapeHtml(nextHref)}"`;
  });
}

export function injectLivePricingHtml(html, pricing) {
  let out = String(html);
  const interval = normalizeInterval(pricing.interval);
  const region = normalizeRegion(pricing.region) || 'ngn';
  const isAnnual = interval === 'annually';

  out = out.replace(
    /(<span\b[^>]*\bdata-pricing-amount\b[^>]*>)([\s\S]*?)(<\/span>)/i,
    (_, open, _inner, close) => `${open}${escapeHtml(pricing.formattedAmount)}${close}`
  );

  // Patch dedicated numeric rate spans inside localized <li> elements so
  // translated region names and billing period labels remain intact.
  const ratesByRegion = pricing.ratesByRegion || Object.fromEntries(
    (pricing.plans || []).map((plan) => [plan.region || regionFromPlanKey(plan.key), formatPlanAmount(plan)])
  );
  out = out.replace(
    /(<span\b[^>]*\bdata-pricing-rate="(ngn|usd10|usd11)"[^>]*>)([\s\S]*?)(<\/span>)/gi,
    (_, open, regionKey, _inner, close) => {
      const formatted = ratesByRegion[regionKey.toLowerCase()];
      return formatted ? `${open}${escapeHtml(formatted)}${close}` : `${open}${_inner}${close}`;
    }
  );

  out = out.replace(/<span\b[^>]*\bdata-pricing-region-label="(ngn|usd10|usd11)"[^>]*>/gi, (tag, targetRegion) => {
    return setTagHidden(tag, targetRegion.toLowerCase() !== region);
  });

  out = out.replace(/<li\b[^>]*\bdata-pricing-rate-item="(ngn|usd10|usd11)"[^>]*>/gi, (tag, targetRegion) => {
    return setElementActiveClass(tag, targetRegion.toLowerCase() === region);
  });

  if (pricing.formattedMonthlyEquiv) {
    out = out.replace(
      /(<span\b[^>]*\bdata-pricing-monthly-equiv\b[^>]*>)([\s\S]*?)(<\/span>)/i,
      (_, open, _inner, close) => `${open}${escapeHtml(pricing.formattedMonthlyEquiv)}${close}`
    );
  }

  out = out.replace(/<span\b[^>]*\bdata-pricing-period="(monthly|annually)"[^>]*>/gi, (tag, period) => {
    return setTagHidden(tag, period.toLowerCase() !== interval);
  });

  out = out.replace(/<p\b[^>]*\bdata-pricing-sub-wrap\b[^>]*>/gi, (tag) => {
    return setTagHidden(tag, !isAnnual);
  });

  out = out.replace(/<a\b[^>]*\bdata-pricing-interval="(monthly|annually)"[^>]*>/gi, (tag, targetInterval) => {
    const normalizedTarget = targetInterval.toLowerCase();
    const updated = setHref(tag, `?interval=${normalizedTarget}&region=${region}`);
    return setSwitcherState(updated, normalizedTarget === interval);
  });

  out = out.replace(/<a\b[^>]*\bdata-pricing-region="(ngn|usd10|usd11)"[^>]*>/gi, (tag, targetRegion) => {
    const normalizedTarget = targetRegion.toLowerCase();
    const updated = setHref(tag, `?region=${normalizedTarget}&interval=${interval}`);
    return setSwitcherState(updated, normalizedTarget === region);
  });

  out = out.replace(/<a\b[^>]*\bdata-pricing-cta="pro"[^>]*>/gi, (tag) => {
    return updateProCtaHref(tag, interval, region);
  });

  out = out.replace(
    /(<p\b[^>]*\bdata-pricing-rates\b[^>]*>)([\s\S]*?)(<\/p>)/i,
    (_, open, _inner, close) => `${open}${escapeHtml(pricing.formattedRates)}${close}`
  );
  return out;
}

function requestInterval(request) {
  try {
    if (!request?.url) return 'monthly';
    return normalizeInterval(new URL(request.url).searchParams.get('interval'));
  } catch {
    return 'monthly';
  }
}

function requestRegion(request) {
  try {
    if (!request?.url) return null;
    return normalizeRegion(new URL(request.url).searchParams.get('region'));
  } catch {
    return null;
  }
}

export async function handlePricingRequest(context, options = {}) {
  const country = context.request?.cf?.country || null;
  const interval = requestInterval(context.request);
  const region = requestRegion(context.request);
  const billingApiBase = context.env?.BILLING_API_BASE_URL || DEFAULT_BILLING_API_BASE;
  const waitUntil = typeof options.waitUntil === 'function'
    ? options.waitUntil
    : (typeof context.waitUntil === 'function' ? context.waitUntil.bind(context) : undefined);

  const nextPromise = context.next();
  const pricingPromise = fetchLivePricing({
    billingApiBase,
    country,
    interval,
    region,
    fetchImpl: options.fetchImpl || globalThis.fetch,
    cache: options.cache || defaultCache,
    now: options.now,
    waitUntil
  });
  pricingPromise.catch(() => {});

  const response = await nextPromise;
  const contentType = response.headers.get('content-type') || '';
  if (response.status !== 200 || !contentType.includes('text/html')) {
    return response;
  }

  const [html, pricing] = await Promise.all([response.text(), pricingPromise]);
  const transformed = injectLivePricingHtml(html, pricing);
  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=60, s-maxage=300');
  headers.set('vary', 'CF-IPCountry');
  headers.set('x-emberstage-pricing-source', pricing.source);

  return new Response(transformed, { status: 200, headers });
}
