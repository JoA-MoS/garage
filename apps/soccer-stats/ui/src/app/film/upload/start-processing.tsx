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

/** For film that has arrived when nobody was there to begin. */
export function StartProcessing({ videoId }: { videoId: string }) {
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
      <p>The film has arrived.</p>
      {error !== undefined && <Problem>{filmMessage(error)}</Problem>}
      <Button look="main" disabled={isBusy} onClick={() => void start()}>
        Start processing
      </Button>
    </div>
  );
}
