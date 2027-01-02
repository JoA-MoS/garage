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
  const make = (canvas: HTMLCanvasElement) => {
    const state: Record<string, unknown> = {};
    let dash: number[] = [];
    drawn.set(canvas, []);
    return new Proxy(state, {
      get: (_, name: string) => {
        if (name in state) return state[name];
        return (...args: unknown[]) => {
          if (name === 'measureText') return { width: 10 };
          if (name === 'setLineDash') dash = args[0] as number[];
          if (name === 'restore') dash = [];
          if (name === 'clearRect') drawn.set(canvas, []);
          else {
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
  const on = (testId: 'film-overlay' | 'field-map') =>
    drawn.get(
      document.querySelector(`[data-testid="${testId}"]`) as HTMLCanvasElement,
    ) ?? [];
  return {
    on,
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
