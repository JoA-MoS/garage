import { useApolloClient } from '@apollo/client/react';
import { useCallback, useState } from 'react';

import { codeOf, filmMessage } from '../film-errors';
import { StartRun } from '../film-operations';
import { Button, Problem } from '../parts';

/** Begins a run, unless one has begun, and shows it. */
export function useStartProcessing() {
  const client = useApolloClient();
  return useCallback(
    async (videoId: string): Promise<void> => {
      try {
        await client.mutate({ mutation: StartRun, variables: { videoId } });
      } catch (error) {
        if (codeOf(error) !== 'RUN_IN_PROGRESS') throw error;
      } finally {
        // Also if the page was left meanwhile: then there is nothing to refresh
        await client.refetchQueries({ include: 'active' });
      }
    },
    [client],
  );
}

/** For film that arrived when nobody was there to begin, or was cancelled. */
export function StartProcessing({
  videoId,
  label,
}: {
  videoId: string;
  label: string;
}) {
  const startProcessing = useStartProcessing();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const start = async () => {
    setIsBusy(true);
    setError(undefined);
    await startProcessing(videoId).catch(setError);
    setIsBusy(false);
  };
  return (
    <div className="space-y-3">
      {error !== undefined && <Problem>{filmMessage(error)}</Problem>}
      <Button look="main" disabled={isBusy} onClick={() => void start()}>
        {label}
      </Button>
    </div>
  );
}
