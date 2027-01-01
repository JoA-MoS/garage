import type { FilmRun, FilmStep } from '../film-operations';

export const RUN_WORDS: Record<FilmRun['state'], string> = {
  QUEUED: 'Waiting to begin',
  RUNNING: 'Running',
  NEEDS_INPUT: 'Needs you',
  DONE: 'Done',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

/** Told apart by a sign and a word, not by the colour alone. */
export const STEP_LOOKS: Record<
  FilmStep['state'],
  { sign: string; word: string; color: string }
> = {
  WAITING: { sign: '○', word: 'Waiting', color: 'border-gray-200 bg-gray-50' },
  READY: { sign: '◔', word: 'Ready', color: 'border-gray-300 bg-white' },
  RUNNING: { sign: '▶', word: 'Running', color: 'border-blue-400 bg-blue-50' },
  NEEDS_INPUT: {
    sign: '?',
    word: 'Needs you',
    color: 'border-amber-500 bg-amber-50',
  },
  DONE: { sign: '✓', word: 'Done', color: 'border-green-400 bg-green-50' },
  REUSED: { sign: '↻', word: 'Reused', color: 'border-green-300 bg-white' },
  FAILED: { sign: '✕', word: 'Failed', color: 'border-red-500 bg-red-50' },
  CANCELLED: {
    sign: '–',
    word: 'Cancelled',
    color: 'border-gray-300 bg-gray-100',
  },
};
