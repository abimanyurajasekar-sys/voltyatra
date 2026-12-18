import { config } from '../server/src/config.js';
import { createDatabase } from '../server/src/db.js';
import { seedDatabase } from '../server/src/seed.js';
import { syncOpenChargeMapChargers } from '../server/src/ocm.js';

const db = createDatabase(config.dbPath);
seedDatabase(db);
const result = await syncOpenChargeMapChargers(db);
console.log(JSON.stringify(result, null, 2));
db.close();
