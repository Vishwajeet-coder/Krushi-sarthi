import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('GET /health returns a successful health response', async () => {
  const response = await request(app).get('/health');

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.message, 'Krushi Sarthi backend is healthy');
});

test('unknown routes are handled by centralized error middleware', async () => {
  const response = await request(app).get('/does-not-exist');

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /Route not found/);
});

test('POST /api/v1/compare is mounted and uses centralized ApiError responses', async () => {
  const response = await request(app).post('/api/v1/compare').send({
    commodity: 'Pomegranate', grade: 'A', quantity: 0, localOffer: 50,
    location: { state: 'Maharashtra', district: 'Pune' }, scope: 'ALL_INDIA',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /quantity is outside the allowed range/);
});

test('malformed JSON receives HTTP 400', async () => {
  const response = await request(app).post('/api/v1/compare').set('Content-Type', 'application/json').send('{"commodity":');
  assert.equal(response.status, 400);
  assert.equal(response.body.message, 'Malformed JSON request body');
});

test('oversized JSON receives HTTP 413', async () => {
  const response = await request(app).post('/api/v1/compare').set('Content-Type', 'application/json').send(JSON.stringify({ content: 'x'.repeat(110 * 1024) }));
  assert.equal(response.status, 413);
  assert.equal(response.body.message, 'JSON request body is too large');
});
