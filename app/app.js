'use strict';
// Application témoin FleetCI : même squelette que l'app.js du TP3 (Express, port 3000, GET /),
// complétée pour le projet :
//   /health  -> mesure de la réactivité de l'agent avant de basculer
//   /metrics -> compteurs au format texte Prometheus
//   FAULT    -> fabrique VOLONTAIREMENT une version défaillante (étape 2 de la démo) :
//     none  : version saine
//     error : ~50 % de réponses 500 sur "/"       -> taux d'erreur hors budget
//     slow  : +400 ms de latence sur "/"           -> p99 hors budget
//     leak  : 2 Mo retenus à chaque requête        -> mémoire hors budget
//     crash : le processus s'arrête 2 s après le démarrage -> rejeté par health
const express = require('express');

function createApp(cfg = {}) {
  const version = cfg.version || process.env.APP_VERSION || 'dev';
  const fault = cfg.fault || process.env.FAULT || 'none';
  const random = cfg.random || Math.random;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const m = { requests: 0, errors: 0 };
  const leaked = [];

  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (req, res) => res.send('ok'));

  app.get('/metrics', (req, res) => {
    res.type('text/plain').send(
      `app_info{version="${version}",fault="${fault}"} 1\n` +
      `app_requests_total ${m.requests}\napp_errors_total ${m.errors}\n` +
      `process_resident_memory_bytes ${process.memoryUsage().rss}\n`);
  });

  app.get('/', async (req, res) => {
    m.requests++;
    if (fault === 'slow') await sleep(400);
    if (fault === 'leak') leaked.push(Buffer.alloc(2 * 1024 * 1024, 1));
    if (fault === 'error' && random() < 0.5) { m.errors++; return res.status(500).send('fault injected'); }
    res.json({ version, node: process.env.NODE_ID || 'n/a' });
  });

  return app;
}

module.exports = { createApp };

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const server = createApp().listen(port, () =>
    console.log(`fleetapp ${process.env.APP_VERSION || 'dev'} listening on :${port}`));
  if ((process.env.FAULT || 'none') === 'crash') setTimeout(() => process.exit(1), 2000);
  const stop = () => {
    server.close(() => process.exit(0));
    if (server.closeIdleConnections) server.closeIdleConnections();
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
