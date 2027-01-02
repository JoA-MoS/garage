import { CombinedGraphQLErrors } from '@apollo/client/errors';

const UNREACHABLE = "The film service can't be reached. Try again in a moment.";
const UNEXPECTED = 'Something went wrong. Try again.';

/** In plain words, what the coach can do about it. Null: as the API says it. */
const MESSAGES: Record<string, string | null> = {
  NOT_ENOUGH_SPACE: null,
  VIDEO_IN_USE: 'This film is being processed. Cancel that first.',
  RUN_IN_PROGRESS: 'This film is already being processed.',
  SETTINGS_CHANGED:
    'Something was changed meanwhile, perhaps in another window. Look again first.',
  VENUE_NAME_TAKEN: 'You already have a field with that name.',
  QUESTION_CLOSED: 'This question was already answered.',
  FORBIDDEN: "Only the team's owners, managers and coaches can see its film.",
  SERVICE_UNAVAILABLE: UNREACHABLE,
  DOWNSTREAM_SERVICE_ERROR: UNREACHABLE,
};

/** What the API calls the error, if it comes from there. */
export function codeOf(error: unknown): string | undefined {
  if (!CombinedGraphQLErrors.is(error)) return undefined;
  const codes = error.errors.map(({ extensions }) => extensions?.['code']);
  return codes.find((code): code is string => typeof code === 'string');
}

/** What to show for an error. It never shows one that was not meant for people. */
export function filmMessage(error: unknown): string {
  // As fetch fails without a connection
  if (error instanceof TypeError) return UNREACHABLE;
  const code = codeOf(error);
  if (!code || !(code in MESSAGES)) return UNEXPECTED;
  return MESSAGES[code] ?? (error as CombinedGraphQLErrors).errors[0].message;
}
