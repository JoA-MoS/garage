import { createServer } from 'http';
import type { AddressInfo } from 'net';

import { Test } from '@nestjs/testing';

import { clerkProvider } from './clerk.provider';
import { ClerkService } from './clerk.service';

describe('clerkProvider', () => {
  const originalEnv = process.env;
  const compile = () =>
    Test.createTestingModule({ providers: [clerkProvider] }).compile();

  beforeEach(() => {
    process.env = { ...originalEnv, CLERK_SECRET_KEY: 'sk_test_provider' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('refuses CLERK_API_URL in production', async () => {
    process.env['NODE_ENV'] = 'production';
    process.env['CLERK_API_URL'] = 'http://127.0.0.1:1';

    await expect(compile()).rejects.toThrow('CLERK_API_URL');
  });

  it('asks the sign-in service at CLERK_API_URL for its keys', async () => {
    const requested: (string | undefined)[] = [];
    const server = createServer((request, response) => {
      requested.push(request.url);
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ keys: [] }));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    process.env['CLERK_API_URL'] = `http://127.0.0.1:${port}`;
    const clerk = (await compile()).get(ClerkService);
    // Only the header matters: no key matches it, so verification fails
    const header = { alg: 'RS256', typ: 'JWT', kid: 'unknown-key' };
    const token = [header, { sub: 'user' }, 'signature']
      .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
      .join('.');

    await expect(clerk.verifyToken(token)).rejects.toThrow();
    expect(requested).toEqual(['/v1/jwks']);

    server.close();
  });
});
