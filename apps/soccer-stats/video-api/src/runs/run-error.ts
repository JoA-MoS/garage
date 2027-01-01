import { IntrinsicException } from '@nestjs/common';

const MESSAGES = {
  VIDEO_NOT_READY: 'This film has not arrived completely yet',
  RUN_IN_PROGRESS:
    'This film is already being processed. Cancel that first, or wait for its end.',
  RUN_FINISHED: 'This run has already ended',
  QUESTION_CLOSED: 'This question no longer needs an answer',
};

/** Why a coach can't do this to a run. GraphQL sends `extensions` to the caller. */
export class RunError extends IntrinsicException {
  readonly extensions: { code: keyof typeof MESSAGES };

  constructor(code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.extensions = { code };
  }
}
