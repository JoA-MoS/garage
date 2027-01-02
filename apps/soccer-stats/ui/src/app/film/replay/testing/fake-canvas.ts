import { vi } from 'vitest';

interface Stroke {
  did: string;
  args: unknown[];
  dash: number[];
  fillStyle: string;
  strokeStyle: string;
}

/** jsdom can't draw. This keeps what was drawn on each canvas since it was last empty. */
export function fakeCanvas() {
  const drawn = new WeakMap<HTMLCanvasElement, Stroke[]>();
  const contexts = new WeakMap<HTMLCanvasElement, unknown>();
  /** What was put on a canvas last, and what was laid over each from there. */
  const put = new WeakMap<HTMLCanvasElement, ImageData>();
  const laid = new WeakMap<HTMLCanvasElement, ImageData>();
  const make = (canvas: HTMLCanvasElement) => {
    const state: Record<string, unknown> = {};
    let dash: number[] = [];
    drawn.set(canvas, []);
    return new Proxy(state, {
      get: (_, name: string) => {
        if (name in state) return state[name];
        return (...args: unknown[]) => {
          if (name === 'measureText') return { width: 10 };
          if (name === 'createImageData') {
            const [width, height] = args as number[];
            const data = new Uint8ClampedArray(4 * width * height);
            return { width, height, data };
          }
          if (name === 'setLineDash') dash = args[0] as number[];
          if (name === 'restore') dash = [];
          if (name === 'putImageData') put.set(canvas, args[0] as ImageData);
          if (name === 'drawImage') {
            const image = put.get(args[0] as HTMLCanvasElement);
            if (image) laid.set(canvas, image);
          }
          if (name === 'clearRect') {
            drawn.set(canvas, []);
            laid.delete(canvas);
          } else {
            drawn.get(canvas)?.push({
              did: name,
              args,
              dash,
              fillStyle: String(state['fillStyle']),
              strokeStyle: String(state['strokeStyle']),
            });
          }
          return undefined;
        };
      },
    });
  };
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(function (this: HTMLCanvasElement) {
      if (!contexts.has(this)) contexts.set(this, make(this));
      return contexts.get(this) as never;
    });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  // It has no events of a pointer either
  const view = document.defaultView as unknown as Record<string, unknown>;
  view['PointerEvent'] ??= class extends MouseEvent {};
  const canvasOf = (testId: 'film-overlay' | 'field-map') =>
    document.querySelector(`[data-testid="${testId}"]`) as HTMLCanvasElement;
  const on = (testId: 'film-overlay' | 'field-map') =>
    drawn.get(canvasOf(testId)) ?? [];
  return {
    on,
    /** The colours of the picture that was last laid over this canvas. */
    pictureOn(testId: 'film-overlay' | 'field-map') {
      const image = laid.get(canvasOf(testId));
      if (!image) return null;
      /** At a share of its width and height. */
      return (x: number, y: number) => {
        const column = Math.floor(x * image.width);
        const at = 4 * (Math.floor(y * image.height) * image.width + column);
        return [...image.data.slice(at, at + 4)];
      };
    },
    texts: (testId: 'film-overlay' | 'field-map') =>
      on(testId).flatMap(({ did, args }) =>
        did === 'fillText' ? [String(args[0])] : [],
      ),
    remove() {
      spy.mockRestore();
      vi.unstubAllGlobals();
    },
  };
}
