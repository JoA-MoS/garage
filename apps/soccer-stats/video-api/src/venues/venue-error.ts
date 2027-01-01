import { IntrinsicException } from '@nestjs/common';

/** Two fields of a team can't have one name. GraphQL sends `extensions` to the caller. */
export class VenueNameTaken extends IntrinsicException {
  readonly extensions = { code: 'VENUE_NAME_TAKEN' };

  constructor() {
    super('The team already has a field with this name');
  }
}
