/*
 * Hashes one password for several accounts (a fresh salt per account) and prints JSON
 * for server/import-credentials.js. Run on your own machine; the password is read from
 * standard input and is never printed or written to disk.
 */
import { readFileSync } from 'node:fs';
import { passwordCredential } from '../server/passwords.js';

const accounts = process.argv.slice(2);
if (!accounts.length || process.stdin.isTTY || !accounts.every((id) => /^[a-z0-9-]{1,60}$/.test(id))) {
  console.error('Usage: node scripts/hash-credentials.js <account-id> [account-id...] < file-containing-the-password');
  process.exit(2);
}
const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
const entries = [];
for (const account of accounts) entries.push({ account, ...(await passwordCredential(password)) });
process.stdout.write(JSON.stringify(entries));
