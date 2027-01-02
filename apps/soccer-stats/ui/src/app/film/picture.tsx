import { usePictureLink } from './run/use-run';

/** A picture of film, which opens in full size. `owner`: what made it. */
export function Picture({
  owner,
  link,
  name,
}: {
  owner: string;
  link: string;
  name: string;
}) {
  const steady = usePictureLink(owner, link);
  return (
    <a href={steady} target="_blank" rel="noreferrer">
      <img
        src={steady}
        alt={name}
        className="w-full rounded border border-gray-200 dark:border-slate-700"
      />
    </a>
  );
}
