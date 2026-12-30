import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAgmarknetPage, getMarketPrices } from '../src/services/market.service.js';

const env = { AGMARKNET_API_KEY: 'test-key', AGMARKNET_RESOURCE_ID: 'test-resource' };
function jsonResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

test('requests filters safely and normalizes records and prices', async () => {
  let requestedUrl;
  const result = await getMarketPrices({ commodity: 'Pomegranate & more', state: 'Maharashtra', district: 'Pune', market: 'Pune', limit: '10', offset: '20' }, {
    env,
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return jsonResponse({ total: '1', records: [{ commodity: 'Pomegranate', variety: 'Bhagwa', grade: 'FAQ', market: 'Pune', state: 'Maharashtra', district: 'Pune', arrival_date: '22/12/2026', min_price: '5000', max_price: '8000', modal_price: '6500' }] });
    },
  });
  assert.equal(requestedUrl.searchParams.get('filters[commodity]'), 'Pomegranate & more');
  assert.equal(requestedUrl.searchParams.get('filters[state]'), 'Maharashtra');
  assert.equal(requestedUrl.searchParams.get('limit'), '10');
  assert.equal(requestedUrl.searchParams.get('offset'), '20');
  assert.equal(result.records[0].sourcePricesInrPerQuintal.modal_price, 6500);
  assert.equal(result.records[0].pricesInrPerKg.modal, 65);
  assert.equal(result.records[0].reportDate, '22/12/2026');
  assert.equal(result.records[0].grade, 'FAQ');
});

test('keeps valid provider rows and reports malformed rows without losing raw page size', async () => {
  const valid = { commodity: 'Pomegranate', variety: 'Bhagwa', grade: 'FAQ', market: 'Pune', state: 'Maharashtra', district: 'Pune', arrival_date: '01/01/2026', min_price: '5000', max_price: '7000', modal_price: '6000' };
  const result = await fetchAgmarknetPage({ commodity: 'Pomegranate', limit: 2 }, {
    env: { AGMARKNET_API_KEY: 'placeholder', AGMARKNET_RESOURCE_ID: 'resource' },
    fetchImpl: async () => ({ ok: true, json: async () => ({ total: 3, records: [valid, { ...valid, modal_price: 'invalid' }] }) }),
  });
  assert.equal(result.records.length, 1);
  assert.equal(result.fetchedRecordCount, 2);
  assert.equal(result.providerInvalidRecordCount, 1);
  assert.deepEqual(result.providerInvalidReasons, { INVALID_PRICE: 1 });
});

test('rejects invalid pagination before making a request', async () => {
  await assert.rejects(getMarketPrices({ limit: '0' }, { env, fetchImpl: async () => assert.fail('fetch should not run') }), { statusCode: 400 });
});

test('returns an empty list when provider has no matching records', async () => {
  const result = await getMarketPrices({ commodity: 'Unknown crop' }, { env, fetchImpl: async () => jsonResponse({ total: 0, records: [] }) });
  assert.deepEqual(result.records, []);
  assert.equal(result.count, 0);
  assert.equal(result.datasetStatus, 'EMPTY_DATASET');
});

test('sanitizes HTTP authorization and rate-limit errors', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => jsonResponse({ error: 'denied' }, 403) }),
    (error) => error.statusCode === 502 && error.message === 'AGMARKNET rejected the configured authorization' && !error.message.includes(env.AGMARKNET_API_KEY));
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => jsonResponse({ error: 'slow down' }, 429) }),
    (error) => error.statusCode === 503 && error.message === 'AGMARKNET rate limit reached; retry later');
});

test('reports request timeouts', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); } }), { statusCode: 504 });
});

test('rejects a malformed provider payload', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => jsonResponse({ records: 'not-an-array' }) }), { statusCode: 502 });
});

test('distinguishes DNS and network connectivity failures without exposing low-level details', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => { throw Object.assign(new Error(env.AGMARKNET_API_KEY), { code: 'ENOTFOUND' }); } }),
    (error) => error.message === 'AGMARKNET DNS resolution failed' && !error.message.includes(env.AGMARKNET_API_KEY));
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => { throw Object.assign(new Error('private detail'), { cause: { code: 'ECONNREFUSED' } }); } }),
    (error) => error.message === 'AGMARKNET network connectivity failed');
});
