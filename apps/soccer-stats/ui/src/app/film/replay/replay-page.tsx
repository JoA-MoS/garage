import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { filmMessage } from '../film-errors';
import { ReplayPageQuery } from '../film-operations';
import { Button, Card, Problem } from '../parts';
import { staffTeams } from '../staff';

import { ReplayScreen } from './replay-screen';
import type { TrackingLinks } from './tracking';

/** A film with its links, as they were when all of them were there. */
interface Ready {
  id: string;
  film: string;
  links: TrackingLinks;
}

/** Replay of a game: of the film that the address names, or the latest. */
export function ReplayPage({ gameId }: { gameId: string }) {
  const [address] = useSearchParams();
  const { data, error, loading, refetch } = useQuery(ReplayPageQuery, {
    variables: { gameId },
  });
  const named = address.get('video');
  const videos = data?.game?.videos;
  const video = named
    ? videos?.find(({ id }) => id === named)
    : videos?.find(({ film, replay }) => film && replay);

  // While the worker replaces the files there are none. The coach's place in
  // the film would be lost if the screen went away for that.
  const [ready, setReady] = useState<Ready | null>(null);
  if (video?.film && video.replay && !isSame(ready, video.replay.info)) {
    const { info, windows } = video.replay;
    setReady({ id: video.id, film: video.film, links: { info, windows } });
  }
  const shown = ready && (!named || ready.id === named) ? ready : null;

  const mine = staffTeams(
    data?.myTeamMemberships ?? [],
    (data?.game?.teams ?? []).map(({ team }) => team.id),
  );
  const content = (): ReactNode => {
    if (shown) {
      return (
        <ReplayScreen
          key={shown.id}
          film={shown.film}
          links={shown.links}
          onStale={() => void refetch().catch(() => undefined)}
        />
      );
    }
    if (!videos) {
      if (loading)
        return (
          <p className="text-gray-500 dark:text-slate-400">Loading the film…</p>
        );
      return (
        <Card>
          <div className="space-y-3">
            <Problem>{filmMessage(error)}</Problem>
            <Button onClick={() => void refetch()}>Try again</Button>
          </div>
        </Card>
      );
    }
    if (!mine.length) {
      return (
        <Card>
          <Problem>
            Only the team&apos;s owners, managers and coaches can see its film.
          </Problem>
        </Card>
      );
    }
    return (
      <Card>
        <p>This film isn’t ready for Replay yet.</p>
        <Link
          to={`/games/${gameId}/film${named ? `?video=${named}` : ''}`}
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          Go to the film
        </Link>
      </Card>
    );
  };

  return (
    <div className="mx-auto max-w-[110rem] space-y-4 p-4">
      <header>
        <Link
          to={`/games/${gameId}/film${shown ? `?video=${shown.id}` : ''}`}
          className="text-sm text-blue-600 hover:underline dark:text-blue-400"
        >
          ← Film
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
          Replay{data?.game?.name ? ` · ${data.game.name}` : ''}
        </h1>
      </header>
      {content()}
    </div>
  );
}

const isSame = (ready: Ready | null, info: string) =>
  ready?.links.info === info;
