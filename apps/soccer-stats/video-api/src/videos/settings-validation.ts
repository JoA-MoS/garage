import { isDeepStrictEqual } from 'node:util';

import { IntrinsicException } from '@nestjs/common';
import { Ajv2020, ErrorObject } from 'ajv/dist/2020';

import schema from '../../settings.schema.json';

export interface TeamDocument {
  display_name: string;
  numbers?: number[];
}

/** A game's settings, as settings.schema.json describes them. */
export interface GameSettingsDocument {
  schema_version?: 1;
  game_id: string;
  sources: string[];
  players_on_field?: number;
  us: TeamDocument;
  them: TeamDocument;
  /** The sections that the coach and the pipeline add. */
  [section: string]: unknown;
}

/** What says whose settings these are, and of which film. Never changes. */
const FIXED = ['game_id', 'sources'] as const;

export type FixedSettings = Pick<GameSettingsDocument, (typeof FIXED)[number]>;

/** Why settings were refused. GraphQL sends `extensions` to the caller. */
export class SettingsError extends IntrinsicException {
  readonly extensions: { code: 'BAD_USER_INPUT'; problems: string[] };

  constructor(problems: string[]) {
    super(`These settings are not valid: ${problems.join('; ')}`);
    this.extensions = { code: 'BAD_USER_INPUT', problems };
  }
}

const validate = new Ajv2020({ allErrors: true }).compile(schema);

/** Every name the schema itself gives a key. Any other was made up by someone. */
const KNOWN_KEYS = new Set<string>([
  ...[schema, ...Object.values(schema.$defs)].flatMap((model) =>
    'properties' in model ? Object.keys(model.properties) : [],
  ),
  ...schema.$defs.FieldSettings.properties.marks.propertyNames.enum,
]);

/** Sections whose keys are made up by whoever writes them. */
const MAPS = new Set(['tuning', 'marks']);

/** @throws SettingsError unless `document` is valid and keeps what `fixed` says */
export function assertValidSettings(
  document: unknown,
  fixed: FixedSettings,
): asserts document is GameSettingsDocument {
  validate(document);
  const problems = (validate.errors ?? []).filter(isTelling).map(problemOf);

  const given = document as Partial<FixedSettings> | null;
  for (const key of FIXED) {
    if (!isDeepStrictEqual(given?.[key], fixed[key])) {
      problems.push(`${key}: cannot be changed`);
    }
  }
  if (problems.length) throw new SettingsError([...new Set(problems)]);
}

/** Of a section that may be null, only what is wrong with it as a section. */
function isTelling({ keyword, params }: ErrorObject): boolean {
  return keyword !== 'anyOf' && !(keyword === 'type' && params.type === 'null');
}

/**
 * Where and why. Ajv words its messages from the schema alone, but its path can
 * hold a made-up key, which could be a person's name.
 */
function problemOf({ keyword, instancePath, message }: ErrorObject): string {
  const parts = instancePath.split('/');
  const where = parts
    .filter(
      (part, i) =>
        KNOWN_KEYS.has(part) ||
        // A place in a list. In a map, digits could be a shirt number
        (/^\d+$/.test(part) && !MAPS.has(parts[i - 1])),
    )
    .join('.');
  const why =
    keyword === 'additionalProperties'
      ? 'has a key that is not known'
      : message;
  return `${where || 'the file'}: ${why}`;
}
