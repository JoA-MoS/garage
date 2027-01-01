import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createUploads } from './upload-store';
import type { KeptUpload } from './upload-store';

// With a real server: tests/upload.spec.ts. Here there is none to reach.
const HOUR = 3_600_000;
const SECOND = 1000;

describe('uploads without a connection', () => {
  const tries = vi.fn();
  let uploads: ReturnType<typeof createUploads>;
  const file = new File(['film'], 'a.mp4', { lastModified: 1 });
  const upload = (): KeptUpload => ({
    videoId: 'video',
    gameId: 'game',
    expiresAt: Date.now() + 24 * HOUR,
    files: [{ size: 4, lastModified: 1, link: 'http://127.0.0.1:1/a' }],
  });

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    tries.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', tries);
    uploads = createUploads();
  });
  afterEach(() => {
    uploads.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps trying, every 30 seconds at most, until the links expire', async () => {
    uploads.start('user', upload(), [file], vi.fn());
    await vi.advanceTimersByTimeAsync(23 * HOUR);

    expect(uploads.get('video')?.kind).toBe('waiting');
    const before = tries.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60 * SECOND);
    expect(tries.mock.calls.length - before).toBe(10);

    await vi.advanceTimersByTimeAsync(HOUR);
    expect(uploads.get('video')).toEqual({ kind: 'failed', reason: 'expired' });
    const after = tries.mock.calls.length;
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(tries.mock.calls.length).toBe(after);
  });

  it('tries at once when the browser is online again', async () => {
    uploads.start('user', upload(), [file], vi.fn());
    await vi.advanceTimersByTimeAsync(HOUR);
    const before = tries.mock.calls.length;

    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(1);

    expect(tries.mock.calls.length).toBe(before + 1);
  });

  it('does not offer to go on after the links have expired', () => {
    uploads.start('user', upload(), [file], vi.fn());
    uploads.stop();
    vi.setSystemTime(Date.now() + 24 * HOUR);

    expect(uploads.kept('user', 'game')).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('warns before the window closes, only while there is something to send', () => {
    const closes = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return !event.defaultPrevented;
    };
    expect(closes()).toBe(true);
    uploads.start('user', upload(), [file], vi.fn());
    expect(closes()).toBe(false);
    uploads.forget('user', 'video');
    expect(closes()).toBe(true);
  });

  it('works when nothing can be kept on the device', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    uploads.start('user', upload(), [file], vi.fn());
    expect(uploads.get('video')?.kind).toBe('sending');
    vi.restoreAllMocks();
  });
});
