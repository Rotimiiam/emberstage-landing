// Edge pricing resolver & HTML transformer for Cloudflare Pages Functions.
// Fetches live regional rates from GET /api/billing/plan with short-interval
// edge caching and falls back cleanly to static PLAN_REGISTRY defaults.

export const DEFAULT_BILLING_API_BASE = 'https://account.emberstage.live';
export const CACHE_TTL_MS = 300_000;
export const FETCH_TIMEOUT_MS = 3_000;

export const FALLBACK_PLANS = Object.freeze([
  Object.freeze({ key: 'ngn', amount: 500000, currency: 'NGN', interval: 'monthly', label: 'Monthly' }),
  Object.freeze({ key: 'usd10', amount: 1000, currency: 'USD', interval: 'monthly', label: 'Monthly' }),
  Object.freeze({ key: 'usd11', amount: 1100, currency: 'USD', interval: 'monthly', label: 'Monthly' })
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

// A live payload is only trusted when it carries exactly one valid plan per
// registry region. EXPECTED_CURRENCY pins each region to its registry
// currency (mirrors the portal PLAN_REGISTRY) so a mislabeled tier cannot
// be presented under another region's key.
const REQUIRED_PLAN_KEYS = Object.freeze(Object.keys(REGION_LABELS));
const EXPECTED_CURRENCY = Object.freeze(
  Object.fromEntries(FALLBACK_PLANS.map((plan) => [plan.key, plan.currency]))
);

const defaultCache = new Map();

export function tierForCountry(country) {
  const code = typeof country === 'string' ? country.trim().toUpperCase() : '';
  if (!code || code === 'NG') return 'ngn';
  if (EUROPE_COUNTRIES.has(code)) return 'usd11';
  if (AMERICAS_COUNTRIES.has(code)) return 'usd10';
  return 'ngn';
}

export function formatPlanAmount(plan) {
  const currency = String(plan?.currency || 'NGN').toUpperCase();
  const minor = Number(plan?.amount);
  if (!Number.isFinite(minor) || minor <= 0) return '₦5,000';
  const major = minor / 100;
  const whole = minor % 100 === 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2
  }).format(major);
  if (currency === 'NGN') return `₦${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  return `${currency} ${formatted}`;
}

export function formatRegionalRates(plans) {
  return plans
    .map((plan) => `${REGION_LABELS[plan.key] || plan.key} ${formatPlanAmount(plan)}`)
    .join(' · ');
}

// Returns the plans in registry order only when the payload is complete and
// valid: exactly one entry per region, positive integer minor-unit amounts,
// each region's registry currency, and a billing interval. Any partial or
// malformed payload returns null so the caller falls back to the complete
// static FALLBACK_PLANS instead of presenting a subset of tiers.
function normalizePlan(item) {
  if (!item || typeof item.key !== 'string' || !REGION_LABELS[item.key]) return null;
  const amount = Number(item.amount);
  if (!Number.isInteger(amount) || amount <= 0) return null;
  const currency = typeof item.currency === 'string' ? item.currency.toUpperCase() : '';
  if (currency !== EXPECTED_CURRENCY[item.key]) return null;
  if (typeof item.interval !== 'string' || !item.interval) return null;
  return {
    key: item.key,
    amount,
    currency,
    interval: item.interval,
    label: typeof item.label === 'string' && item.label ? item.label : 'Monthly'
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
  return REQUIRED_PLAN_KEYS.map((key) => byKey.get(key));
}

export async function fetchLivePricing({
  billingApiBase = DEFAULT_BILLING_API_BASE,
  country = null,
  fetchImpl = globalThis.fetch,
  now = Date.now(),
  cache = defaultCache,
  cacheTtlMs = CACHE_TTL_MS
} = {}) {
  const endpoint = `${String(billingApiBase).replace(/\/+$/, '')}/api/billing/plan`;
  const cached = cache.get(endpoint);
  let plans = null;
  let apiRegion = null;
  let source = 'fallback';

  if (cached && cached.expiresAt > now) {
    plans = cached.plans;
    apiRegion = cached.apiRegion;
    source = 'live';
  } else if (typeof fetchImpl === 'function') {
    try {
      const response = await fetchImpl(endpoint, {
        headers: { Accept: 'application/json' },
        cf: { cacheTtl: Math.floor(cacheTtlMs / 1000), cacheEverything: true },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });
      if (response.ok) {
        const payload = await response.json();
        const parsedPlans = normalizePlans(payload?.plans);
        if (parsedPlans) {
          plans = parsedPlans;
          apiRegion = typeof payload.region === 'string' && REGION_LABELS[payload.region] ? payload.region : null;
          source = 'live';
          cache.set(endpoint, { plans, apiRegion, expiresAt: now + cacheTtlMs });
        }
      }
    } catch {
      // Fall back cleanly to static PLAN_REGISTRY defaults.
    }
  }

  const effectivePlans = plans || FALLBACK_PLANS;
  const requestedRegion = country ? tierForCountry(country) : (apiRegion || 'ngn');
  // Validated live plans always contain every region. If one somehow does
  // not, fall back to the registry plan for the requested region — never
  // substitute whichever tier happens to be first in the list.
  const activePlan = effectivePlans.find((item) => item.key === requestedRegion)
    || FALLBACK_PLANS.find((item) => item.key === requestedRegion);

  return {
    plans: effectivePlans,
    region: activePlan.key,
    activePlan,
    formattedAmount: formatPlanAmount(activePlan),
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

export function injectLivePricingHtml(html, pricing) {
  let out = String(html);
  out = out.replace(
    /(<span\b[^>]*\bdata-pricing-amount\b[^>]*>)([\s\S]*?)(<\/span>)/i,
    (_, open, _inner, close) => `${open}${escapeHtml(pricing.formattedAmount)}${close}`
  );
  // The pricing template lists regional rates as <li> items; rebuild them
  // from the validated plans so localized static markup and live edge
  // pricing stay in sync. A <p data-pricing-rates> summary is also honored.
  const ratesItems = pricing.plans
    .map((plan) => `<li>${escapeHtml(`${REGION_LABELS[plan.key] || plan.key} ${formatPlanAmount(plan)}`)}</li>`)
    .join('');
  out = out.replace(
    /(<ul\b[^>]*\bdata-pricing-rates\b[^>]*>)([\s\S]*?)(<\/ul>)/i,
    (_, open, _inner, close) => `${open}${ratesItems}${close}`
  );
  out = out.replace(
    /(<p\b[^>]*\bdata-pricing-rates\b[^>]*>)([\s\S]*?)(<\/p>)/i,
    (_, open, _inner, close) => `${open}${escapeHtml(pricing.formattedRates)}${close}`
  );
  return out;
}

export async function handlePricingRequest(context, options = {}) {
  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';
  if (response.status !== 200 || !contentType.includes('text/html')) {
    return response;
  }

  const country = context.request?.cf?.country || null;
  const billingApiBase = context.env?.BILLING_API_BASE_URL || DEFAULT_BILLING_API_BASE;
  const pricing = await fetchLivePricing({
    billingApiBase,
    country,
    fetchImpl: options.fetchImpl || globalThis.fetch,
    cache: options.cache || defaultCache,
    now: options.now
  });

  const html = await response.text();
  const transformed = injectLivePricingHtml(html, pricing);
  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=60, s-maxage=300');
  headers.set('vary', 'CF-IPCountry');
  headers.set('x-emberstage-pricing-source', pricing.source);

  return new Response(transformed, { status: 200, headers });
}
