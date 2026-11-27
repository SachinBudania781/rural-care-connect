import { readFileSync } from 'node:fs';
import { createStore } from './store.js';
import { normalizeAccount, setPassword } from './passwords.js';

const account = normalizeAccount(process.argv[2]);
if (!account || process.stdin.isTTY) {
  console.error('Pass an account ID and provide the new password on standard input.');
  process.exit(2);
}
const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
const store = createStore(process.env.DATABASE_PATH || './data/rural-care.sqlite', process.env.SEED_SAMPLE_DATA === 'true');
try {
  await setPassword(store, account, password);
  console.log('Password set for ' + account + '. Existing sessions were signed out.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store.db.close();
}
