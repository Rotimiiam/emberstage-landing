import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FALLBACK_PLANS,
  fetchLivePricing,
  handlePricingRequest,
  injectLivePricingHtml,
  tierForCountry
} from '../functions/_lib/pricing.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const enPricingHtml = fs.readFileSync(path.join(root, 'public/pricing.html'), 'utf8');
const esPricingHtml = fs.readFileSync(path.join(root, 'public/es/pricing.html'), 'utf8');

const LIVE_PLANS = [
  { key: 'ngn', amount: 500000, currency: 'NGN', interval: 'monthly', label: 'Monthly' },
  { key: 'usd10', amount: 1000, currency: 'USD', interval: 'monthly', label: 'Monthly' },
  { key: 'usd11', amount: 1100, currency: 'USD', interval: 'monthly', label: 'Monthly' }
];
const livePayloadFetch = (plans) => async () => ({ ok: true, json: async () => ({ region: 'ngn', plans }) });

// 1. Country tier mapping matches PLAN_REGISTRY / region.js
assert.equal(tierForCountry('NG'), 'ngn');
assert.equal(tierForCountry('US'), 'usd10');
assert.equal(tierForCountry('CA'), 'usd10');
assert.equal(tierForCountry('BR'), 'usd10');
assert.equal(tierForCountry('DE'), 'usd11');
assert.equal(tierForCountry('GB'), 'usd11');
assert.equal(tierForCountry('FR'), 'usd11');
assert.equal(tierForCountry(null), 'ngn');

// 2. Live API fetch resolves regional price and caches at edge for TTL
{
  const cache = new Map();
  let calls = 0;
  const mockFetch = async (url) => {
    calls++;
    assert.equal(url, 'https://account.emberstage.live/api/billing/plan');
    return {
      ok: true,
      json: async () => ({ region: 'ngn', plans: LIVE_PLANS })
    };
  };

  const usPricing = await fetchLivePricing({ country: 'US', fetchImpl: mockFetch, cache, now: 1000 });
  assert.equal(usPricing.source, 'live');
  assert.equal(usPricing.region, 'usd10');
  assert.equal(usPricing.formattedAmount, '$10');
  assert.equal(usPricing.formattedRates, 'Nigeria ₦5,000 · Americas $10 · Europe $11');
  assert.equal(calls, 1);

  // Subsequent request within cache TTL hits edge cache without another upstream fetch
  const dePricing = await fetchLivePricing({ country: 'DE', fetchImpl: mockFetch, cache, now: 2000 });
  assert.equal(dePricing.source, 'live');
  assert.equal(dePricing.region, 'usd11');
  assert.equal(dePricing.formattedAmount, '$11');
  assert.equal(calls, 1);

  // After TTL expires, fetches again
  const ngPricing = await fetchLivePricing({ country: 'NG', fetchImpl: mockFetch, cache, now: 400_000 });
  assert.equal(ngPricing.region, 'ngn');
  assert.equal(ngPricing.formattedAmount, '₦5,000');
  assert.equal(calls, 2);
}

// 3. Fallback to static PLAN_REGISTRY when billing API is unreachable or invalid
{
  const cache = new Map();
  const failingFetch = async () => { throw new Error('upstream unreachable'); };
  const fallbackUs = await fetchLivePricing({ country: 'US', fetchImpl: failingFetch, cache, now: 1000 });
  assert.equal(fallbackUs.source, 'fallback');
  assert.equal(fallbackUs.region, 'usd10');
  assert.equal(fallbackUs.formattedAmount, '$10');
  assert.deepEqual(fallbackUs.plans, FALLBACK_PLANS);

  const badJsonFetch = async () => ({ ok: true, json: async () => ({ plans: [] }) });
  const fallbackDe = await fetchLivePricing({ country: 'DE', fetchImpl: badJsonFetch, cache, now: 1000 });
  assert.equal(fallbackDe.source, 'fallback');
  assert.equal(fallbackDe.region, 'usd11');
  assert.equal(fallbackDe.formattedAmount, '$11');
}

// 4. Server-side HTML injection updates price & rates without adding <script> or <form>
{
  const usPricing = await fetchLivePricing({ country: 'US', fetchImpl: async () => { throw new Error('offline'); }, cache: new Map() });
  const renderedEn = injectLivePricingHtml(enPricingHtml, usPricing);
  assert.match(renderedEn, /<span data-pricing-amount>\$10<\/span>/);
  assert.match(renderedEn, /<li>Nigeria ₦5,000<\/li><li>Americas \$10<\/li><li>Europe \$11<\/li>/);
  assert(!/<script\b|<form\b/i.test(renderedEn), 'EN pricing page must stay script/form-free');
  assert(!renderedEn.includes('₦3,000'), 'Stale ₦3,000 must not appear');

  const dePricing = await fetchLivePricing({ country: 'DE', fetchImpl: async () => { throw new Error('offline'); }, cache: new Map() });
  const renderedEs = injectLivePricingHtml(esPricingHtml, dePricing);
  assert.match(renderedEs, /<span data-pricing-amount>\$11<\/span> <span>\/ mes<\/span>/);
  assert(!/<script\b|<form\b/i.test(renderedEs), 'Localized pricing page must stay script/form-free');
}

// 5. Cloudflare Pages Function handler end-to-end
{
  const cache = new Map();
  const response = await handlePricingRequest({
    request: { cf: { country: 'US' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(enPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache,
    fetchImpl: livePayloadFetch(LIVE_PLANS)
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('vary'), 'CF-IPCountry');
  assert.equal(response.headers.get('x-emberstage-pricing-source'), 'live');
  const body = await response.text();
  assert.match(body, /<span data-pricing-amount>\$10<\/span>/);
  assert(!/<script\b|<form\b/i.test(body));
}

// 6. Partial or invalid live plans are rejected wholesale: the resolver
// falls back to the complete static registry, pricing the visitor's own
// region — never the first tier in a partial list (reviewer finding).
{
  const [ngn, usd10, usd11] = LIVE_PLANS;
  const payloadFetch = livePayloadFetch;

  // Missing the Europe tier: a DE visitor must not be shown the ₦5,000 (ngn)
  // first entry; the complete fallback prices Europe at $11.
  const missingEurope = await fetchLivePricing({ country: 'DE', fetchImpl: payloadFetch([ngn, usd10]), cache: new Map() });
  assert.equal(missingEurope.source, 'fallback');
  assert.equal(missingEurope.region, 'usd11');
  assert.equal(missingEurope.formattedAmount, '$11');
  assert.deepEqual(missingEurope.plans, FALLBACK_PLANS);

  // Missing the Americas tier: a US visitor falls back to the $10 registry plan.
  const missingAmericas = await fetchLivePricing({ country: 'US', fetchImpl: payloadFetch([ngn, usd11]), cache: new Map() });
  assert.equal(missingAmericas.source, 'fallback');
  assert.equal(missingAmericas.region, 'usd10');
  assert.equal(missingAmericas.formattedAmount, '$10');

  // Wrong currency for a region key, a duplicate key, and a non-positive
  // amount each invalidate the whole payload.
  const wrongCurrency = await fetchLivePricing({
    country: 'DE', cache: new Map(),
    fetchImpl: payloadFetch([ngn, usd10, { ...usd11, currency: 'EUR' }])
  });
  assert.equal(wrongCurrency.source, 'fallback');
  assert.equal(wrongCurrency.formattedAmount, '$11');

  const duplicate = await fetchLivePricing({
    country: 'NG', cache: new Map(),
    fetchImpl: payloadFetch([ngn, usd10, usd10])
  });
  assert.equal(duplicate.source, 'fallback');
  assert.deepEqual(duplicate.plans, FALLBACK_PLANS);

  const badAmount = await fetchLivePricing({
    country: 'US', cache: new Map(),
    fetchImpl: payloadFetch([ngn, { ...usd10, amount: -5 }, usd11])
  });
  assert.equal(badAmount.source, 'fallback');
  assert.equal(badAmount.formattedAmount, '$10');

  // A complete payload in any order is accepted and returned in registry order.
  const reordered = await fetchLivePricing({
    country: 'US', cache: new Map(),
    fetchImpl: payloadFetch([usd11, ngn, usd10])
  });
  assert.equal(reordered.source, 'live');
  assert.equal(reordered.region, 'usd10');
  assert.deepEqual(reordered.plans.map((plan) => plan.key), ['ngn', 'usd10', 'usd11']);
}

console.log('PASS: edge pricing resolver, short-TTL caching, PLAN_REGISTRY fallback, complete-plan validation, and script-free HTML injection.');
