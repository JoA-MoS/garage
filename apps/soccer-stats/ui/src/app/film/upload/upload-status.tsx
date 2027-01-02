import { useCallback, useState, useSyncExternalStore } from 'react';

import { formatSize } from '../format';
import { Problem, ProgressBar } from '../parts';

import { useStartProcessing } from './start-processing';
import { FilePicker } from './upload-panel';
import { uploads } from './upload-store';

const FAILURES = {
  expired:
    'The 24 hours are over in which this film could arrive. Delete it, and upload it again.',
  refused:
    "The film service can't take this film any more. Delete it, and upload it again.",
};

/** Of film that has not arrived completely. */
export function UploadStatus({
  videoId,
  gameId,
  userId,
}: {
  videoId: string;
  gameId: string;
  userId: string;
}) {
  const startProcessing = useStartProcessing();
  const [isOther, setIsOther] = useState(false);
  const state = useSyncExternalStore(
    useCallback((listener) => uploads.subscribe(videoId, listener), [videoId]),
    () => uploads.get(videoId),
  );

  if (state?.kind === 'arrived') return <p>Beginning to process the film…</p>;
  if (state?.kind === 'failed') {
    return <Problem>{FAILURES[state.reason]}</Problem>;
  }
  if (state) {
    const { kind, sent, total } = state;
    // Not complete until the server has said so
    const percent = Math.min(99, Math.floor((100 * sent) / total));
    return (
      <div className="space-y-2">
        <p className="font-medium">
          {kind === 'sending'
            ? 'Uploading'
            : 'No connection. The upload continues by itself.'}
        </p>
        <ProgressBar percent={percent} label="Upload" />
        <p className="text-sm text-gray-600 dark:text-slate-400">
          {percent}% · {formatSize(sent)} of {formatSize(total)}
        </p>
        <p className="text-sm text-gray-600 dark:text-slate-400">
          You can use the rest of the app meanwhile. Keep this window open, and
          the computer awake.
        </p>
      </div>
    );
  }

  const isKept = uploads
    .kept(userId, gameId)
    .some((kept) => kept.videoId === videoId);
  if (!isKept) {
    return (
      <p>
        This upload was begun on another device or in another browser, and
        continues there. If it has stopped for good, delete the film and upload
        it again.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <FilePicker
        label="Choose the same files again to continue"
        onChosen={(files) => {
          const answer = uploads.resume(
            userId,
            videoId,
            files,
            () => void startProcessing(videoId).catch(() => undefined),
          );
          setIsOther(answer === 'other-files');
        }}
      />
      {isOther && (
        <Problem>
          These are not the same files. Choose all files of this film, and no
          others.
        </Problem>
      )}
    </div>
  );
}
