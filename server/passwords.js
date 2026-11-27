import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummySalt = Buffer.alloc(24);
const dummyHash = Buffer.alloc(64);

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 12 && password.length <= 128;
}

export function normalizeAccount(value) {
  return typeof value === 'string' ? value.trim().slice(0, 80).toLowerCase() : '';
}

export async function checkPassword(password, credential) {
  if (typeof password !== 'string' || !password || password.length > 128) return false;
  const salt = credential ? Buffer.from(credential.salt, 'hex') : dummySalt;
  const expected = credential ? Buffer.from(credential.hash, 'hex') : dummyHash;
  const actual = await derive(password, salt, expected.length, options);
  return timingSafeEqual(actual, expected) && Boolean(credential);
}

export async function passwordCredential(password) {
  if (!validPassword(password)) throw new Error('Use a password that is 12 to 128 characters long.');
  const salt = randomBytes(24);
  const hash = await derive(password, salt, 64, options);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

export async function setPassword(store, accountId, password) {
  const { salt, hash } = await passwordCredential(password);
  store.transaction(() => {
    if (!store.get('SELECT id FROM account WHERE id = ?', accountId)) throw new Error('Account does not exist.');
    store.run(`INSERT INTO credential (account_id, salt, hash) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET salt = excluded.salt, hash = excluded.hash`,
    accountId, salt, hash);
    store.run('DELETE FROM session WHERE account_id = ?', accountId);
  });
}
