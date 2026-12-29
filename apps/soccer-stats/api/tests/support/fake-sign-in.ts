import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';

const KEY_ID = 'test-key';

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Stands in for Clerk: signs tokens, and serves its key and any user. */
export async function startFakeSignIn() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });

  const server = createServer((request, response) => {
    const [, , resource, id] = (request.url ?? '').split('/');
    const body =
      resource === 'jwks'
        ? { keys: [{ ...jwk, kid: KEY_ID, alg: 'RS256', use: 'sig' }] }
        : {
            id,
            first_name: 'Test',
            last_name: 'User',
            email_addresses: [
              { id: `email-${id}`, email_address: `${id}@example.test` },
            ],
          };
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(body));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** With a negative number of seconds, one that has expired. */
    tokenFor: (userId: string, validSeconds = 3600): string => {
      const now = Math.floor(Date.now() / 1000);
      const header = { alg: 'RS256', typ: 'JWT', kid: KEY_ID };
      const exp = now + validSeconds;
      const claims = { sub: userId, iat: exp - 3600, nbf: exp - 3600, exp };
      const content = `${encode(header)}.${encode(claims)}`;
      const signature = sign('RSA-SHA256', Buffer.from(content), privateKey);
      return `${content}.${signature.toString('base64url')}`;
    },
    stop: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}
