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
  WAITING: {
    sign: '○',
    word: 'Waiting',
    color: 'border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-950',
  },
  READY: {
    sign: '◔',
    word: 'Ready',
    color: 'border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900',
  },
  RUNNING: {
    sign: '▶',
    word: 'Running',
    color: 'border-blue-400 bg-blue-50 dark:bg-blue-950/40',
  },
  NEEDS_INPUT: {
    sign: '?',
    word: 'Needs you',
    color: 'border-amber-500 bg-amber-50 dark:bg-amber-950/40',
  },
  DONE: {
    sign: '✓',
    word: 'Done',
    color: 'border-green-400 bg-green-50 dark:bg-green-950/40',
  },
  REUSED: {
    sign: '↻',
    word: 'Reused',
    color: 'border-green-300 dark:border-green-700 bg-white dark:bg-slate-900',
  },
  FAILED: {
    sign: '✕',
    word: 'Failed',
    color: 'border-red-500 bg-red-50 dark:bg-red-950/40',
  },
  CANCELLED: {
    sign: '–',
    word: 'Cancelled',
    color:
      'border-gray-300 dark:border-slate-600 bg-gray-100 dark:bg-slate-800',
  },
};
