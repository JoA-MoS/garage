import { isUploadPossible } from './upload-store';

export function UploadPanel(_: {
  gameId: string;
  userId: string;
  teams: { id: string; name: string }[];
}) {
  return (
    <fieldset disabled={!isUploadPossible}>
      <legend>Choose the game&apos;s video files</legend>
    </fieldset>
  );
}
