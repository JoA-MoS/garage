import type { FilmStep } from '../film-operations';

/** As "about 5 min left", or "usually about 5 min" while nobody knows how far it is. */
export function timeLeft({
  state,
  progress,
  expectedSeconds,
}: Pick<FilmStep, 'state' | 'progress' | 'expectedSeconds'>): string | null {
  if (state !== 'RUNNING' || typeof expectedSeconds !== 'number') return null;
  if (!progress?.total) return `usually ${roughly(expectedSeconds)}`;
  const { done, total } = progress;
  return `${roughly((expectedSeconds * (total - done)) / total)} left`;
}

const roughly = (seconds: number): string =>
  seconds < 60
    ? 'less than a minute'
    : `about ${Math.ceil(Number((seconds / 60).toFixed(6)))} min`;
