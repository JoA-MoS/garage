/**
 * The sign-in value ("Bearer ...") that expires last. This only decodes the
 * tokens to compare them: the subgraphs verify whichever one they are sent.
 */
export function newestToken(
  ...candidates: (string | undefined)[]
): string | undefined {
  return candidates
    .filter((candidate) => candidate !== undefined)
    .sort((a, b) => expiry(b) - expiry(a))[0];
}

/** Seconds since 1970, or 0 when the value holds no readable expiry. */
function expiry(authorization: string): number {
  try {
    const payload = authorization.split('.')[1];
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return Number.isFinite(exp) ? exp : 0;
  } catch {
    return 0;
  }
}
