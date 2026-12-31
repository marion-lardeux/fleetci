'use strict';
// Injecteur de charge du TP5 : « chaque 5 s, envoyer 1000 requêtes et produire la moyenne, le 95e et le 99e
// percentile », puis afficher un récapitulatif graphique en console. Même squelette que le TP5
// (setInterval(issueReq, 5000), http.request avec timer autour de chaque requête), avec en plus :
//   - plusieurs cibles (une par nœud Edge)
//   - un export CSV (données brutes pour les mesures du projet)

const http = require('http');
const fs = require('fs');

const TARGETS = (process.env.TARGETS || 'http://app-node-1:3000').split(',');
const COUNT = Number(process.env.COUNT || 1000);       
const PERIOD_MS = Number(process.env.PERIOD_MS || 5000);
const CONCURRENCY = Number(process.env.CONCURRENCY || 50);
const CSV = process.env.CSV;
const agent = new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY });

function oneRequest(url) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const done = (ok) => resolve({ ms: Number(process.hrtime.bigint() - start) / 1e6, ok });
    const req = http.get(url, { agent, timeout: 2000 }, (res) => {
      res.on('data', () => {});
      res.on('end', () => done(res.statusCode === 200));
    });
    req.on('timeout', () => { req.destroy(); done(false); });
    req.on('error', () => done(false));
  });
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

let running = false;
async function issueReq() {
  if (running) return;
  running = true;
  const t0 = Date.now();
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < COUNT) { const i = next++; results.push(await oneRequest(TARGETS[i % TARGETS.length])); }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const lat = results.map((r) => r.ms).sort((a, b) => a - b);
  const mean = lat.reduce((a, b) => a + b, 0) / lat.length;
  const row = { ts: (t0 / 1000).toFixed(1), n: lat.length, mean_ms: mean.toFixed(1),
    p95_ms: percentile(lat, 0.95).toFixed(1), p99_ms: percentile(lat, 0.99).toFixed(1),
    errors: results.filter((r) => !r.ok).length };
  // « Récapitulatif sous forme graphique (en console) » : 1 # = 10 ms de p99.
  const bar = '#'.repeat(Math.min(60, Math.round(Number(row.p99_ms) / 10)));
  console.log(`n=${row.n} moyenne=${row.mean_ms}ms p95=${row.p95_ms}ms p99=${row.p99_ms}ms erreurs=${row.errors} |${bar}`);
  if (CSV) {
    if (!fs.existsSync(CSV)) fs.writeFileSync(CSV, Object.keys(row).join(',') + '\n');
    fs.appendFileSync(CSV, Object.values(row).join(',') + '\n');
  }
  running = false;
}

console.log(`injecteur : ${COUNT} requêtes toutes les ${PERIOD_MS / 1000}s vers ${TARGETS.join(', ')}`);
setInterval(issueReq, PERIOD_MS);

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
