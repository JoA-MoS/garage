import { useMutation, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { filmMessage } from './film-errors';
import { DeleteVideo, FilmPageQuery } from './film-operations';
import type { FilmVideo } from './film-operations';
import { Button, Card, Problem } from './parts';
import { staffTeams } from './staff';
import { UploadPanel } from './upload/upload-panel';

const RUN_WORDS = {
  QUEUED: 'Waiting to begin',
  RUNNING: 'Running',
  NEEDS_INPUT: 'Needs you',
  DONE: 'Done',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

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
  const { data, error, loading, refetch } = useQuery(FilmPageQuery, {
    variables: { gameId },
    notifyOnNetworkStatusChange: true,
  });
  const open = (id: string) => setAddress({ video: id }, { replace: true });

  const videos = data?.game?.videos;
  const teams = (data?.game?.teams ?? []).map(({ team }) => team);
  const mine = staffTeams(
    data?.myTeamMemberships ?? [],
    teams.map(({ id }) => id),
  );
  const selected =
    videos?.find(({ id }) => id === address.get('video')) ?? videos?.[0];

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <header>
        <Link
          to={`/games/${gameId}`}
          className="text-sm text-blue-600 hover:underline"
        >
          ← {data?.game?.name || 'Back to the game'}
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Film</h1>
      </header>

      {!videos ? (
        loading ? (
          <p className="text-gray-500">Loading the film…</p>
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
            </ul>
          )}
          {selected ? (
            <OpenVideo
              key={selected.id}
              video={selected}
              onDeleted={() => void refetch()}
            />
          ) : (
            <Card>
              <UploadPanel
                gameId={gameId}
                userId={userId}
                teams={teams.filter(({ id }) => mine.includes(id))}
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
        isOpen ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-white'
      }`}
    >
      <span className="block font-medium">Film of {date}</span>
      <span className="text-gray-600">{word}</span>
    </button>
  );
}

function OpenVideo({
  video,
  onDeleted,
}: {
  video: FilmVideo;
  onDeleted: () => void;
}) {
  return (
    <Card>
      <DeleteFilm videoId={video.id} onDeleted={onDeleted} />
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
