import { generateKeyPairSync, sign } from 'crypto';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';

import { ClerkService } from './clerk.service';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(claims: object): string {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'local-key' };
  const body = `${base64url(header)}.${base64url(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(body), privateKey);
  return `${body}.${signature.toString('base64url')}`;
}

describe('ClerkService', () => {
  let server: Server;
  let apiUrl: string;

  beforeAll((done) => {
    server = createServer((request, response) => {
      if (request.url !== '/v1/jwks') {
        response.writeHead(404).end('{}');
        return;
      }
      const jwk = publicKey.export({ format: 'jwk' });
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          keys: [{ ...jwk, kid: 'local-key', alg: 'RS256', use: 'sig' }],
        }),
      );
    });
    server.listen(0, '127.0.0.1', () => {
      apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      done();
    });
  });

  afterAll((done) => {
    server.close(done);
  });

  it('verifies a token against a local key server', async () => {
    const service = new ClerkService({ secretKey: 'sk_test_local', apiUrl });
    const now = Math.floor(Date.now() / 1000);
    const token = signToken({
      sub: 'user_local',
      iat: now,
      nbf: now,
      exp: now + 60,
    });

    await expect(service.verifyToken(token)).resolves.toMatchObject({
      sub: 'user_local',
    });
  });

  it('refuses to be built without a secret key', () => {
    expect(() => new ClerkService({ secretKey: '' })).toThrow(
      'CLERK_SECRET_KEY',
    );
  });
});
