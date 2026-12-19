import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CACHE_TTL_MS,
  FAILURE_COOLDOWN_MS,
  FALLBACK_ANNUAL_PLANS,
  FALLBACK_PLANS,
  fetchLivePricing,
  formatMonthlyEquivalent,
  formatPlanAmount,
  handlePricingRequest,
  injectLivePricingHtml,
  normalizeRegion,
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
const LIVE_PLANS_WITH_ANNUAL = [
  ...LIVE_PLANS,
  { key: 'ngn_annual', amount: 5000000, currency: 'NGN', interval: 'annually', label: 'Annually' },
  { key: 'usd10_annual', amount: 10000, currency: 'USD', interval: 'annually', label: 'Annually' },
  { key: 'usd11_annual', amount: 11000, currency: 'USD', interval: 'annually', label: 'Annually' }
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

// 4. Server-side HTML injection updates price & numeric rate spans without overwriting localized labels or adding <script>/<form>
{
  const usPricing = await fetchLivePricing({ country: 'US', fetchImpl: async () => { throw new Error('offline'); }, cache: new Map() });
  const renderedEn = injectLivePricingHtml(enPricingHtml, usPricing);
  assert.match(renderedEn, /<span data-pricing-amount>\$10<\/span>/);
  assert.match(renderedEn, /<span data-pricing-rate="ngn">₦5,000<\/span>/);
  assert.match(renderedEn, /<span data-pricing-rate="usd10">\$10<\/span>/);
  assert.match(renderedEn, /<span data-pricing-rate="usd11">\$11<\/span>/);
  assert(!/<script\b|<form\b/i.test(renderedEn), 'EN pricing page must stay script/form-free');
  assert(!renderedEn.includes('₦3,000'), 'Stale ₦3,000 must not appear');

  const dePricing = await fetchLivePricing({ country: 'DE', fetchImpl: async () => { throw new Error('offline'); }, cache: new Map() });
  const renderedEs = injectLivePricingHtml(esPricingHtml, dePricing);
  assert.match(renderedEs, /<span data-pricing-amount>\$11<\/span> <span data-pricing-period="monthly">\/ mes<\/span>/);
  assert.match(renderedEs, /<span>América y global<\/span>: <span data-pricing-rate="usd10">\$10<\/span>/);
  assert.match(renderedEs, /<span>Europa<\/span>: <span data-pricing-rate="usd11">\$11<\/span>/);
  assert(!renderedEs.includes('Americas'), 'Edge injection must never overwrite localized region labels with English');
  assert(!/<script\b|<form\b/i.test(renderedEs), 'Localized pricing page must stay script/form-free');

  // Verify all 8 non-English locales preserve translated region labels and stay script/form-free.
  const localeChecks = [
    ['es', 'América', '/ mes'],
    ['fr', 'Amériques', '/ mois'],
    ['pt', 'Américas', '/ mês'],
    ['de', 'Amerika', '/ Monat'],
    ['ar', 'الأمريكتان', '/ شهريًا'],
    ['ha', 'Amurka', '/ wata'],
    ['ig', 'Amerịka', '/ ọnwa'],
    ['yo', 'Amẹ́ríkà', '/ oṣu']
  ];
  for (const [lang, expectedRegion, expectedPeriod] of localeChecks) {
    const rawHtml = fs.readFileSync(path.join(root, `public/${lang}/pricing.html`), 'utf8');
    const rendered = injectLivePricingHtml(rawHtml, dePricing);
    assert(rendered.includes(expectedRegion), `${lang}/pricing.html must preserve localized region "${expectedRegion}"`);
    assert(rendered.includes(expectedPeriod), `${lang}/pricing.html must preserve localized period "${expectedPeriod}"`);
    assert(!rendered.includes('Americas'), `${lang}/pricing.html must not contain English "Americas"`);
    assert.match(rendered, /<span data-pricing-rate="usd11">\$11<\/span>/);
    assert(!/<script\b|<form\b/i.test(rendered), `${lang}/pricing.html must stay script/form-free`);
  }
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

// 7. Annual billing interval (?interval=annually) switches prices, period labels,
// monthly-equivalent sub-line, switcher state, and Pro CTA href (preserving lang=)
{
  const liveAnnualUs = await fetchLivePricing({
    country: 'US',
    interval: 'annually',
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(liveAnnualUs.source, 'live');
  assert.equal(liveAnnualUs.interval, 'annually');
  assert.equal(liveAnnualUs.formattedAmount, '$100');
  assert.equal(liveAnnualUs.formattedMonthlyEquiv, '$8.33');
  assert.equal(liveAnnualUs.ratesByRegion.ngn, '₦50,000');
  assert.equal(liveAnnualUs.ratesByRegion.usd10, '$100');
  assert.equal(liveAnnualUs.ratesByRegion.usd11, '$110');

  // If live API only returns monthly plans (annual env vars unconfigured), annual falls back cleanly.
  const fallbackAnnualNg = await fetchLivePricing({
    country: 'NG',
    interval: 'annually',
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS)
  });
  assert.equal(fallbackAnnualNg.interval, 'annually');
  assert.equal(fallbackAnnualNg.formattedAmount, '₦50,000');
  assert.equal(fallbackAnnualNg.formattedMonthlyEquiv, '₦4,167');
  assert.deepEqual(fallbackAnnualNg.annualPlans, FALLBACK_ANNUAL_PLANS);

  // End-to-end handlePricingRequest with ?interval=annually on /es/pricing
  const esAnnualRes = await handlePricingRequest({
    request: { url: 'https://emberstage.live/es/pricing?interval=annually', cf: { country: 'US' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(esPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(esAnnualRes.status, 200);
  const esAnnualBody = await esAnnualRes.text();
  assert.match(esAnnualBody, /<span data-pricing-amount>\$100<\/span>/);
  assert.match(esAnnualBody, /<span data-pricing-monthly-equiv>\$8\.33<\/span>/);
  assert.match(esAnnualBody, /<p class="plan-price-sub" data-pricing-sub-wrap>/);
  assert.match(esAnnualBody, /<span data-pricing-period="monthly" hidden>\/ mes<\/span><span data-pricing-period="annually">\/ año<\/span>/);
  assert.match(esAnnualBody, /<span data-pricing-rate="ngn">₦50,000<\/span>/);
  assert.match(esAnnualBody, /<span>América y global<\/span>: <span data-pricing-rate="usd10">\$100<\/span>/);
  assert.match(esAnnualBody, /class="billing-switcher-link is-active"[^>]*data-pricing-interval="annually"[^>]*aria-current="page"/);
  assert.match(esAnnualBody, /href="https:\/\/account\.emberstage\.live\/app\?plan=pro&amp;interval=annually&amp;lang=es&amp;region=usd10"/);
  assert(!/<script\b|<form\b/i.test(esAnnualBody), 'Annual ES pricing page must stay script/form-free');
}


// 8. Concurrent cache misses coalesce into a single upstream fetch per cache instance
{
  const cacheA = new Map();
  const cacheB = new Map();
  let callsA = 0;
  let callsB = 0;
  let releaseFetchA;
  const fetchA = () => {
    callsA++;
    return new Promise((resolve) => {
      releaseFetchA = () => resolve({
        ok: true,
        json: async () => ({ region: 'ngn', plans: LIVE_PLANS })
      });
    });
  };
  const fetchB = async () => {
    callsB++;
    return { ok: true, json: async () => ({ region: 'ngn', plans: LIVE_PLANS }) };
  };

  const pUs = fetchLivePricing({ country: 'US', fetchImpl: fetchA, cache: cacheA, now: 1000 });
  const pDe = fetchLivePricing({ country: 'DE', fetchImpl: fetchA, cache: cacheA, now: 1000 });
  const pNg = fetchLivePricing({ country: 'NG', fetchImpl: fetchA, cache: cacheA, now: 1000 });
  assert.equal(callsA, 1, 'Concurrent misses on the same cache must share one fetchImpl call');

  // A separate cache Map is isolated and performs its own fetch
  const isolated = await fetchLivePricing({ country: 'US', fetchImpl: fetchB, cache: cacheB, now: 1000 });
  assert.equal(isolated.source, 'live');
  assert.equal(callsB, 1);

  releaseFetchA();
  const [us, de, ng] = await Promise.all([pUs, pDe, pNg]);
  assert.equal(callsA, 1);
  assert.equal(us.source, 'live');
  assert.equal(us.formattedAmount, '$10');
  assert.equal(de.source, 'live');
  assert.equal(de.formattedAmount, '$11');
  assert.equal(ng.source, 'live');
  assert.equal(ng.formattedAmount, '₦5,000');
}

// 9. Failure cooldown collapses outage storms and recovers once cooldown expires
{
  const cache = new Map();
  let calls = 0;
  let shouldFail = true;
  const slowOutageFetch = async () => {
    calls++;
    if (shouldFail) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      throw new Error('upstream timeout');
    }
    return { ok: true, json: async () => ({ region: 'ngn', plans: LIVE_PLANS }) };
  };

  // Concurrent misses during outage share a single failed fetch
  const [r1, r2, r3] = await Promise.all([
    fetchLivePricing({ country: 'US', fetchImpl: slowOutageFetch, cache, now: 10_000 }),
    fetchLivePricing({ country: 'DE', fetchImpl: slowOutageFetch, cache, now: 10_000 }),
    fetchLivePricing({ country: 'NG', fetchImpl: slowOutageFetch, cache, now: 10_000 })
  ]);
  assert.equal(calls, 1);
  assert.equal(r1.source, 'fallback');
  assert.equal(r2.source, 'fallback');
  assert.equal(r3.source, 'fallback');

  // Repeated requests during cooldown skip upstream immediately without waiting
  const t0 = performance.now();
  const duringCooldown1 = await fetchLivePricing({
    country: 'US',
    fetchImpl: slowOutageFetch,
    cache,
    now: 10_000 + FAILURE_COOLDOWN_MS - 1
  });
  const duringCooldown2 = await fetchLivePricing({
    country: 'DE',
    fetchImpl: slowOutageFetch,
    cache,
    now: 10_000 + FAILURE_COOLDOWN_MS - 1
  });
  const cooldownElapsedMs = performance.now() - t0;
  assert.equal(calls, 1, 'Requests within cooldown must not call fetchImpl');
  assert.equal(duringCooldown1.source, 'fallback');
  assert.equal(duringCooldown1.formattedAmount, '$10');
  assert.equal(duringCooldown2.source, 'fallback');
  assert.equal(duringCooldown2.formattedAmount, '$11');
  assert(cooldownElapsedMs < 25, `Expected immediate cooldown fallback (<25ms), took ${cooldownElapsedMs.toFixed(1)}ms`);

  // After cooldown expires, upstream is retried and recovers cleanly
  shouldFail = false;
  const recovered = await fetchLivePricing({
    country: 'US',
    fetchImpl: slowOutageFetch,
    cache,
    now: 10_000 + FAILURE_COOLDOWN_MS
  });
  assert.equal(calls, 2);
  assert.equal(recovered.source, 'live');
  assert.equal(recovered.formattedAmount, '$10');

  // Non-OK status and invalid payload also trigger cooldown
  const nonOkCache = new Map();
  let nonOkCalls = 0;
  const nonOkFetch = async () => {
    nonOkCalls++;
    return { ok: false, status: 503, json: async () => ({}) };
  };
  const nonOk1 = await fetchLivePricing({ country: 'US', fetchImpl: nonOkFetch, cache: nonOkCache, now: 5000 });
  const nonOk2 = await fetchLivePricing({ country: 'DE', fetchImpl: nonOkFetch, cache: nonOkCache, now: 6000 });
  assert.equal(nonOk1.source, 'fallback');
  assert.equal(nonOk2.source, 'fallback');
  assert.equal(nonOkCalls, 1);

  const invalidCache = new Map();
  let invalidCalls = 0;
  const invalidFetch = async () => {
    invalidCalls++;
    return { ok: true, json: async () => ({ plans: [] }) };
  };
  const invalid1 = await fetchLivePricing({ country: 'US', fetchImpl: invalidFetch, cache: invalidCache, now: 5000 });
  const invalid2 = await fetchLivePricing({ country: 'DE', fetchImpl: invalidFetch, cache: invalidCache, now: 6000 });
  assert.equal(invalid1.source, 'fallback');
  assert.equal(invalid2.source, 'fallback');
  assert.equal(invalidCalls, 1);
}

// 10. Stale-while-revalidate serves stale live plans immediately and refreshes via waitUntil
{
  const cache = new Map();
  const UPDATED_PLANS = [
    { key: 'ngn', amount: 600000, currency: 'NGN', interval: 'monthly', label: 'Monthly' },
    { key: 'usd10', amount: 1200, currency: 'USD', interval: 'monthly', label: 'Monthly' },
    { key: 'usd11', amount: 1300, currency: 'USD', interval: 'monthly', label: 'Monthly' }
  ];
  let calls = 0;
  let releaseRefresh;
  const swrFetch = async () => {
    calls++;
    if (calls === 1) {
      return { ok: true, json: async () => ({ region: 'ngn', plans: LIVE_PLANS }) };
    }
    return new Promise((resolve) => {
      releaseRefresh = () => resolve({
        ok: true,
        json: async () => ({ region: 'ngn', plans: UPDATED_PLANS })
      });
    });
  };

  // Seed cache at t = 1000
  const initial = await fetchLivePricing({ country: 'US', fetchImpl: swrFetch, cache, now: 1000 });
  assert.equal(initial.source, 'live');
  assert.equal(initial.formattedAmount, '$10');
  assert.equal(calls, 1);

  // After TTL expires, handlePricingRequest uses context.waitUntil without blocking
  const backgroundTasks = [];
  const makeContext = (country) => ({
    request: { cf: { country } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    waitUntil(promise) {
      assert.equal(this.env.BILLING_API_BASE_URL, 'https://account.emberstage.live', 'waitUntil must keep context binding');
      backgroundTasks.push(promise);
    },
    next: async () => new Response(enPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  });

  const staleNow = 1000 + CACHE_TTL_MS + 1;
  const [staleResp1, staleResp2] = await Promise.all([
    handlePricingRequest(makeContext('US'), { cache, fetchImpl: swrFetch, now: staleNow }),
    handlePricingRequest(makeContext('DE'), { cache, fetchImpl: swrFetch, now: staleNow })
  ]);
  assert.equal(calls, 2, 'Concurrent stale requests must coalesce into one background refresh');
  assert(backgroundTasks.length >= 1, 'Background refresh must be registered with waitUntil');
  assert.equal(staleResp1.headers.get('vary'), 'CF-IPCountry');
  assert.equal(staleResp1.headers.get('x-emberstage-pricing-source'), 'live');
  const staleHtml1 = await staleResp1.text();
  const staleHtml2 = await staleResp2.text();
  assert.match(staleHtml1, /<span data-pricing-amount>\$10<\/span>/);
  assert.match(staleHtml2, /<span data-pricing-amount>\$11<\/span>/);
  assert(!/<script\b|<form\b/i.test(staleHtml1));

  // Complete background refresh and verify subsequent requests see updated prices
  releaseRefresh();
  await Promise.all(backgroundTasks);

  const refreshedUs = await fetchLivePricing({ country: 'US', fetchImpl: swrFetch, cache, now: staleNow + 500 });
  assert.equal(calls, 2, 'Refreshed cache entry must be served without another fetch');
  assert.equal(refreshedUs.source, 'live');
  assert.equal(refreshedUs.formattedAmount, '$12');

  // If a subsequent background refresh fails, stale cached plans are served during cooldown without retrying
  let failCalls = 0;
  const failingRefresh = async () => {
    failCalls++;
    throw new Error('upstream down');
  };
  const failTasks = [];
  const expiredAgain = staleNow + CACHE_TTL_MS + 1;
  const staleDuringFail = await fetchLivePricing({
    country: 'US',
    fetchImpl: failingRefresh,
    cache,
    now: expiredAgain,
    waitUntil: (p) => failTasks.push(p)
  });
  assert.equal(staleDuringFail.source, 'live');
  assert.equal(staleDuringFail.formattedAmount, '$12');
  await Promise.all(failTasks);
  assert.equal(failCalls, 1);

  const stillInCooldown = await fetchLivePricing({
    country: 'DE',
    fetchImpl: failingRefresh,
    cache,
    now: expiredAgain + 1000,
    waitUntil: (p) => failTasks.push(p)
  });
  assert.equal(stillInCooldown.source, 'live');
  assert.equal(stillInCooldown.formattedAmount, '$13');
  assert.equal(failCalls, 1, 'Stale entry in failure cooldown must not trigger another upstream fetch');
}

// 11. handlePricingRequest starts fetchImpl before context.next() resolves and starts response.text() before fetchImpl resolves
{
  const events = [];
  let releaseNext;
  let releaseFetch;
  let releaseText;

  const nextResponse = {
    status: 200,
    headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
    text() {
      events.push('text:start');
      return new Promise((resolve) => {
        releaseText = () => {
          events.push('text:resolve');
          resolve(enPricingHtml);
        };
      });
    }
  };

  const pending = handlePricingRequest({
    request: { url: 'https://emberstage.live/pricing', cf: { country: 'US' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: () => {
      events.push('next:start');
      return new Promise((resolve) => {
        releaseNext = () => {
          events.push('next:resolve');
          resolve(nextResponse);
        };
      });
    }
  }, {
    cache: new Map(),
    fetchImpl: () => {
      events.push('fetch:start');
      return new Promise((resolve) => {
        releaseFetch = () => {
          events.push('fetch:resolve');
          resolve({
            ok: true,
            json: async () => ({ region: 'ngn', plans: LIVE_PLANS })
          });
        };
      });
    }
  });

  // fetchImpl must have started before context.next() resolves
  assert.deepEqual(events, ['next:start', 'fetch:start']);

  // Resolving context.next() must start response.text() before fetchImpl resolves
  releaseNext();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ['next:start', 'fetch:start', 'next:resolve', 'text:start']);

  releaseFetch();
  releaseText();
  const res = await pending;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('vary'), 'CF-IPCountry');
  assert.equal(res.headers.get('x-emberstage-pricing-source'), 'live');
  const html = await res.text();
  assert.match(html, /<span data-pricing-amount>\$10<\/span>/);
}

// 12. Cold-request timing confirms next() + response.text() overlap with fetchImpl
{
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const t0 = performance.now();
  const res = await handlePricingRequest({
    request: { url: 'https://emberstage.live/pricing', cf: { country: 'US' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => {
      await delay(60);
      return {
        status: 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        async text() {
          await delay(20);
          return enPricingHtml;
        }
      };
    }
  }, {
    cache: new Map(),
    fetchImpl: async () => {
      await delay(120);
      return {
        ok: true,
        json: async () => ({ region: 'ngn', plans: LIVE_PLANS })
      };
    }
  });
  const elapsedMs = performance.now() - t0;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-emberstage-pricing-source'), 'live');
  assert.match(await res.text(), /<span data-pricing-amount>\$10<\/span>/);
  // Sequential execution would take >= 200ms (60 + 20 + 120); overlapped takes ~120ms.
  assert(elapsedMs < 180, `Expected overlapped cold request (<180ms), took ${elapsedMs.toFixed(1)}ms`);
}

// 13. Non-200 / non-HTML early returns and next() rejections return immediately without unhandled rejections
{
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  try {
    // 404 returns immediately without waiting for slow failing fetchImpl
    let releaseSlowFetch;
    const t0 = performance.now();
    const res404 = await handlePricingRequest({
      request: { url: 'https://emberstage.live/xx/pricing', cf: { country: 'US' } },
      env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
      next: async () => new Response('Not Found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      })
    }, {
      cache: new Map(),
      fetchImpl: () => new Promise((_, reject) => {
        releaseSlowFetch = () => reject(new Error('slow upstream error'));
      })
    });
    const elapsed404Ms = performance.now() - t0;
    assert.equal(res404.status, 404);
    assert.equal(await res404.text(), 'Not Found');
    assert(elapsed404Ms < 50, `Expected immediate 404 return (<50ms), took ${elapsed404Ms.toFixed(1)}ms`);
    releaseSlowFetch();

    // 404 with a rejecting fetchLivePricing (e.g. broken cache) produces no unhandled rejection
    const throwingCache = {
      get() {
        throw new Error('cache read failed');
      }
    };
    const res404BrokenCache = await handlePricingRequest({
      request: { url: 'https://emberstage.live/xx/pricing', cf: { country: 'US' } },
      env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
      next: async () => new Response('Not Found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      })
    }, {
      cache: throwingCache,
      fetchImpl: livePayloadFetch(LIVE_PLANS)
    });
    assert.equal(res404BrokenCache.status, 404);

    // Rejected context.next() with rejecting fetchLivePricing propagates next() error with no unhandled rejection
    await assert.rejects(
      handlePricingRequest({
        request: { url: 'https://emberstage.live/pricing', cf: { country: 'US' } },
        env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
        next: async () => {
          throw new Error('next failed');
        }
      }, {
        cache: throwingCache,
        fetchImpl: livePayloadFetch(LIVE_PLANS)
      }),
      /next failed/
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0, `Expected 0 unhandled rejections, got ${unhandled.length}`);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
}

// 14. Cached Intl.NumberFormat instances preserve byte-identical formatting and avoid per-call construction
{
  // Equivalence across NGN, USD, other currencies, fractional minor units, and invalid fallback amounts
  assert.equal(formatPlanAmount({ currency: 'NGN', amount: 500000 }), '₦5,000');
  assert.equal(formatPlanAmount({ currency: 'NGN', amount: 5000000 }), '₦50,000');
  assert.equal(formatPlanAmount({ currency: 'NGN', amount: 500050 }), '₦5,000.50');
  assert.equal(formatPlanAmount({ currency: 'USD', amount: 1000 }), '$10');
  assert.equal(formatPlanAmount({ currency: 'USD', amount: 1050 }), '$10.50');
  assert.equal(formatPlanAmount({ currency: 'USD', amount: 123456 }), '$1,234.56');
  assert.equal(formatPlanAmount({ currency: 'EUR', amount: 1200 }), 'EUR 12');
  assert.equal(formatPlanAmount({ currency: 'EUR', amount: 1250 }), 'EUR 12.50');
  assert.equal(formatPlanAmount({ currency: 'gbp', amount: 99999 }), 'GBP 999.99');
  assert.equal(formatPlanAmount({ currency: 'USD', amount: 0 }), '₦5,000');
  assert.equal(formatPlanAmount({ currency: 'USD', amount: -500 }), '₦5,000');
  assert.equal(formatPlanAmount({ currency: 'NGN', amount: Number.NaN }), '₦5,000');
  assert.equal(formatPlanAmount({ currency: 'NGN', amount: Number.POSITIVE_INFINITY }), '₦5,000');
  assert.equal(formatPlanAmount(null), '₦5,000');

  assert.equal(formatMonthlyEquivalent({ currency: 'NGN', amount: 5000000 }), '₦4,167');
  assert.equal(formatMonthlyEquivalent({ currency: 'NGN', amount: 12000000 }), '₦10,000');
  assert.equal(formatMonthlyEquivalent({ currency: 'USD', amount: 10000 }), '$8.33');
  assert.equal(formatMonthlyEquivalent({ currency: 'USD', amount: 12000 }), '$10');
  assert.equal(formatMonthlyEquivalent({ currency: 'EUR', amount: 10000 }), 'EUR 8.33');
  assert.equal(formatMonthlyEquivalent({ currency: 'USD', amount: 0 }), '₦4,167');
  assert.equal(formatMonthlyEquivalent({ currency: 'NGN', amount: -100 }), '₦4,167');
  assert.equal(formatMonthlyEquivalent({ currency: 'NGN', amount: Number.NaN }), '₦4,167');
  assert.equal(formatMonthlyEquivalent(undefined), '₦4,167');

  // Seed warm cache before spying on Intl.NumberFormat construction
  const warmCache = new Map();
  await fetchLivePricing({
    country: 'US',
    interval: 'annually',
    cache: warmCache,
    now: 1000,
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });

  const OriginalNumberFormat = Intl.NumberFormat;
  let constructorCalls = 0;
  function SpyNumberFormat(...args) {
    constructorCalls++;
    return new OriginalNumberFormat(...args);
  }
  SpyNumberFormat.supportedLocalesOf = OriginalNumberFormat.supportedLocalesOf;
  Intl.NumberFormat = SpyNumberFormat;

  try {
    for (let i = 0; i < 5; i++) {
      assert.equal(formatPlanAmount({ currency: 'NGN', amount: 500000 }), '₦5,000');
      assert.equal(formatPlanAmount({ currency: 'USD', amount: 1050 }), '$10.50');
      assert.equal(formatPlanAmount({ currency: 'EUR', amount: 1250 }), 'EUR 12.50');
      assert.equal(formatMonthlyEquivalent({ currency: 'NGN', amount: 5000000 }), '₦4,167');
      assert.equal(formatMonthlyEquivalent({ currency: 'USD', amount: 10000 }), '$8.33');

      const monthly = await fetchLivePricing({
        country: 'NG',
        interval: 'monthly',
        cache: warmCache,
        now: 2000,
        fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
      });
      assert.equal(monthly.source, 'live');
      assert.equal(monthly.formattedAmount, '₦5,000');

      const annual = await fetchLivePricing({
        country: 'US',
        interval: 'annually',
        cache: warmCache,
        now: 2000,
        fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
      });
      assert.equal(annual.source, 'live');
      assert.equal(annual.formattedAmount, '$100');
      assert.equal(annual.formattedMonthlyEquiv, '$8.33');
    }
    assert.equal(constructorCalls, 0, `Expected 0 Intl.NumberFormat constructions, got ${constructorCalls}`);
  } finally {
    Intl.NumberFormat = OriginalNumberFormat;
  }
}

// 15. Rest-of-World USD fallback, ?region= query override, invalid region fallback,
// and synchronized switcher/active-region/CTA links across locales
{
  // RoW countries default to usd10 instead of ngn
  for (const code of ['GH', 'IN', 'AU', 'AE', 'KE', 'ZA', 'SG', 'JP']) {
    assert.equal(tierForCountry(code), 'usd10', `RoW country ${code} must map to usd10`);
  }
  assert.equal(normalizeRegion('NGN'), 'ngn');
  assert.equal(normalizeRegion(' usd10 '), 'usd10');
  assert.equal(normalizeRegion('usd11'), 'usd11');
  assert.equal(normalizeRegion('eur'), null);
  assert.equal(normalizeRegion(''), null);
  assert.equal(normalizeRegion(null), null);

  // Request from RoW country (GH) renders usd10 ($10) by default
  const ghRes = await handlePricingRequest({
    request: { url: 'https://emberstage.live/pricing', cf: { country: 'GH' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(enPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(ghRes.status, 200);
  assert.equal(ghRes.headers.get('cache-control'), 'public, max-age=60, s-maxage=300');
  assert.equal(ghRes.headers.get('vary'), 'CF-IPCountry');
  const ghBody = await ghRes.text();
  assert.match(ghBody, /<span data-pricing-amount>\$10<\/span>/);
  assert.match(ghBody, /<span data-pricing-region-label="usd10"(?!\b[^>]*\bhidden\b)[^>]*>Showing Americas &amp; Global · USD<\/span>/);
  assert.match(ghBody, /<span data-pricing-region-label="ngn"[^>]*\bhidden>/);
  assert.match(ghBody, /<li data-pricing-rate-item="usd10" class="is-active">/);
  assert.match(ghBody, /class="billing-switcher-link is-active" href="\?region=usd10&amp;interval=monthly" data-pricing-region="usd10"[^>]*aria-current="page"/);
  assert.match(ghBody, /class="billing-switcher-link" href="\?interval=annually&amp;region=usd10" data-pricing-interval="annually"/);
  assert.match(ghBody, /href="https:\/\/account\.emberstage\.live\/app\?plan=pro&amp;interval=monthly&amp;region=usd10"/);

  // ?region=ngn&interval=annually overrides GeoIP (e.g. US) and preserves both params everywhere
  const overrideRes = await handlePricingRequest({
    request: { url: 'https://emberstage.live/pricing?region=ngn&interval=annually', cf: { country: 'US' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(enPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(overrideRes.status, 200);
  const overrideBody = await overrideRes.text();
  assert.match(overrideBody, /<span data-pricing-amount>₦50,000<\/span>/);
  assert.match(overrideBody, /<span data-pricing-monthly-equiv>₦4,167<\/span>/);
  assert.match(overrideBody, /<span data-pricing-region-label="ngn"(?!\b[^>]*\bhidden\b)[^>]*>Showing Nigeria · NGN<\/span>/);
  assert.match(overrideBody, /<li data-pricing-rate-item="ngn" class="is-active">/);
  assert.match(overrideBody, /class="billing-switcher-link is-active" href="\?interval=annually&amp;region=ngn" data-pricing-interval="annually"[^>]*aria-current="page"/);
  assert.match(overrideBody, /class="billing-switcher-link" href="\?interval=monthly&amp;region=ngn" data-pricing-interval="monthly"/);
  assert.match(overrideBody, /class="billing-switcher-link is-active" href="\?region=ngn&amp;interval=annually" data-pricing-region="ngn"[^>]*aria-current="page"/);
  assert.match(overrideBody, /class="billing-switcher-link" href="\?region=usd11&amp;interval=annually" data-pricing-region="usd11"/);
  assert.match(overrideBody, /href="https:\/\/account\.emberstage\.live\/app\?plan=pro&amp;interval=annually&amp;region=ngn"/);

  // Invalid ?region= falls back cleanly to GeoIP country resolution (AU -> usd10)
  const invalidRegionRes = await handlePricingRequest({
    request: { url: 'https://emberstage.live/pricing?region=bogus&interval=monthly', cf: { country: 'AU' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(enPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(invalidRegionRes.status, 200);
  const invalidRegionBody = await invalidRegionRes.text();
  assert.match(invalidRegionBody, /<span data-pricing-amount>\$10<\/span>/);
  assert.match(invalidRegionBody, /class="billing-switcher-link is-active" href="\?region=usd10&amp;interval=monthly" data-pricing-region="usd10"[^>]*aria-current="page"/);

  // Arabic (RTL) locale with ?region=usd11&interval=annually keeps localized labels and lang=ar
  const arPricingHtml = fs.readFileSync(path.join(root, 'public/ar/pricing.html'), 'utf8');
  const arRes = await handlePricingRequest({
    request: { url: 'https://emberstage.live/ar/pricing?region=usd11&interval=annually', cf: { country: 'NG' } },
    env: { BILLING_API_BASE_URL: 'https://account.emberstage.live' },
    next: async () => new Response(arPricingHtml, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' }
    })
  }, {
    cache: new Map(),
    fetchImpl: livePayloadFetch(LIVE_PLANS_WITH_ANNUAL)
  });
  assert.equal(arRes.status, 200);
  const arBody = await arRes.text();
  assert.match(arBody, /<html lang="ar" dir="rtl">/);
  assert.match(arBody, /<span data-pricing-amount>\$110<\/span>/);
  assert.match(arBody, /<span data-pricing-region-label="usd11">يتم عرض أوروبا · USD<\/span>/);
  assert.match(arBody, /href="https:\/\/account\.emberstage\.live\/app\?plan=pro&amp;interval=annually&amp;lang=ar&amp;region=usd11"/);
  assert(!/<script\b|<form\b/i.test(arBody), 'Arabic pricing page must stay script/form-free');
}

console.log('PASS: edge pricing resolver, short-TTL caching, coalescing, failure cooldown, SWR, PLAN_REGISTRY fallback, complete-plan validation, annual interval switching, region switching, RoW USD fallback, localized script-free HTML injection, and concurrent HTML/pricing fetches.');
