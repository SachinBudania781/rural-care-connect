/*
 * Rebuilds the fictional clinical records relative to today, so the demo queue, results and
 * home visits look current on any day. Accounts, passwords and facilities are kept.
 * Signed-in sessions stay valid. Run: npm run demo:reset
 */
import { clinicalTables, createStore } from './store.js';
import { seedClinical } from './seed.js';

const store = createStore(process.env.DATABASE_PATH || './data/rural-care.sqlite', true);
try {
  store.transaction(() => {
    for (const table of clinicalTables) store.run(`DELETE FROM ${table}`);
    seedClinical(store);
  });
  store.db.exec('VACUUM');
  console.log('Demo records rebuilt for today.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store.db.close();
}
