import { useMutation, useQuery } from '@apollo/client/react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { filmMessage } from './film-errors';
import { DeleteVideo, FilmPageQuery } from './film-operations';
import type { FilmVideo } from './film-operations';
import { Button, Card, Problem } from './parts';
import { RunView } from './run/run-view';
import { RUN_WORDS } from './run/states';
import { staffTeams } from './staff';
import { StartProcessing } from './upload/start-processing';
import { UploadPanel } from './upload/upload-panel';
import { UploadStatus } from './upload/upload-status';
import { uploads } from './upload/upload-store';

/** In the address, instead of the id of a video. */
const NEW = 'new';
const ARRIVING_MS = 10_000;

/**
 * The film of a game: its videos, and the one that is open. Needs an Apollo
 * client for film and a router around it, and nothing of the sign-in.
 */
export function FilmPage({
  gameId,
  userId,
}: {
  gameId: string;
  userId: string;
}) {
  const [address, setAddress] = useSearchParams();
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery(
    FilmPageQuery,
    {
      variables: { gameId },
      notifyOnNetworkStatusChange: true,
    },
  );
  const open = (id: string) => setAddress({ video: id }, { replace: true });

  const videos = data?.game?.videos;
  const teams = (data?.game?.teams ?? []).map(({ team }) => team);
  const mine = staffTeams(
    data?.myTeamMemberships ?? [],
    teams.map(({ id }) => id),
  );
  const selected =
    address.get('video') === NEW
      ? undefined
      : (videos?.find(({ id }) => id === address.get('video')) ?? videos?.[0]);

  // Another device or window may be sending it
  const isArriving = selected?.state === 'UPLOADING';
  useEffect(() => {
    if (!isArriving) return;
    startPolling(ARRIVING_MS);
    return stopPolling;
  }, [isArriving, startPolling, stopPolling]);

  return (
    <div className="mx-auto max-w-[100rem] space-y-4 p-4">
      <header>
        <Link
          to={`/games/${gameId}`}
          className="text-sm text-blue-600 hover:underline dark:text-blue-400"
        >
          ← {data?.game?.name || 'Back to the game'}
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
          Film
        </h1>
      </header>

      {!videos ? (
        loading ? (
          <p className="text-gray-500 dark:text-slate-400">Loading the film…</p>
        ) : (
          <Card>
            <div className="space-y-3">
              <Problem>{filmMessage(error)}</Problem>
              <Button onClick={() => void refetch()}>Try again</Button>
            </div>
          </Card>
        )
      ) : !mine.length ? (
        <Card>
          <Problem>
            Only the team&apos;s owners, managers and coaches can see its film.
          </Problem>
        </Card>
      ) : (
        <>
          {videos.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {videos.map((video) => (
                <li key={video.id}>
                  <VideoButton
                    video={video}
                    isOpen={video === selected}
                    onClick={() => open(video.id)}
                  />
                </li>
              ))}
              {selected && (
                <li className="self-center">
                  <Button onClick={() => open(NEW)}>Add film</Button>
                </li>
              )}
            </ul>
          )}
          {selected ? (
            <OpenVideo
              key={selected.id}
              video={selected}
              userId={userId}
              onChanged={() => void refetch()}
            />
          ) : (
            <Card>
              <UploadPanel
                gameId={gameId}
                userId={userId}
                teams={teams.filter(({ id }) => mine.includes(id))}
                onCreated={(id) => void refetch().then(() => open(id))}
              />
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function VideoButton({
  video: { createdAt, state, runs },
  isOpen,
  onClick,
}: {
  video: FilmVideo;
  isOpen: boolean;
  onClick: () => void;
}) {
  const date = new Date(createdAt).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const word =
    state === 'UPLOADING'
      ? 'Not complete'
      : runs.length
        ? RUN_WORDS[runs[0].state]
        : 'Arrived';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={isOpen}
      className={`rounded-md border px-3 py-2 text-left text-sm ${
        isOpen
          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
          : 'border-gray-300 bg-white dark:border-slate-600 dark:bg-slate-900'
      }`}
    >
      <span className="block font-medium">Film of {date}</span>
      <span className="text-gray-600 dark:text-slate-400">{word}</span>
    </button>
  );
}

function OpenVideo({
  video,
  userId,
  onChanged,
}: {
  video: FilmVideo;
  userId: string;
  /** It is gone, or has new results. */
  onChanged: () => void;
}) {
  const { id, gameId, state, runs, replay } = video;
  return (
    <Card>
      <div className="space-y-6">
        {replay && (
          <Link
            to={`/games/${gameId}/film/replay?video=${id}`}
            className="inline-flex min-h-11 items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Open Replay
          </Link>
        )}
        {state === 'UPLOADING' ? (
          <UploadStatus videoId={id} gameId={gameId} userId={userId} />
        ) : runs.length ? (
          <RunView key={runs[0].id} runId={runs[0].id} onDone={onChanged} />
        ) : (
          <div className="space-y-3">
            <p>The film has arrived.</p>
            <StartProcessing videoId={id} label="Start processing" />
          </div>
        )}
        <DeleteFilm
          videoId={id}
          onDeleted={() => {
            uploads.forget(userId, id);
            onChanged();
          }}
        />
      </div>
    </Card>
  );
}

function DeleteFilm({
  videoId,
  onDeleted,
}: {
  videoId: string;
  onDeleted: () => void;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const [remove, { loading, error }] = useMutation(DeleteVideo);

  if (!isAsking) {
    return <Button onClick={() => setIsAsking(true)}>Delete film</Button>;
  }
  return (
    <div className="space-y-3">
      <p>The film and all results go for good.</p>
      {error && <Problem>{filmMessage(error)}</Problem>}
      <div className="flex gap-2">
        <Button
          look="danger"
          disabled={loading}
          onClick={() =>
            void remove({ variables: { id: videoId } }).then(
              onDeleted,
              () => undefined, // shown above
            )
          }
        >
          Delete for good
        </Button>
        <Button onClick={() => setIsAsking(false)}>Keep it</Button>
      </div>
    </div>
  );
}
