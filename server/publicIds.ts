import crypto from 'node:crypto';

// Opaque player ids for other clients (#103). Account ids (discord-<snowflake>) never leave the server
// except to their own owner. Process-wide: every router and room shares one key and one reverse map.
let key = '';
const toPublic = new Map<string, string>();
const toAccount = new Map<string, string>();

/** Call once at boot. Fills the reverse map so ids sent before a restart still resolve. */
export function initPublicIds(secret: string, accountIds: Iterable<string>): void {
  key = `public-id:${secret}`;
  toPublic.clear();
  toAccount.clear();
  for (const id of accountIds) publicId(id);
}

/** HMAC(secret, account id), 16 hex chars. Stable for the life of the secret. */
export function publicId(accountId: string): string {
  let id = toPublic.get(accountId);
  if (!id) {
    id = crypto.createHmac('sha256', key).update(accountId).digest('hex').slice(0, 16);
    toPublic.set(accountId, id);
    toAccount.set(id, accountId);
  }
  return id;
}

/** Account id for a public id (or a connection id `pid#xxxx`), if this server has issued it. */
export function accountIdFor(id: string): string | undefined {
  return toAccount.get(id.split('#')[0] ?? id);
}
