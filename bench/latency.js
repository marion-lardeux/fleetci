'use strict';
// TP3 « Évaluer la dégradation » : latence de requêtes http, moyenne + 95e + 99e percentile sur N requêtes.
// À lancer une fois contre l'app en natif, une fois contre l'app dans son conteneur, puis comparer.
// usage : node bench/latency.js <url> [N=1000] [--csv fichier]
const http = require('http');
const fs = require('fs');

const url = process.argv[2] || 'http://127.0.0.1:3000/';
const n = Number(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 1000);
const csv = process.argv.includes('--csv') ? process.argv[process.argv.indexOf('--csv') + 1] : null;
const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });   // requêtes en série : on mesure la latence, pas le débit

const one = () => new Promise((resolve, reject) => {
  const t = process.hrtime.bigint();
  http.get(url, { agent }, (res) => {
    res.resume();
    res.on('end', () => resolve(Number(process.hrtime.bigint() - t) / 1e6));
  }).on('error', reject);
});
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

(async () => {
  for (let i = 0; i < 50; i++) await one();                          // échauffement (non compté)
  const lat = [];
  for (let i = 0; i < n; i++) lat.push(await one());
  if (csv) fs.writeFileSync(csv, 'i,latency_ms\n' + lat.map((l, i) => `${i},${l.toFixed(3)}`).join('\n') + '\n');
  const s = [...lat].sort((a, b) => a - b);
  const mean = lat.reduce((a, b) => a + b, 0) / lat.length;
  console.log(`${url}  n=${n}  moyenne=${mean.toFixed(2)}ms  p95=${pct(s, .95).toFixed(2)}ms  p99=${pct(s, .99).toFixed(2)}ms  max=${s[s.length - 1].toFixed(2)}ms`);
  agent.destroy();
})().catch((e) => { console.error('échec :', e.message); process.exit(1); });
