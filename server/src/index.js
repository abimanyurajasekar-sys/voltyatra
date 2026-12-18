import { config } from './config.js';
import { createDatabase } from './db.js';
import { seedDatabase } from './seed.js';
import { createApp } from './app.js';
import { logger } from './logger.js';

const db = createDatabase(config.dbPath);
seedDatabase(db);

const app = createApp(db);

const server = app.listen(config.port, () => {
  logger.info('VoltYatra API server listening', {
    port: config.port,
    env: config.nodeEnv,
    dbPath: config.dbPath,
    ocmConfigured: Boolean(config.openChargeMapApiKey),
  });
  console.log(`\n  VoltYatra Phase-2 MVP running at http://localhost:${config.port}\n`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
