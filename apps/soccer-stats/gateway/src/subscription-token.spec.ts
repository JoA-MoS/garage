import { fakeToken } from '../tests/support/fake-token';

import { newestToken } from './subscription-token';

describe('newestToken', () => {
  const older = fakeToken('user-a', 1_000);
  const newer = fakeToken('user-a', 60_000);

  it('picks the token that expires last, in either order', () => {
    expect(newestToken(older, newer)).toBe(newer);
    expect(newestToken(newer, older)).toBe(newer);
  });

  it.each(['', 'Bearer', 'Bearer not-a-token', 'Bearer a.b.c'])(
    'prefers a valid token over %p',
    (undecodable) => {
      expect(newestToken(undecodable, older)).toBe(older);
      expect(newestToken(older, undecodable)).toBe(older);
    },
  );

  it('keeps an undecodable value that is alone, for the subgraph to refuse', () => {
    expect(newestToken(undefined, 'Bearer not-a-token')).toBe(
      'Bearer not-a-token',
    );
  });

  it('returns undefined without candidates', () => {
    expect(newestToken()).toBeUndefined();
    expect(newestToken(undefined, undefined)).toBeUndefined();
  });
});
