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

function normalizePlans(rawPlans) {
  if (!Array.isArray(rawPlans) || rawPlans.length === 0) return null;
  const normalized = [];
  for (const item of rawPlans) {
    if (!item || typeof item.key !== 'string' || !REGION_LABELS[item.key]) continue;
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (typeof item.currency !== 'string' || !/^[A-Z]{3}$/.test(item.currency.toUpperCase())) continue;
    normalized.push({
      key: item.key,
      amount,
      currency: item.currency.toUpperCase(),
      interval: typeof item.interval === 'string' ? item.interval : 'monthly',
      label: typeof item.label === 'string' ? item.label : 'Monthly'
    });
  }
  return normalized.length ? normalized : null;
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
  const region = country ? tierForCountry(country) : (apiRegion || 'ngn');
  const activePlan = effectivePlans.find((item) => item.key === region) || effectivePlans[0];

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
