import { IntrinsicException } from '@nestjs/common';

const MESSAGES = {
  LEASE_LOST: 'This step is no longer yours. Stop it and publish nothing.',
  UNKNOWN_WORKER: 'Register this worker first',
};

/** Why the queue refuses a worker. GraphQL sends `extensions` to the caller. */
export class QueueError extends IntrinsicException {
  readonly extensions: { code: keyof typeof MESSAGES };

  constructor(code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.extensions = { code };
  }
}
