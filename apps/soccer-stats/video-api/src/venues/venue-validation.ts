import { Ajv2020 } from 'ajv/dist/2020';

import schema from '../../settings.schema.json';
import { InputError } from '../app/input-error';
import { isStorableText } from '../app/storable';
import type { BoxSizes, Venue } from '../entities';

import type { VenueInput } from './venue.types';

const MAX_NAME = 80;

const { BoxSizes: boxes, FieldSettings: field } = schema.$defs;
/** The sizes must fit a game's settings later. */
const hasFittingSizes = new Ajv2020({ allErrors: true }).compile({
  type: 'object',
  properties: {
    lengthM: field.properties.length_m,
    widthM: field.properties.width_m,
    boxes: { ...boxes, required: Object.keys(boxes.properties) },
    snapLines: { ...field.properties.snap_lines, uniqueItems: true },
  },
});

/** @throws InputError, which quotes nothing that was given */
export function readVenue({
  boxes: given,
  ...venue
}: VenueInput): Pick<
  Venue,
  'name' | 'lengthM' | 'widthM' | 'boxes' | 'snapLines'
> {
  const name = venue.name.trim().replace(/\s+/g, ' ');
  const problems: string[] = [];
  if (!name || [...name].length > MAX_NAME) {
    problems.push(`name: must have 1 to ${MAX_NAME} characters`);
  }
  if (!isStorableText(name)) {
    problems.push('name: has a character that cannot be stored');
  }
  if (!hasFittingSizes({ ...venue, ...(given != null && { boxes: given }) })) {
    for (const { instancePath, message } of hasFittingSizes.errors ?? []) {
      problems.push(
        `${instancePath.slice(1).split('/').join('.')}: ${message}`,
      );
    }
  }
  if (venue.lengthM <= venue.widthM) {
    problems.push('lengthM: must be more than widthM');
  }
  if (problems.length) throw new InputError(problems);

  return { ...venue, name, boxes: (given ?? null) as BoxSizes | null };
}
