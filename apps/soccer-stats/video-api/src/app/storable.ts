/**
 * What Postgres can't keep. It must be refused before: the database's error
 * holds the whole text, and would go into the log.
 */

/**
 * What JSON.stringify writes for NUL and for half of a surrogate pair. Not after
 * an escaped backslash, for then it is plain text.
 */
const NOT_STORABLE = /(?<!\\)(\\\\)*\\u(0000|d[89a-f])/;

export const isStorableJson = (value: unknown): boolean =>
  !NOT_STORABLE.test(JSON.stringify(value) ?? '');

/** For a text column, which gets a replacement character for half of a pair. */
export const isStorableText = (text: string): boolean => !text.includes('\0');

export const withoutNul = (text: string): string => text.replace(/\0/g, '');
