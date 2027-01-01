import { useQuery } from '@apollo/client/react';
import { useEffect, useState } from 'react';

import { FilmRunQuery, FilmRunUpdated } from '../film-operations';
import type { FilmRun } from '../film-operations';

/** The API sends an unfinished run at least every 30 s. */
const SILENT_MS = 75_000;

const ENDED: FilmRun['state'][] = ['DONE', 'FAILED', 'CANCELLED'];
export const hasEnded = ({ state }: Pick<FilmRun, 'state'>) =>
  ENDED.includes(state);

/** A run as it is now. `isSilent`: updates that should have come did not. */
export function useRun(runId: string): {
  run: FilmRun | null;
  isSilent: boolean;
  error?: unknown;
} {
  const { data, error, refetch, subscribeToMore } = useQuery(FilmRunQuery, {
    variables: { id: runId },
  });
  const run = data?.run ?? null;
  const isFollowed = !!run && !hasEnded(run);
  const [isSilent, setIsSilent] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isFollowed) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setIsSilent(true);
        // For what it has missed. Without a connection this fails, as expected.
        void refetch().catch(() => undefined);
        // The updates may have ended without a word
        setAttempt(attempt + 1);
      }, SILENT_MS);
    };
    wait();
    const stop = subscribeToMore({
      document: FilmRunUpdated,
      variables: { id: runId },
      // Also for an update that changes nothing
      updateQuery: (_before, { subscriptionData }) => {
        setIsSilent(false);
        wait();
        return { run: subscriptionData.data.runUpdated };
      },
      onError: () => undefined, // it is silent then
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [attempt, isFollowed, refetch, runId, subscribeToMore]);

  return { run, isSilent: isSilent && isFollowed, error };
}

/**
 * The first value for a key. Each update brings new links to the same files,
 * and a picture that changes its link loads again.
 */
export function useSteady(key: string, value: string): string {
  const [kept, setKept] = useState({ key, value });
  if (kept.key === key) return kept.value;
  setKept({ key, value });
  return value;
}

/**
 * The link to a picture, which stays as long as `owner`, which made it. The
 * same file can be made anew, and a browser shows the old one for an address
 * that it has shown before. So each owner has an address of its own.
 */
export function usePictureLink(owner: string, link: string): string {
  const key = `${owner} ${link.split('?')[0]}`;
  return useSteady(key, link && `${link}&of=${encodeURIComponent(owner)}`);
}
