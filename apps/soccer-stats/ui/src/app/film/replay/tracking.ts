import type { GameInfo, Moment } from './moment';
import { readInfo, readWindow } from './read-tracking';
import type { InfoFile, WindowFile } from './read-tracking';

export interface TrackingLinks {
  info: string;
  windows: string[];
}

/** A moment, or why there is none. */
export type Found = Moment | 'loading' | 'failed' | 'past the end';

export interface Tracking {
  readonly info: GameInfo | null;
  /** Only looks, and loads nothing. */
  at(frame: number): Found;
  /** Loads the window of this frame first, then the next, then the one before. */
  want(frame: number): void;
  /** Other links to the same files, as they end after some hours. */
  renew(links: TrackingLinks): void;
  /** After a failure. */
  retry(): void;
  stop(): void;
}

const KEPT = 5;
const RETRY_MS = [1000, 3000, 10_000];
/** Before all is asked for again, when the files are being replaced. */
const RESTART_MS = 3000;
const ASK_LINKS_MS = 10_000;

/** The link has ended, or the file is gone or belongs to another making. */
class Stale extends Error {}

/** The tracking of one film. Only the windows around the wanted place are kept. */
export function createTracking(
  links: TrackingLinks,
  { onChange, onStale }: { onChange: () => void; onStale: () => void },
): Tracking {
  const windows = new Map<number, Moment[]>();
  const loading = new Map<number, AbortController>();
  const failed = new Set<number>();
  let info: GameInfo | null = null;
  /** Whether `info` is from the links as they are now. */
  let isInfoFresh = false;
  let hasInfoFailed = false;
  let infoLoading: AbortController | undefined;
  let wanted = 0;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let askedForLinks = -Infinity;
  let isStopped = false;

  const windowOf = (frame: number) =>
    info ? Math.floor(frame / info.windowFrames) : 0;

  const abortAll = () => {
    infoLoading?.abort();
    loading.forEach((one) => one.abort());
    loading.clear();
    clearTimeout(restartTimer);
    restartTimer = undefined;
  };

  /** What `read` makes of the file. Tries again, except when it is stale. */
  const load = async <T, R>(
    link: string | undefined,
    signal: AbortSignal,
    read: (file: T) => R,
  ): Promise<R> => {
    for (let attempt = 0; ; attempt++) {
      try {
        if (!link) throw new Stale();
        const answer = await fetch(link, { signal });
        if (answer.status === 403 || answer.status === 404) throw new Stale();
        if (!answer.ok) throw new Error(`Status ${answer.status}`);
        return read((await answer.json()) as T);
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof Stale || attempt >= RETRY_MS.length) throw error;
        await pause(RETRY_MS[attempt], signal);
      }
    }
  };

  const handle = (error: unknown, signal: AbortSignal, fail: () => void) => {
    if (signal.aborted) return;
    if (!(error instanceof Stale)) {
      fail();
      onChange();
      return;
    }
    restartTimer ??= setTimeout(start, RESTART_MS);
    if (Date.now() - askedForLinks < ASK_LINKS_MS) return;
    askedForLinks = Date.now();
    onStale();
  };

  const loadWindow = async (index: number, current: GameInfo) => {
    const abort = new AbortController();
    loading.set(index, abort);
    try {
      const moments = await load(
        links.windows[index],
        abort.signal,
        (file: WindowFile) => {
          if (file.made !== current.made) throw new Stale();
          return readWindow(file, current);
        },
      );
      if (abort.signal.aborted) return;
      windows.set(index, moments);
      const byDistance = [...windows.keys()].sort(
        (a, b) => Math.abs(a - wanted) - Math.abs(b - wanted),
      );
      byDistance.slice(KEPT).forEach((far) => windows.delete(far));
      onChange();
    } catch (error) {
      handle(error, abort.signal, () => failed.add(index));
    } finally {
      if (loading.get(index) === abort) loading.delete(index);
    }
  };

  const loadWanted = () => {
    if (!info || !isInfoFresh || restartTimer) return;
    const current = info;
    const needed = [wanted, wanted + 1, wanted - 1].filter(
      (index) => index >= 0 && index < current.windows,
    );
    for (const [index, abort] of loading) {
      if (needed.includes(index)) continue;
      abort.abort();
      loading.delete(index);
    }
    for (const index of needed) {
      if (windows.has(index) || loading.has(index) || failed.has(index)) {
        continue;
      }
      void loadWindow(index, current);
    }
  };

  function start() {
    abortAll();
    failed.clear();
    isInfoFresh = false;
    hasInfoFailed = false;
    const abort = (infoLoading = new AbortController());
    void load(
      links.info,
      abort.signal,
      readInfo as (file: InfoFile) => GameInfo,
    )
      .then((fresh) => {
        if (abort.signal.aborted) return;
        if (fresh.made !== info?.made) windows.clear();
        // `wanted` was 0 until the length of a window was known
        info = fresh;
        isInfoFresh = true;
        wanted = windowOf(lastFrame);
        loadWanted();
        onChange();
      })
      .catch((error) =>
        handle(error, abort.signal, () => {
          hasInfoFailed = true;
        }),
      );
  }

  let lastFrame = 0;
  start();

  return {
    get info() {
      return info;
    },
    at(frame) {
      if (!info) return hasInfoFailed ? 'failed' : 'loading';
      if (frame < 0 || frame >= info.frames) return 'past the end';
      const index = windowOf(frame);
      const moment = windows.get(index)?.[frame - index * info.windowFrames];
      if (moment) return moment;
      return failed.has(index) || hasInfoFailed ? 'failed' : 'loading';
    },
    want(frame) {
      if (isStopped) return;
      lastFrame = frame;
      const index = windowOf(frame);
      if (index !== wanted) failed.clear();
      wanted = index;
      loadWanted();
    },
    renew(fresh) {
      if (isStopped || isSame(links, fresh)) return;
      links = fresh;
      start();
    },
    retry() {
      if (isStopped) return;
      start();
      onChange();
    },
    stop() {
      isStopped = true;
      abortAll();
    },
  };
}

const isSame = (a: TrackingLinks, b: TrackingLinks): boolean =>
  a.info === b.info && a.windows.join() === b.windows.join();

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
