import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { Button, Problem } from '../parts';

export interface VideoPlayerHandle {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
}

const SPEEDS = [
  [0.25, '¼'],
  [0.5, '½'],
  [1, '1'],
  [2, '2'],
] as const;
const JUMP_S = 5;

/** A video and its controls. Knows nothing of soccer. */
export const VideoPlayer = forwardRef<
  VideoPlayerHandle,
  {
    src: string;
    fps: number;
    /** The frame that is on the screen now, also after a jump. */
    onFrame: (frame: number) => void;
    onPlayingChange: (isPlaying: boolean) => void;
    /** It can't be loaded. Another `src` may help. */
    onBroken: () => void;
    /**
     * Asked before it plays or jumps. If not, `go` does it after all, later.
     */
    mayMove?: (go: () => void) => boolean;
    /** Drawn over the picture. */
    children?: ReactNode;
    /** As large as the screen allows. */
    isLarge?: boolean;
  }
>(function VideoPlayer(
  {
    src,
    fps,
    onFrame,
    onPlayingChange,
    onBroken,
    mayMove = () => true,
    children,
    isLarge = false,
  },
  ref,
) {
  const video = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  // Links change each hour. A new one would start the film anew, so the one in
  // use stays for as long as it works.
  const [inUse, setInUse] = useState(src);
  const [isBroken, setIsBroken] = useState(false);
  const resume = useRef<{ time: number; isPlaying: boolean } | null>(null);
  if (src !== inUse && (isBroken || fileOf(src) !== fileOf(inUse))) {
    setInUse(src);
    setIsBroken(false);
  }

  const latest = useRef({ onFrame, mayMove });
  useEffect(() => {
    latest.current = { onFrame, mayMove };
  });

  const showed = useCallback((frame: number, at: number) => {
    setTime(at);
    latest.current.onFrame(frame);
  }, []);
  /** Without rounding up: a jump goes to the middle of a frame. */
  const showedNow = useCallback(() => {
    const at = video.current?.currentTime ?? 0;
    showed(Math.floor(at * fps + 0.01), at);
  }, [fps, showed]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let request: number;
    if ('requestVideoFrameCallback' in element) {
      const next: VideoFrameRequestCallback = (_now, { mediaTime }) => {
        showed(Math.round(mediaTime * fps), mediaTime);
        request = element.requestVideoFrameCallback(next);
      };
      request = element.requestVideoFrameCallback(next);
      return () => element.cancelVideoFrameCallback(request);
    }
    const next = () => {
      showedNow();
      request = requestAnimationFrame(next);
    };
    if (isPlaying) request = requestAnimationFrame(next);
    return () => cancelAnimationFrame(request);
  }, [fps, showed, showedNow, isPlaying]);

  const play = useCallback(function go() {
    if (!latest.current.mayMove(go)) return;
    // Refused when it isn't loaded, or paused at once. The button shows it.
    void video.current?.play().catch(() => undefined);
  }, []);
  const pause = useCallback(() => video.current?.pause(), []);
  const toggle = useCallback(
    () => (video.current?.paused ? play() : pause()),
    [play, pause],
  );
  const seek = useCallback(
    (seconds: number) => {
      const element = video.current;
      if (!element || !latest.current.mayMove(() => seek(seconds))) return;
      const end = (element.duration || 0) - 0.5 / fps;
      const to = Math.max(0, Math.min(seconds, end));
      element.currentTime = to;
      setTime(to); // its picture may take a while
    },
    [fps],
  );
  const jump = useCallback(
    (seconds: number) => seek((video.current?.currentTime ?? 0) + seconds),
    [seek],
  );
  const step = useCallback(
    (frames: number) => {
      const element = video.current;
      if (!element) return;
      element.pause();
      const frame = Math.floor(element.currentTime * fps + 0.01) + frames;
      seek(frame < 0 ? 0 : (frame + 0.5) / fps);
    },
    [fps, seek],
  );
  useImperativeHandle(ref, () => ({ play, pause, seek }), [play, pause, seek]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasModifier(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      // A slider or box keeps the focus after it was used. The slider needs none
      // of these, and the box only space
      const isTicking = target?.matches('input[type=checkbox]');
      if (
        !isTicking &&
        target?.closest('input:not([type=range]), select, textarea')
      ) {
        return;
      }
      if (event.key === ' ') {
        if (isTicking || target?.closest('button, a, summary')) return;
        toggle();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const way = event.key === 'ArrowLeft' ? -1 : 1;
        if (video.current?.paused) step(way);
        else jump(way * JUMP_S);
      } else {
        return;
      }
      event.preventDefault(); // the page would scroll
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [toggle, step, jump]);

  const broke = () => {
    const element = video.current;
    if (!element) return;
    resume.current ??= {
      time: element.currentTime,
      isPlaying: !element.paused,
    };
    setIsBroken(true);
    if (src === inUse) onBroken();
  };
  const loaded = () => {
    const element = video.current;
    if (!element) return;
    setIsBroken(false);
    setDuration(element.duration);
    element.playbackRate = speed;
    const before = resume.current;
    resume.current = null;
    if (!before) return;
    element.currentTime = before.time;
    if (before.isPlaying) play();
  };
  const changed = (now: boolean) => {
    setIsPlaying(now);
    onPlayingChange(now);
  };

  return (
    <div
      className={`mx-auto w-full space-y-2 ${
        isLarge
          ? // With room for the controls, but not on a phone on its side
            'max-w-[calc((100dvh_-_9rem)*16/9)] [@media(max-height:500px)]:max-w-[calc((100dvh_-_1rem)*16/9)]'
          : ''
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-md bg-black">
        {/* It has no sound, so there is nothing to put in captions */}
        <video
          ref={video}
          src={inUse}
          muted
          playsInline
          preload="auto"
          className="h-full w-full"
          onClick={toggle}
          onPlay={() => changed(true)}
          onPause={() => changed(false)}
          onSeeked={showedNow}
          onLoadedMetadata={loaded}
          onError={broke}
        />
        {children}
      </div>
      {isBroken && (
        <div className="space-y-2">
          <Problem>The film can’t be loaded.</Problem>
          <Button
            onClick={() => {
              onBroken();
              video.current?.load();
            }}
          >
            Try again
          </Button>
        </div>
      )}
      <input
        type="range"
        aria-label="Place in the film"
        aria-valuetext={inWords(time)}
        min={0}
        max={duration}
        step="any"
        value={time}
        onChange={({ target }) => seek(Number(target.value))}
        className="block h-11 w-full"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button look="main" onClick={toggle} className="w-20">
          {isPlaying ? 'Pause' : 'Play'}
        </Button>
        <Button aria-label="5 seconds back" onClick={() => jump(-JUMP_S)}>
          −5 s
        </Button>
        <Button aria-label="One frame back" onClick={() => step(-1)}>
          ◂
        </Button>
        <Button aria-label="One frame forward" onClick={() => step(1)}>
          ▸
        </Button>
        <Button aria-label="5 seconds forward" onClick={() => jump(JUMP_S)}>
          +5 s
        </Button>
        <div role="group" aria-label="Speed" className="flex gap-1">
          {SPEEDS.map(([rate, name]) => (
            <Button
              key={rate}
              aria-label={`Speed ${name}`}
              aria-pressed={rate === speed}
              look={rate === speed ? 'main' : 'plain'}
              onClick={() => {
                setSpeed(rate);
                if (video.current) video.current.playbackRate = rate;
              }}
            >
              {name}×
            </Button>
          ))}
        </div>
        <span className="ml-auto text-sm tabular-nums text-gray-600 dark:text-slate-400">
          {clock(time)} / {clock(duration)}
        </span>
      </div>
    </div>
  );
});

/** Without what signs the link. */
const fileOf = (link: string) => link.split('?')[0];

const hasModifier = (event: KeyboardEvent) =>
  event.ctrlKey || event.metaKey || event.altKey;

const split = (seconds: number) => {
  const all = Math.floor(seconds || 0);
  return [Math.floor(all / 60), all % 60];
};

function clock(at: number): string {
  const [minutes, seconds] = split(at);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function inWords(at: number): string {
  const [minutes, seconds] = split(at);
  const count = (number: number, unit: string) =>
    `${number} ${unit}${number === 1 ? '' : 's'}`;
  const end = count(seconds, 'second');
  return minutes ? `${count(minutes, 'minute')} ${end}` : end;
}
