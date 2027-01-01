import { DetailedError, Upload } from 'tus-js-client';

export type UploadState =
  | { kind: 'sending' | 'waiting'; sent: number; total: number }
  | { kind: 'arrived' }
  | { kind: 'failed'; reason: FailureReason };

type FailureReason = 'expired' | 'refused';

/** What it takes to go on. Never a file's name, which can hold anyone's. */
export interface KeptUpload {
  videoId: string;
  gameId: string;
  /** Epoch ms. The links open nothing after it. */
  expiresAt: number;
  /** In playing order. */
  files: { size: number; lastModified: number; link: string }[];
}

export type Uploads = ReturnType<typeof createUploads>;

/** How long to wait before each new try; the last one again and again. */
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const ANSWER_MS = 20_000;
const TUS = { 'Tus-Resumable': '1.0.0' };

/** The server won't ever take it. */
class Refused extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
  }
}

/**
 * Sends film, one file after the other, for as long as the window is open. It
 * goes on by itself after a lost connection, and with the same files after the
 * window was closed.
 */
export function createUploads({ retryMs = RETRY_MS } = {}) {
  const states = new Map<string, UploadState>();
  const listeners = new Map<string, Set<() => void>>();
  const running = new Map<string, AbortController>();

  const set = (videoId: string, state: UploadState | null) => {
    if (state) states.set(videoId, state);
    else states.delete(videoId);
    listeners.get(videoId)?.forEach((listener) => listener());
  };

  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  const end = (videoId: string) => {
    running.get(videoId)?.abort();
    running.delete(videoId);
    if (!running.size) window.removeEventListener('beforeunload', warn);
  };

  async function run(
    userId: string,
    { videoId, files: parts, expiresAt }: KeptUpload,
    files: File[],
    onArrived: () => void,
  ): Promise<void> {
    end(videoId);
    const own = new AbortController();
    running.set(videoId, own);
    window.addEventListener('beforeunload', warn);

    const total = parts.reduce((sum, { size }) => sum + size, 0);
    let before = 0;
    let sent = 0;
    const show = (kind: 'sending' | 'waiting', now = sent) => {
      // A piece that was lost is sent again. That is no step back to show.
      sent = Math.max(sent, now);
      if (!own.signal.aborted) set(videoId, { kind, sent, total });
    };
    const finish = (state: UploadState) => {
      if (own.signal.aborted) return;
      forgetKept(userId, videoId);
      end(videoId);
      set(videoId, state);
      if (state.kind === 'arrived') onArrived();
    };

    show('sending');
    for (const [i, file] of files.entries()) {
      for (let failures = 0; ; ) {
        const startedAt = sent;
        try {
          if (Date.now() >= expiresAt) throw new Refused('expired');
          await send(file, parts[i].link, own.signal, (bytes) =>
            show('sending', before + bytes),
          );
          break;
        } catch (error) {
          if (own.signal.aborted) return;
          if (error instanceof Refused) {
            return finish({ kind: 'failed', reason: error.reason });
          }
          if (sent > startedAt) failures = 0;
          show('waiting');
          const wait = retryMs[Math.min(failures++, retryMs.length - 1)];
          await pause(Math.min(wait, expiresAt - Date.now()), own.signal);
          if (own.signal.aborted) return;
        }
      }
      before += file.size;
      show('sending', before);
    }
    finish({ kind: 'arrived' });
  }

  return {
    /** Sends the files of a new video. `onArrived` runs also in another page of the app. */
    start(
      userId: string,
      upload: KeptUpload,
      files: File[],
      onArrived: () => void,
    ): void {
      keep(userId, [
        ...readKept(userId).filter(({ videoId }) => videoId !== upload.videoId),
        upload,
      ]);
      void run(userId, upload, files, onArrived);
    },

    /** Goes on with an upload from before the window was closed. */
    resume(
      userId: string,
      videoId: string,
      files: File[],
      onArrived: () => void,
    ): 'resumed' | 'other-files' {
      const upload = readKept(userId).find((kept) => kept.videoId === videoId);
      const ordered = upload && inOrder(upload, files);
      if (!ordered) return 'other-files';
      void run(userId, upload, ordered, onArrived);
      return 'resumed';
    },

    /** What can go on once the coach chooses the same files again. */
    kept: (userId: string, gameId: string): KeptUpload[] =>
      readKept(userId).filter((kept) => kept.gameId === gameId),

    forget(userId: string, videoId: string): void {
      forgetKept(userId, videoId);
      end(videoId);
      set(videoId, null);
    },

    /** For useSyncExternalStore, with `get`. */
    subscribe(videoId: string, listener: () => void): () => void {
      const all = listeners.get(videoId) ?? new Set();
      listeners.set(videoId, all.add(listener));
      return () => all.delete(listener);
    },

    get: (videoId: string): UploadState | null => states.get(videoId) ?? null,

    /** As closing the window does. */
    stop(): void {
      [...running.keys()].forEach(end);
    },
  };
}

/** Those of this window. They outlive the Film page. */
export const uploads = createUploads();

/** Sends what the server does not have of a file. */
async function send(
  file: File,
  link: string,
  signal: AbortSignal,
  onSent: (bytes: number) => void,
): Promise<void> {
  // For tus, which can't resolve links against one that has no host
  const address = new URL(link, window.location.href).href;
  // Asked here, for tus begins the file anew whenever it gets no good answer
  const { status } = await fetch(address, {
    method: 'HEAD',
    headers: TUS,
    signal: AbortSignal.any([signal, AbortSignal.timeout(ANSWER_MS)]),
  });
  if (status !== 200 && status !== 404) throw failure(status);

  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      ...(status === 200 ? { uploadUrl: address } : { endpoint: address }),
      retryDelays: null,
      // It would keep the link for good, by the file's name
      storeFingerprintForResuming: false,
      onProgress: onSent,
      onSuccess: () => resolve(),
      onError: (error) =>
        reject(
          failure(
            error instanceof DetailedError
              ? error.originalResponse?.getStatus()
              : undefined,
          ),
        ),
    });
    signal.addEventListener('abort', () => {
      void upload.abort();
      reject(signal.reason);
    });
    upload.start();
  });
}

/** Without the address, which opens the upload to whoever reads it. */
function failure(status?: number): Error {
  if (status === 403) return new Refused('expired');
  if (status && [400, 404, 410, 413].includes(status)) {
    return new Refused('refused');
  }
  return new Error(`The upload broke off (${status ?? 'no answer'})`);
}

/** Ends early when the browser is online again, or `signal` says so. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener('online', end);
      signal.removeEventListener('abort', end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    window.addEventListener('online', end);
    signal.addEventListener('abort', end);
  });

/** These files as they were chosen before, or null if they are others. */
function inOrder({ files: parts }: KeptUpload, files: File[]): File[] | null {
  const left = [...files];
  const ordered = parts.flatMap(({ size, lastModified }) => {
    const at = left.findIndex(
      (file) => file.size === size && file.lastModified === lastModified,
    );
    return at < 0 ? [] : left.splice(at, 1);
  });
  return ordered.length === parts.length && !left.length ? ordered : null;
}

const keyOf = (userId: string) => `film-uploads:${userId}`;

function readKept(userId: string): KeptUpload[] {
  let all: KeptUpload[] = [];
  try {
    all = JSON.parse(localStorage.getItem(keyOf(userId)) ?? '[]');
  } catch {
    // Nothing that can go on
  }
  const now = Date.now();
  const valid = all.filter(({ expiresAt }) => expiresAt > now);
  if (valid.length < all.length) keep(userId, valid);
  return valid;
}

function keep(userId: string, kept: KeptUpload[]): void {
  try {
    if (kept.length) localStorage.setItem(keyOf(userId), JSON.stringify(kept));
    else localStorage.removeItem(keyOf(userId));
  } catch {
    // Then it can't go on after the window was closed, but it works till then
  }
}

const forgetKept = (userId: string, videoId: string) =>
  keep(
    userId,
    readKept(userId).filter((kept) => kept.videoId !== videoId),
  );
