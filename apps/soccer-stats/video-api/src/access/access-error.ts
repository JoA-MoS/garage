import { IntrinsicException } from '@nestjs/common';

const MESSAGES = {
  UNAUTHENTICATED: 'Sign in again',
  FORBIDDEN: "Only the team's staff can see its film",
  SERVICE_UNAVAILABLE: 'Could not check your access. Please try again.',
};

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
