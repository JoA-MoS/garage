import { useId, useRef, useState } from 'react';

import { Button } from '../parts';

export interface Halves {
  halftime_s: number | null;
  one_half: boolean;
  /** In the picture, before half-time. */
  us_defends_first: 'left' | 'right' | null;
}

const ENDS = ['left', 'right'] as const;
const END_WORDS = {
  left: 'Left, as seen in the picture',
  right: 'Right, as seen in the picture',
};

/** When half-time was, and which end we defended first. */
export function HalvesForm({
  proposed,
  film,
  onFilmFailed,
  onSend,
  isSent,
}: {
  proposed: Halves | null;
  film: string | null;
  /** The link may have expired. A new one is taken when it comes. */
  onFilmFailed: () => void;
  onSend: (halves: Halves) => void;
  isSent?: boolean;
}) {
  const id = useId();
  const [time, setTime] = useState(
    typeof proposed?.halftime_s === 'number'
      ? formatTime(proposed.halftime_s)
      : '',
  );
  const [isOneHalf, setIsOneHalf] = useState(proposed?.one_half ?? false);
  const [end, setEnd] = useState(proposed?.us_defends_first ?? null);

  const seconds = isOneHalf ? null : readTime(time);
  const isReady = end !== null && (isOneHalf || seconds !== null);

  return (
    <div className="space-y-4">
      {film && (
        <Player
          film={film}
          startAt={proposed?.halftime_s ?? 0}
          onFailed={onFilmFailed}
          onUse={(now) => {
            setTime(formatTime(now));
            setIsOneHalf(false);
          }}
        />
      )}
      <div>
        <label htmlFor={id} className="block text-sm font-medium">
          Half-time
        </label>
        <input
          id={id}
          value={isOneHalf ? '' : time}
          disabled={isOneHalf}
          placeholder="34:30"
          onChange={({ target }) => setTime(target.value)}
          className="w-28 rounded border border-gray-300 px-2 py-1"
        />
        <span className="ml-2 text-sm text-gray-600">
          minutes and seconds in the film
        </span>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isOneHalf}
          onChange={({ target }) => setIsOneHalf(target.checked)}
        />
        Only one half was filmed
      </label>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">
          Which end did your team defend first?
        </legend>
        {ENDS.map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name={`${id}-end`}
              checked={end === value}
              onChange={() => setEnd(value)}
            />
            {END_WORDS[value]}
          </label>
        ))}
      </fieldset>
      {!isSent && (
        <Button
          look="main"
          disabled={!isReady}
          onClick={() =>
            onSend({
              halftime_s: seconds,
              one_half: isOneHalf,
              us_defends_first: end,
            })
          }
        >
          Send
        </Button>
      )}
    </div>
  );
}

function Player({
  film,
  startAt,
  onFailed,
  onUse,
}: {
  film: string;
  startAt: number;
  onFailed: () => void;
  onUse: (seconds: number) => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const now = useRef(startAt);
  // Each update brings a new link, and a player that gets one begins anew
  const [link, setLink] = useState(film);
  const [isFailed, setIsFailed] = useState(false);
  if (isFailed && film !== link) {
    setLink(film);
    setIsFailed(false);
  }
  return (
    <div className="space-y-2">
      <p className="font-medium">Is this half-time?</p>
      <video
        ref={player}
        src={link}
        controls
        playsInline
        preload="metadata"
        className="max-h-[60vh] w-full rounded bg-black"
        onLoadedMetadata={({ currentTarget }) => {
          currentTarget.currentTime = now.current;
        }}
        onTimeUpdate={({ currentTarget }) => {
          now.current = currentTarget.currentTime;
        }}
        onError={() => {
          setIsFailed(true);
          onFailed();
        }}
      />
      {isFailed && (
        <p role="status" className="text-sm text-amber-800">
          The film can&apos;t be played right now. You can also type the time.
        </p>
      )}
      <Button onClick={() => onUse(player.current?.currentTime ?? now.current)}>
        Use this moment
      </Button>
    </div>
  );
}

/** As "34:30", also past an hour, like the clock of a game. */
const formatTime = (seconds: number): string => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

function readTime(text: string): number | null {
  const found = /^(?:(\d):)?(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  if (!found) return null;
  const [, hours = '0', minutes, seconds] = found;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}
