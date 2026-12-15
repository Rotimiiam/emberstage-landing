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
      json: async () => ({
        region: 'ngn',
        plans: [
          { key: 'ngn', amount: 500000, currency: 'NGN', interval: 'monthly', label: 'Monthly' },
          { key: 'usd10', amount: 1000, currency: 'USD', interval: 'monthly', label: 'Monthly' },
          { key: 'usd11', amount: 1100, currency: 'USD', interval: 'monthly', label: 'Monthly' }
        ]
      })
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
  assert.match(renderedEn, /Nigeria ₦5,000 · Americas \$10 · Europe \$11/);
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
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        region: 'ngn',
        plans: [
          { key: 'ngn', amount: 500000, currency: 'NGN', interval: 'monthly', label: 'Monthly' },
          { key: 'usd10', amount: 1000, currency: 'USD', interval: 'monthly', label: 'Monthly' },
          { key: 'usd11', amount: 1100, currency: 'USD', interval: 'monthly', label: 'Monthly' }
        ]
      })
    })
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('vary'), 'CF-IPCountry');
  assert.equal(response.headers.get('x-emberstage-pricing-source'), 'live');
  const body = await response.text();
  assert.match(body, /<span data-pricing-amount>\$10<\/span>/);
  assert(!/<script\b|<form\b/i.test(body));
}

console.log('PASS: edge pricing resolver, short-TTL caching, PLAN_REGISTRY fallback, and script-free HTML injection.');
