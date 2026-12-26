const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned sign-in token, as the browser sends it. A negative life has already expired. */
export function fakeToken(user: string, lifeMs = 60_000): string {
  // Whole seconds would make short lives inaccurate; JWT allows fractions.
  const exp = (Date.now() + lifeMs) / 1000;
  return `Bearer ${encode({ alg: 'none' })}.${encode({ sub: user, exp })}.`;
}

/** The token's user. Throws when the token is missing or expired. */
export function verifyFakeToken(authorization: unknown): string {
  const payload = String(authorization).split('.')[1] ?? '';
  const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (exp * 1000 <= Date.now()) throw new Error('Token expired');
  return sub;
}
