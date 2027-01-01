import { afterEach, describe, expect, it, vi } from 'vitest';

import { findPlaces } from './find-place';

const answer = (json: unknown) =>
  vi.fn(async () => ({ json: async () => json }));
const signal = new AbortController().signal;

describe('finding an address', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives the places, each address once', async () => {
    const one = { address: '1 Main St', location: { x: 65.4, y: 12.3 } };
    const two = { address: '1 Main Rd', location: { x: 66.4, y: 13.3 } };
    vi.stubGlobal('fetch', answer({ candidates: [one, one, two] }));
    expect(await findPlaces('1 Main', 'a key', signal)).toEqual([
      { address: '1 Main St', lat: 12.3, lng: 65.4 },
      { address: '1 Main Rd', lat: 13.3, lng: 66.4 },
    ]);
  });

  it('keeps the address and the key out of the link', async () => {
    const fetched = answer({ candidates: [] });
    vi.stubGlobal('fetch', fetched);
    expect(await findPlaces('1 Main St', 'a key', signal)).toEqual([]);
    const [link, request] = fetched.mock.lastCall as unknown as [
      string,
      RequestInit,
    ];
    expect(link).toMatch(/findAddressCandidates$/);
    expect(request.method).toBe('POST');
    const sent = request.body as URLSearchParams;
    expect(sent.get('singleLine')).toBe('1 Main St');
    expect(sent.get('token')).toBe('a key');
  });

  it('fails when the service refuses, which it says with a 200', async () => {
    vi.stubGlobal('fetch', answer({ error: { code: 403 } }));
    await expect(findPlaces('1 Main', 'a key', signal)).rejects.toThrow();
  });
});
