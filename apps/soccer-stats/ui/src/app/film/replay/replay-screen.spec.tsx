import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { ReplayScreen } from './replay-screen';
import { anInfoFile, aWindowFile, FROM_ABOVE } from './testing/a-moment';
import { fakeCanvas } from './testing/fake-canvas';
import { fakeVideo } from './testing/fake-video';

// Ours at the centre spot has the ball. 7 is open to the right, and 9 is not.
const US = [0, 0, 0, 10, 1, 0, 0, 1];
const OPEN = [10, 0, 0, 7, 2, 0, 0, 2];
const COVERED = [0, 20, 0, 9, 3, 0, 0, 3];
const OPPONENT = [0, 10, 1, 0, 4, 0, 0, 4];
const RING = [-20, -10, 3, 5, 5];

describe('ReplayScreen', () => {
  let video: ReturnType<typeof fakeVideo>;
  let canvas: ReturnType<typeof fakeCanvas>;
  let frame: ReturnType<typeof aWindowFile>['frames'][number];
  /** From the tenth second on, if it is another. */
  let later: typeof frame | null;
  let status: number;
  const onStale = vi.fn();

  const show = async () => {
    vi.stubGlobal('fetch', async (link: string) => {
      if (status !== 200) return new Response(null, { status });
      const index = Number(/window-(\d+)/.exec(link)?.[1]);
      return new Response(
        JSON.stringify(
          link.includes('replay.json')
            ? anInfoFile()
            : {
                ...aWindowFile(index),
                frames: [
                  ...Array(300).fill(frame),
                  ...Array(600).fill(later ?? frame),
                ],
              },
        ),
      );
    });
    const shown = render(
      <ReplayScreen
        film="/video.mp4?a"
        links={{
          info: '/replay.json?a',
          windows: Array.from({ length: 10 }, (_, i) => `/window-${i}?a`),
        }}
        onStale={onStale}
      />,
    );
    video.hasLoaded();
    await act(async () => undefined);
    return shown;
  };
  const ready = async () => {
    const shown = await show();
    await vi.waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    return shown;
  };
  const button = (name: string | RegExp) =>
    screen.getByRole('button', { name });
  const click = (name: string | RegExp) => fireEvent.click(button(name));
  const isOn = (name: string) =>
    button(name).getAttribute('aria-pressed') === 'true';
  /** The boxes of an overlay, for the video and the map, or the one named. */
  const boxes = (name: string) =>
    (/ on the |colours/.test(name)
      ? [name]
      : [`${name} on the video`, `${name} on the map`]
    ).map((each) =>
      screen.getByRole<HTMLInputElement>('checkbox', { name: each }),
    );
  const tick = (name: string) =>
    boxes(name).forEach((box) => fireEvent.click(box));
  const isTicked = (name: string) => {
    const ticked = boxes(name).map(({ checked }) => checked);
    return ticked.every((each) => each === ticked[0]) ? ticked[0] : 'mixed';
  };
  const fillsOn = (where: 'film-overlay' | 'field-map') =>
    canvas
      .on(where)
      .filter(({ did, fillStyle }) => did === 'fill' && /60/.test(fillStyle));

  beforeEach(() => {
    localStorage.clear();
    onStale.mockReset();
    status = 200;
    later = null;
    frame = {
      p: [US, OPEN, COVERED, OPPONENT],
      b: [0.5, 0],
      g: [RING],
      H: FROM_ABOVE,
    };
    video = fakeVideo();
    canvas = fakeCanvas();
    // A map of 78 × 58 m, at 10 pixels a metre
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 780,
      height: 580,
    } as DOMRect);
  });
  afterEach(() => {
    video.remove();
    canvas.remove();
    vi.restoreAllMocks();
  });

  describe('the overlays', () => {
    it('shows the map and shirt numbers at first, on film and map', async () => {
      await ready();
      expect(isTicked('Shirt numbers')).toBe(true);
      for (const name of [
        'Passing lanes',
        'Shooting window',
        'Space',
        'Offside line',
      ]) {
        expect(isTicked(name)).toBe(false);
      }
      expect(canvas.texts('film-overlay')).toEqual(['10', '7', '9']);
      expect(canvas.texts('field-map')).toEqual(['10', '7', '9']);
    });

    it('draws what is turned on on both, and remembers it', async () => {
      const { unmount } = await ready();
      expect(fillsOn('film-overlay')).toHaveLength(0);
      tick('Passing lanes');
      expect(fillsOn('film-overlay')).toHaveLength(2);
      expect(fillsOn('field-map')).toHaveLength(2);
      tick('Shirt numbers');
      expect(canvas.texts('film-overlay')).toEqual([]);
      unmount();

      await ready();
      expect(isTicked('Passing lanes')).toBe(true);
      expect(isTicked('Shirt numbers')).toBe(false);
    });

    it('spreads the space over film and map alike', async () => {
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(780);
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(439);
      await ready();
      tick('Space');
      for (const where of ['film-overlay', 'field-map'] as const) {
        const at = canvas.pictureOn(where);
        // Theirs is in the middle of the far half, and ours in the near one
        expect(at?.(0.5, 0.25).slice(0, 3)).not.toEqual(
          at?.(0.5, 0.75).slice(0, 3),
        );
        expect(at?.(0.5, 0.25)[3]).toBeGreaterThan(0);
      }
    });

    it('has blue and pink for space, or the shirts’ colours', async () => {
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(780);
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(439);
      const { unmount } = await ready();
      const colours = () =>
        (['film-overlay', 'field-map'] as const).map((where) =>
          // Near the one of ours who stands alone on the right
          canvas.pictureOn(where)?.(0.65, 0.55).slice(0, 3),
        );
      const key = () => screen.queryByRole('list', { name: 'Space' });
      expect(key()).toBeNull();
      expect(
        screen.queryByRole('checkbox', { name: 'Shirt colours' }),
      ).toBeNull();

      tick('Space');
      expect(key()?.textContent).toMatch(/Ours.*Theirs|Zebras.*Yaks/);
      expect(isTicked('Shirt colours')).toBe(false);
      for (const [red, , blue] of colours() as number[][]) {
        expect(blue).toBeGreaterThan(red + 50);
      }
      const before = colours();
      tick('Shirt colours');
      expect(isTicked('Shirt colours')).toBe(true);
      expect(colours()).not.toEqual(before);
      unmount();

      await ready();
      expect(isTicked('Shirt colours')).toBe(true);
    });

    it('can be on for the map alone, or for the video alone', async () => {
      const { unmount } = await ready();
      tick('Space on the map');
      tick('Passing lanes on the video');
      const has = (where: 'film-overlay' | 'field-map') => ({
        space: canvas.on(where).some(({ did }) => did === 'drawImage'),
        lanes: fillsOn(where).length > 0,
      });
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(780);
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(439);
      tick('Shirt numbers on the map');
      expect(has('film-overlay')).toEqual({ space: false, lanes: true });
      expect(has('field-map')).toEqual({ space: true, lanes: false });
      expect(canvas.texts('film-overlay')).toHaveLength(3);
      expect(canvas.texts('field-map')).toHaveLength(0);
      unmount();

      await ready();
      expect(isTicked('Space on the map')).toBe(true);
      expect(isTicked('Space on the video')).toBe(false);
      expect(isTicked('Passing lanes on the video')).toBe(true);
    });

    it('shows who is off camera as a ring, on the map only', async () => {
      await ready();
      const arcs = (where: 'film-overlay' | 'field-map') =>
        canvas
          .on(where)
          .filter(
            ({ did, strokeStyle }) =>
              did === 'stroke' && strokeStyle === 'rgb(200, 200, 30)',
          );
      expect(arcs('field-map')).toHaveLength(1);
      expect(arcs('film-overlay')).toHaveLength(0);
    });
  });

  describe('when something is missing', () => {
    it('draws nothing and says so while it loads', async () => {
      await ready();
      video.show(200); // far from what is loaded
      expect(screen.getByText('Loading…')).toBeTruthy();
      expect(canvas.texts('film-overlay')).toEqual([]);
      expect(canvas.texts('field-map')).toEqual([]);
      await vi.waitFor(() => expect(canvas.texts('field-map')).toHaveLength(3));
    });

    it('says where there is no tracking, and shows nobody there', async () => {
      frame.H = null;
      await ready();
      expect(screen.getByText('No tracking here')).toBeTruthy();
      expect(canvas.texts('film-overlay')).toEqual([]);
      expect(canvas.texts('field-map')).toEqual([]);
      expect(button('What if')).toHaveProperty('disabled', true);
    });

    it('says that there is no ball when it matters', async () => {
      frame.b = null;
      await ready();
      expect(screen.queryByText('Ball not found here')).toBeNull();
      tick('Passing lanes');
      expect(screen.getByText('Ball not found here')).toBeTruthy();
      tick('Passing lanes');
      tick('Shooting window');
      expect(screen.getByText('Ball not found here')).toBeTruthy();
    });

    it('offers to try again after a failure, and the film still plays', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      status = 500;
      await show();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      vi.useRealTimers();
      expect(screen.getByRole('alert').textContent).toMatch('tracking can’t');
      click('Play');
      expect(button('Pause')).toBeTruthy();
      status = 200;
      click('Try again');
      await vi.waitFor(() => expect(canvas.texts('field-map')).toHaveLength(3));
    });

    it('asks for other links once one has ended', async () => {
      status = 403;
      await show();
      await vi.waitFor(() => expect(onStale).toHaveBeenCalledTimes(1));
    });
  });

  describe('Big video', () => {
    it('leaves only the film, until Escape', async () => {
      await ready();
      click('Big video');
      expect(screen.queryByTestId('field-map')).toBeNull();
      expect(screen.queryByRole('table', { name: 'Show' })).toBeNull();
      expect(screen.getByTestId('film-overlay')).toBeTruthy();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.getByTestId('field-map')).toBeTruthy();
    });

    it('asks for the whole screen, and follows it back', async () => {
      const ask = vi.fn().mockResolvedValue(undefined);
      Object.assign(Element.prototype, { requestFullscreen: ask });
      await ready();
      click('Big video');
      expect(ask).toHaveBeenCalled();
      fireEvent(document, new Event('fullscreenchange')); // none is, now
      expect(screen.getByTestId('field-map')).toBeTruthy();
      Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
    });
  });

  describe('What if', () => {
    const map = () => screen.getByRole('group', { name: 'Map of the field' });
    /** In pixels, for a place in metres. */
    const at = (x: number, y: number) => ({
      clientX: (x + 39) * 10,
      clientY: (29 - y) * 10,
      pointerId: 1,
      button: 0,
    });
    const drag = (from: [number, number], to: [number, number]) => {
      fireEvent.pointerDown(map(), at(...from));
      fireEvent.pointerMove(map(), at(...to));
      fireEvent.pointerUp(map(), at(...to));
    };
    const placeOf = (name: string) => {
      const { left, top } = button(name).style;
      return [
        Math.round((parseFloat(left) * 78) / 100 - 39),
        Math.round(29 - (parseFloat(top) * 58) / 100),
      ];
    };
    const spoken = () => screen.getByRole('status').textContent;

    it('pauses, turns lanes on, and keeps that to itself', async () => {
      await ready();
      click('Play');
      click('What if');
      expect(button('Play')).toBeTruthy();
      expect(isTicked('Passing lanes')).toBe(true);
      expect(screen.getAllByText('What if')).toHaveLength(3); // film, map, button
      click('What if');
      expect(screen.getAllByText('What if')).toHaveLength(1);
      expect(isTicked('Passing lanes')).toBe(false);
      expect(localStorage.getItem('film.replay.overlays')).toBeNull();
    });

    it('can have its lanes on the map alone, and keeps that to itself', async () => {
      await ready();
      click('What if');
      tick('Passing lanes on the video');
      expect(fillsOn('film-overlay')).toHaveLength(0);
      expect(fillsOn('field-map')).toHaveLength(2);
      click('What if');
      expect(isTicked('Passing lanes on the map')).toBe(false);
    });

    it('names everybody, and has a handle for each', async () => {
      await ready();
      click('What if');
      const names = within(map())
        .getAllByRole('button')
        .map((one) => one.getAttribute('aria-label'));
      expect(names).toEqual([
        'Our player 10',
        'Our player 7',
        'Our player 9',
        'Opponent, number not known',
        'Their keeper, off camera',
        'Ball',
      ]);
    });

    it('starts at a touch of somebody while paused only', async () => {
      await ready();
      click('Play');
      fireEvent.click(map(), at(10, 0));
      expect(isOn('What if')).toBe(false);
      click('Pause');
      fireEvent.click(map(), at(30, -20)); // nobody is there
      expect(isOn('What if')).toBe(false);
      fireEvent.click(map(), at(10.5, 0));
      expect(isOn('What if')).toBe(true);
    });

    it('drags an opponent into a lane, which blocks it', async () => {
      await ready();
      click('What if');
      // Taken hold of beside the middle: they don't jump to the finger
      drag([1, 10], [6, 0]);
      expect(placeOf('Opponent, number not known')).toEqual([5, 0]);
      expect(spoken()).toBe('1 pass is open: to 9.');
      const dashes = canvas
        .on('film-overlay')
        .filter(
          ({ did, strokeStyle }) =>
            did === 'stroke' && strokeStyle === 'rgb(255, 211, 77)',
        );
      expect(dashes).toHaveLength(1);
      expect(dashes[0].dash).not.toEqual([]);

      click('Put back');
      expect(placeOf('Opponent, number not known')).toEqual([0, 10]);
      expect(spoken()).toBe('1 pass is open: to 7.');
      expect(button('Put back')).toHaveProperty('disabled', true);
    });

    it('leaves the ball with its owner when a defender comes close', async () => {
      await ready();
      click('What if');
      drag([0, 10], [0.6, 0]);
      expect(spoken()).toBe('1 pass is open: to 9.');
    });

    it('starts with the owner that the film showed', async () => {
      later = {
        ...frame,
        p: [US, OPEN, COVERED, [1.7, 0, 1, 0, 4, 0, 0, 4]],
        b: [1.2, 0],
      };
      await ready();
      video.show(10);
      tick('Passing lanes');
      expect(fillsOn('field-map')).toHaveLength(2);
      click('What if');
      expect(fillsOn('field-map')).toHaveLength(2);
    });

    it('leaves a piece where it was when the drag is broken off', async () => {
      await ready();
      click('What if');
      fireEvent.pointerDown(map(), at(10, 0));
      fireEvent.pointerMove(map(), at(12, 3));
      fireEvent.pointerCancel(map());
      fireEvent.pointerMove(map(), at(30, 20));
      expect(placeOf('Our player 7')).toEqual([12, 3]);
    });

    it('does not lose the ball to somebody who is passed', async () => {
      await ready();
      click('What if');
      fireEvent.pointerDown(map(), at(0, 0));
      fireEvent.pointerMove(map(), at(10, 0)); // onto 7
      fireEvent.pointerMove(map(), at(20, 0));
      fireEvent.pointerUp(map());
      expect(placeOf('Our player 10')).toEqual([20, 0]);
      expect(placeOf('Ball')[0]).toBeGreaterThanOrEqual(20);
      expect(placeOf('Our player 7')).toEqual([10, 0]);
    });

    it('picks up the last one again where two stand together', async () => {
      await ready();
      click('What if');
      drag([0, 10], [10, 0]); // the opponent, onto 7
      drag([10, 0], [15, 5]);
      expect(placeOf('Our player 7')).toEqual([10, 0]);
      expect(placeOf('Opponent, number not known')).toEqual([15, 5]);
    });

    it('moves with the arrow keys, and the film stays', async () => {
      await ready();
      click('What if');
      const before = video.element().currentTime;
      const seven = button('Our player 7');
      fireEvent.keyDown(seven, { key: 'ArrowUp', shiftKey: true });
      fireEvent.keyDown(seven, { key: 'ArrowUp' });
      fireEvent.keyDown(seven, { key: 'ArrowUp' });
      fireEvent.keyDown(seven, { key: 'ArrowLeft', shiftKey: true });
      expect(placeOf('Our player 7')).toEqual([8, 3]);
      expect(button('Our player 7')).toBe(seven);
      expect(video.element().currentTime).toBe(before);
    });

    it('asks before moves are lost, and then goes on', async () => {
      await ready();
      click('What if');
      drag([10, 0], [12, 0]);
      click('Play');
      expect(
        screen.getByRole('alertdialog', { name: 'Leave What if?' }),
      ).toBeTruthy();
      expect(video.element().paused).toBe(true);
      click('Stay');
      expect(placeOf('Our player 7')).toEqual([12, 0]);

      const before = video.element().currentTime;
      click('5 seconds forward');
      expect(video.element().currentTime).toBe(before);
      click('Leave');
      await vi.waitFor(() =>
        expect(video.element().currentTime).toBeGreaterThan(before + 4),
      );
      expect(isOn('What if')).toBe(false);
    });

    it('just goes on when nothing was moved', async () => {
      await ready();
      click('What if');
      click('Play');
      expect(button('Pause')).toBeTruthy();
      expect(isOn('What if')).toBe(false);
    });

    it('keeps map and moves in Big video', async () => {
      await ready();
      click('What if');
      drag([10, 0], [12, 0]);
      click('Big video');
      expect(placeOf('Our player 7')).toEqual([12, 0]);
      click('Smaller video');
      expect(placeOf('Our player 7')).toEqual([12, 0]);
    });
  });
});
