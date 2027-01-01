import { useSteady } from './run/use-run';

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
  // The same address shows something else when another run has made it anew
  const steady = useSteady(`${owner} ${link.split('?')[0]}`, link);
  return (
    <a href={steady} target="_blank" rel="noreferrer">
      <img
        src={steady}
        alt={name}
        className="w-full rounded border border-gray-200"
      />
    </a>
  );
}
