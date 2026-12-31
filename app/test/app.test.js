'use strict';
// Tests unitaires + « test de temps » (exigés par l'énoncé du sujet 2).
const { test } = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

async function withServer(cfg, fn) {
  const server = createApp(cfg).listen(0);
  await new Promise((r) => server.once('listening', r));
  try { await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}

test('/health répond ok', async () => {
  await withServer({ version: 't1' }, async (u) => assert.strictEqual((await fetch(u + '/health')).status, 200));
});

test('version saine : 200 et version exposée', async () => {
  await withServer({ version: 'v1', fault: 'none' }, async (u) => {
    assert.strictEqual((await (await fetch(u + '/')).json()).version, 'v1');
  });
});

test('fault=error : 500 sur "/" mais /health reste ok (seul le canary le détecte)', async () => {
  await withServer({ version: 'bad', fault: 'error', random: () => 0.1 }, async (u) => {
    assert.strictEqual((await fetch(u + '/')).status, 500);
    assert.strictEqual((await fetch(u + '/health')).status, 200);
  });
});

test('fault=error : 200 quand le tirage est >= 0.5', async () => {
  await withServer({ version: 'bad', fault: 'error', random: () => 0.9 }, async (u) => {
    assert.strictEqual((await fetch(u + '/')).status, 200);
  });
});

// Même démarche que le TP3 (« mesurer la latence ... moyenne, 95e et 99e percentile ») mais sur 200 requêtes locales.
test('budget de latence de la version saine : p99 < 50 ms', async () => {
  await withServer({ version: 'v1' }, async (u) => {
    const lat = [];
    for (let i = 0; i < 200; i++) {
      const t = process.hrtime.bigint();
      await fetch(u + '/');
      lat.push(Number(process.hrtime.bigint() - t) / 1e6);
    }
    lat.sort((a, b) => a - b);
    const p99 = lat[Math.floor(lat.length * 0.99)];
    assert.ok(p99 < 50, `p99=${p99.toFixed(1)} ms`);
  });
});

test('fault=slow dépasse le budget de latence', async () => {
  await withServer({ version: 'slow', fault: 'slow' }, async (u) => {
    const t = Date.now();
    await fetch(u + '/');
    assert.ok(Date.now() - t >= 400);
  });
});
