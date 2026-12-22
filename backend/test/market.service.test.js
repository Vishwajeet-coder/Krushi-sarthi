import test from 'node:test';
import assert from 'node:assert/strict';
import { getMarketPrices } from '../src/services/market.service.js';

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

test('rejects invalid pagination before making a request', async () => {
  await assert.rejects(getMarketPrices({ limit: '0' }, { env, fetchImpl: async () => assert.fail('fetch should not run') }), { statusCode: 400 });
});

test('returns an empty list when provider has no matching records', async () => {
  const result = await getMarketPrices({ commodity: 'Unknown crop' }, { env, fetchImpl: async () => jsonResponse({ total: 0, records: [] }) });
  assert.deepEqual(result.records, []);
  assert.equal(result.count, 0);
});

test('reports provider HTTP errors without exposing credentials', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => jsonResponse({ error: 'denied' }, 403) }),
    (error) => error.statusCode === 502 && !error.message.includes(env.AGMARKNET_API_KEY));
});

test('reports request timeouts', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); } }), { statusCode: 504 });
});

test('rejects a malformed provider payload', async () => {
  await assert.rejects(getMarketPrices({}, { env, fetchImpl: async () => jsonResponse({ records: 'not-an-array' }) }), { statusCode: 502 });
});
