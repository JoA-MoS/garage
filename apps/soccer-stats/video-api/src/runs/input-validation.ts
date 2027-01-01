/**
 * GraphQL checks what has a type. These check the JSON, and what a type can't
 * say. Each throws an InputError, which quotes nothing that was sent.
 */
import { Ajv2020 } from 'ajv/dist/2020';

import { InputError } from '../app/input-error';
import { isStorableJson, isStorableText } from '../app/storable';
import type { Manifest } from '../entities';
import { OPEN_SECTIONS } from '../videos/settings-validation';

const TEXTS = { type: 'array', items: { type: 'string' } };
const isManifest = new Ajv2020({ allErrors: true }).compile<Manifest>({
  type: 'object',
  required: ['schema_version', 'steps'],
  properties: {
    schema_version: { const: 1 },
    steps: {
      type: 'array',
      // A run without steps would never end, and hold up the queue
      minItems: 1,
      items: {
        type: 'object',
        required: [
          'id',
          'label',
          'description',
          'needs',
          'outputs',
          'settings',
          'resource',
          'version',
        ],
        properties: {
          // Also the name of a folder, so the same as in the worker
          id: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' },
          label: { type: 'string' },
          description: { type: 'string' },
          needs: TEXTS,
          outputs: TEXTS,
          pictures: TEXTS,
          settings: TEXTS,
          resource: { enum: ['cpu', 'gpu'] },
          version: { type: 'integer' },
        },
      },
    },
  },
});

export function assertManifest(given: unknown): asserts given is Manifest {
  if (!isManifest(given)) {
    throw new InputError(
      (isManifest.errors ?? []).map(({ instancePath, message }) => {
        const where = instancePath.slice(1).split('/').join('.');
        return `${where || 'the manifest'}: ${message}`;
      }),
    );
  }

  const problems: string[] = [];
  const earlier = new Set<string>();
  given.steps.forEach(({ id, needs, pictures = [] }, i) => {
    if (!pictures.every(isPicture)) {
      problems.push(`steps.${i}.pictures: must be file names`);
    }
    if (earlier.has(id)) problems.push(`steps.${i}.id: is used twice`);
    // Else it could wait for ever, as in a circle
    if (!needs.every((need) => earlier.has(need))) {
      problems.push(`steps.${i}.needs: must name earlier steps only`);
    }
    earlier.add(id);
  });
  if (problems.length) throw new InputError(problems);
}

export function assertObject(
  name: string,
  given: unknown,
): asserts given is Record<string, unknown> {
  if (!isObject(given)) throw new InputError([`${name}: must be an object`]);
}

const notStorable = (name: string) =>
  `${name}: has a character that cannot be stored`;

/** By name. Text inside JSON arguments is checked by the scalar. */
export function assertTexts(texts: Record<string, string | string[]>): void {
  const problems = Object.entries(texts)
    .filter(([, given]) => ![given].flat().every(isStorableText))
    .map(([name]) => notStorable(name));
  if (problems.length) throw new InputError(problems);
}

export function assertOutputs(given: unknown): void {
  if (!isStorableJson(given)) throw new InputError([notStorable('outputs')]);
}

export function assertMeasurements(given: unknown): void {
  const isNumbers =
    isObject(given) &&
    Object.values(given).every(
      (value) => value === null || typeof value === 'number',
    );
  if (!isNumbers) {
    throw new InputError(['measurements: must be an object of numbers']);
  }
}

/** Of the pictures that were made to show a result. */
export function assertDrawn(pictures: string[]): void {
  if (!pictures.every((name) => /^pictures\/[1-9]\d*\.jpg$/.test(name))) {
    throw new InputError(['pictures: must be like "pictures/1.jpg"']);
  }
}

export function assertQuestion(question: {
  kind: string;
  message: string;
  pictures: string[];
  details: unknown;
  settingsPath: string;
}): void {
  assertTexts({ kind: question.kind, message: question.message });
  assertObject('details', question.details);
  if (!question.pictures.every(isPicture)) {
    throw new InputError(['pictures: must be file names']);
  }
  // Else no saved section would ever count as the answer
  if (!OPEN_SECTIONS.includes(question.settingsPath)) {
    throw new InputError([
      'settingsPath: must be a section of the settings that can change',
    ]);
  }
}

const isObject = (given: unknown): given is Record<string, unknown> =>
  typeof given === 'object' && given !== null && !Array.isArray(given);

/** The names the worker allows. A signed link is made for each. */
const isPicture = (name: string): boolean =>
  /^[\w-][\w.-]*$/.test(name) && name !== 'question.json';
