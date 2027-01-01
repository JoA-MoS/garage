import { IntrinsicException } from '@nestjs/common';

const MESSAGES = {
  UNAUTHENTICATED: 'Sign in again',
  FORBIDDEN: "Only the team's staff can see its film",
  // From the sign-in service or the stats API, whatever it was asked for
  SERVICE_UNAVAILABLE: 'Another service gave no answer. Please try again.',
};

/**
 * What went wrong, without the error's message: that can quote a token, or
 * what another service answered.
 */
export function failureOf(error: unknown): string {
  const { name, cause } = error as Error & { cause?: { code?: string } };
  return cause?.code ?? name;
}

/**
 * Why someone gets no answer. GraphQL sends `extensions` to the caller.
 * Intrinsic, so that Nest does not log each one as a fault of its own.
 */
export class AccessError extends IntrinsicException {
  readonly extensions: { code: keyof typeof MESSAGES };

  constructor(code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.extensions = { code };
  }
}
