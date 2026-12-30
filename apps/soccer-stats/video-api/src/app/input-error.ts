import { IntrinsicException } from '@nestjs/common';

/**
 * What is wrong with what someone sent. GraphQL sends `extensions` to the
 * caller. The problems say where and why, and never quote a value.
 */
export class InputError extends IntrinsicException {
  readonly extensions: { code: 'BAD_USER_INPUT'; problems: string[] };

  constructor(problems: string[], message = 'This is not valid') {
    super(`${message}: ${problems.join('; ')}`);
    this.extensions = { code: 'BAD_USER_INPUT', problems };
  }
}
