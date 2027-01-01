import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { describe, expect, it } from 'vitest';

import { codeOf, filmMessage } from './film-errors';

const refused = (code: string, message = 'From the API') =>
  new CombinedGraphQLErrors({
    data: null,
    errors: [{ message, extensions: { code } }],
  });

describe('filmMessage', () => {
  it.each([
    ['NOT_ENOUGH_SPACE', 'From the API'],
    ['VIDEO_IN_USE', 'This film is being processed. Cancel that first.'],
    ['RUN_IN_PROGRESS', 'This film is already being processed.'],
    [
      'SETTINGS_CHANGED',
      'Something was changed meanwhile, perhaps in another window. Look again first.',
    ],
    ['QUESTION_CLOSED', 'This question was already answered.'],
    [
      'FORBIDDEN',
      "Only the team's owners, managers and coaches can see its film.",
    ],
    [
      'SERVICE_UNAVAILABLE',
      "The film service can't be reached. Try again in a moment.",
    ],
    ['INTERNAL_SERVER_ERROR', 'Something went wrong. Try again.'],
  ])('says %s in plain words', (code, text) => {
    expect(filmMessage(refused(code))).toBe(text);
    expect(codeOf(refused(code))).toBe(code);
  });

  it('never shows an unexpected error itself', () => {
    expect(filmMessage(new Error('secret'))).toBe(
      'Something went wrong. Try again.',
    );
  });

  it('says that there is no connection', () => {
    expect(filmMessage(new TypeError('Failed to fetch'))).toBe(
      "The film service can't be reached. Try again in a moment.",
    );
  });
});
