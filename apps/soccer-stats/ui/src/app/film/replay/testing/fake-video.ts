import { act, cleanup, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * jsdom has a `<video>` that does nothing. This one plays, pauses and jumps,
 * and has a picture when told to.
 */
export function fakeVideo({
  duration = 300,
  hasFrameCallback = true,
  /** Whether a jump is over at once. A real one takes a while. */
  isQuick = true,
} = {}) {
  const proto = HTMLMediaElement.prototype;
  const videoProto = HTMLVideoElement.prototype;
  const times = new WeakMap<HTMLMediaElement, number>();
  const playing = new WeakSet<HTMLMediaElement>();
  let waiting: VideoFrameRequestCallback[] = [];
  const names = ['currentTime', 'paused', 'duration'] as const;
  const before = names.map(
    (name) => [name, Object.getOwnPropertyDescriptor(proto, name)] as const,
  );
  Object.defineProperties(proto, {
    currentTime: {
      configurable: true,
      get(this: HTMLMediaElement) {
        return times.get(this) ?? 0;
      },
      set(this: HTMLMediaElement, time: number) {
        times.set(this, time);
        if (isQuick) fireEvent(this, new Event('seeked'));
      },
    },
    paused: {
      configurable: true,
      get(this: HTMLMediaElement) {
        return !playing.has(this);
      },
    },
    duration: { configurable: true, get: () => duration },
  });
  const spies = [
    vi.spyOn(proto, 'play').mockImplementation(async function (
      this: HTMLMediaElement,
    ) {
      playing.add(this);
      fireEvent.play(this);
    }),
    vi.spyOn(proto, 'pause').mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      if (!playing.delete(this)) return;
      fireEvent.pause(this);
    }),
    vi.spyOn(proto, 'load').mockImplementation(() => undefined),
  ];
  if (hasFrameCallback) {
    Object.assign(videoProto, {
      requestVideoFrameCallback: (callback: VideoFrameRequestCallback) =>
        waiting.push(callback),
      cancelVideoFrameCallback: () => {
        waiting = [];
      },
    });
  }
  const element = () => {
    const found = document.querySelector('video');
    if (!found) throw new Error('There is no video');
    return found;
  };
  return {
    element,
    /** As when this picture is now on the screen. */
    show: (time: number) =>
      act(() => {
        times.set(element(), time);
        const now = waiting;
        waiting = [];
        now.forEach((callback) =>
          callback(0, { mediaTime: time } as VideoFrameCallbackMetadata),
        );
      }),
    hasLoaded: () => fireEvent.loadedMetadata(element()),
    breaks: () => fireEvent.error(element()),
    /** As when a new address is set: a real one starts at 0, and paused. */
    startsAnew: () => {
      times.set(element(), 0);
      playing.delete(element());
    },
    remove() {
      cleanup(); // what is on the page still uses it
      spies.forEach((spy) => spy.mockRestore());
      Reflect.deleteProperty(videoProto, 'requestVideoFrameCallback');
      Reflect.deleteProperty(videoProto, 'cancelVideoFrameCallback');
      for (const [name, one] of before) {
        if (one) Object.defineProperty(proto, name, one);
      }
    },
  };
}
