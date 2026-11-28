/*
 * Imports pre-computed password hashes so a plaintext password never reaches the server.
 * Input on standard input: [{"account": "id", "salt": "<48 hex>", "hash": "<128 hex>"}, ...]
 * Create the input with: node scripts/hash-credentials.js <account> [account...] < password-file
 */
import { readFileSync } from 'node:fs';
import { createStore } from './store.js';

if (process.stdin.isTTY) {
  console.error('Provide the credential JSON on standard input.');
  process.exit(2);
}
let entries;
try {
  entries = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  console.error('The input is not valid JSON.');
  process.exit(2);
}
const valid = Array.isArray(entries) && entries.length > 0 && entries.length <= 100 && entries.every((entry) =>
  typeof entry?.account === 'string' && /^[a-z0-9-]{1,60}$/.test(entry.account)
  && /^[0-9a-f]{48}$/.test(entry.salt) && /^[0-9a-f]{128}$/.test(entry.hash));
if (!valid) {
  console.error('Each entry needs an account ID, a 24-byte hex salt and a 64-byte hex hash.');
  process.exit(2);
}
const store = createStore(process.env.DATABASE_PATH || './data/rural-care.sqlite', process.env.SEED_SAMPLE_DATA === 'true');
try {
  store.transaction(() => {
    for (const { account, salt, hash } of entries) {
      if (!store.get('SELECT id FROM account WHERE id = ?', account)) throw new Error(`Account ${account} does not exist.`);
      store.run(`INSERT INTO credential (account_id, salt, hash) VALUES (?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET salt = excluded.salt, hash = excluded.hash`, account, salt, hash);
      store.run('DELETE FROM session WHERE account_id = ?', account);
    }
  });
  console.log(`Imported ${entries.length} credentials. Existing sessions for those accounts were signed out.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store.db.close();
}
