import { IntrinsicException } from '@nestjs/common';

/** Why a video can't be made, changed or deleted. GraphQL sends `extensions` to the caller. */
export class VideoError extends IntrinsicException {
  readonly extensions: { code: string };

  constructor(
    code:
      | 'BAD_USER_INPUT'
      | 'NOT_ENOUGH_SPACE'
      | 'SETTINGS_CHANGED'
      | 'VIDEO_IN_USE',
    message: string,
  ) {
    super(message);
    this.extensions = { code };
  }
}
