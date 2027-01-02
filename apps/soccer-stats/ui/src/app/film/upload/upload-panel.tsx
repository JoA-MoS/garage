import { useMutation } from '@apollo/client/react';
import { useId, useState } from 'react';

import { filmMessage } from '../film-errors';
import { CreateVideo } from '../film-operations';
import { formatSize } from '../format';
import { Button, Problem } from '../parts';

import { useStartProcessing } from './start-processing';
import { uploads } from './upload-store';

const EXTENSIONS = ['mp4', 'mov', 'mkv'];
const extensionOf = ({ name }: File) =>
  name.slice(name.lastIndexOf('.') + 1).toLowerCase();

/** Chooses the files of a game, and begins to send them. */
export function UploadPanel({
  gameId,
  userId,
  teams,
  onCreated,
}: {
  gameId: string;
  userId: string;
  /** Those on whose staff the viewer is. */
  teams: { id: string; name: string }[];
  onCreated: (videoId: string) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [isOther, setIsOther] = useState(false);
  const [chosenTeam, setChosenTeam] = useState<string>();
  const [create, { loading, error }] = useMutation(CreateVideo);
  const startProcessing = useStartProcessing();
  const teamId = teams.length === 1 ? teams[0].id : chosenTeam;

  const add = (chosen: File[]) => {
    const film = chosen.filter((file) =>
      EXTENSIONS.includes(extensionOf(file)),
    );
    setIsOther(film.length < chosen.length);
    setFiles([...files, ...film]);
  };
  const move = (from: number, to: number) => {
    const next = [...files];
    next.splice(to, 0, ...next.splice(from, 1));
    setFiles(next);
  };

  const upload = async () => {
    if (!teamId) return;
    const { data } = await create({
      variables: {
        gameId,
        teamId,
        files: files.map((file) => ({
          size: file.size,
          extension: extensionOf(file),
        })),
      },
    });
    if (!data) return;
    const { video, uploadUrls } = data.createVideo;
    uploads.start(
      userId,
      {
        videoId: video.id,
        gameId,
        expiresAt: Math.min(...uploadUrls.map(expiryOf)),
        files: files.map(({ size, lastModified }, i) => ({
          size,
          lastModified,
          link: uploadUrls[i],
        })),
      },
      files,
      // The page shows a button if this fails
      () => void startProcessing(video.id).catch(() => undefined),
    );
    onCreated(video.id);
  };

  return (
    <div className="space-y-4">
      <FilePicker label="Choose the game's video files" onChosen={add} />
      <p className="text-sm text-gray-600 dark:text-slate-400">
        mp4, mov or mkv · several files are joined in this order
      </p>
      {isOther && <Problem>Choose mp4, mov or mkv files.</Problem>}

      <ol className="space-y-2">
        {files.map((file, i) => (
          <li
            key={i}
            data-testid="film-file"
            className="flex items-center gap-2 rounded border border-gray-200 p-2 text-sm dark:border-slate-700"
          >
            <span className="min-w-0 flex-1 truncate">
              {i + 1}. {file.name}
            </span>
            <span className="text-gray-600 dark:text-slate-400">
              {formatSize(file.size)}
            </span>
            <Button
              aria-label={`Move ${file.name} up`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              ↑
            </Button>
            <Button
              aria-label={`Move ${file.name} down`}
              disabled={i === files.length - 1}
              onClick={() => move(i, i + 1)}
            >
              ↓
            </Button>
            <Button
              aria-label={`Remove ${file.name}`}
              onClick={() => setFiles(files.filter((other) => other !== file))}
            >
              ✕
            </Button>
          </li>
        ))}
      </ol>

      {teams.length > 1 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Whose film is it?</legend>
          {teams.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="team"
                checked={id === chosenTeam}
                onChange={() => setChosenTeam(id)}
              />
              {name}
            </label>
          ))}
        </fieldset>
      )}

      {error && <Problem>{filmMessage(error)}</Problem>}
      {files.length > 0 && (
        <Button
          look="main"
          disabled={!teamId || loading}
          onClick={() => void upload().catch(() => undefined) /* shown above */}
        >
          Upload {formatSize(files.reduce((sum, { size }) => sum + size, 0))}
        </Button>
      )}
    </div>
  );
}

export function FilePicker({
  label,
  onChosen,
}: {
  label: string;
  onChosen: (files: File[]) => void;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block font-medium text-gray-900 dark:text-slate-100"
      >
        {label}
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept=".mp4,.mov,.mkv"
        className="text-sm"
        onChange={({ target }) => {
          onChosen(Array.from(target.files ?? []));
          // So that the same file can be chosen again. Not possible in a test.
          if (target.value) target.value = '';
        }}
      />
    </div>
  );
}

/** When a link that the API signed stops to work, in epoch ms. */
const expiryOf = (link: string) =>
  Number(new URL(link, window.location.href).searchParams.get('expires'));
