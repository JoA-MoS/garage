import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilmPage } from '../film-page';
import type { FilmQuestion, FilmVenue } from '../film-operations';
import {
  aPage,
  aQuestion,
  aRun,
  aStep,
  aVideo,
  fakeFilmApi,
} from '../testing/fake-film';

import { FieldForm } from './field-form';

const ORDER = ['c_nl', 'c_nr', 'c_fl', 'c_fr', 'h_n', 'h_f', 'spot', 'gl_n'];
const meanings = {
  c_nl: 'near left corner',
  c_nr: 'near right corner',
  c_fl: 'far left corner',
  c_fr: 'far right corner',
  h_n: 'near end of the halfway line',
  h_f: 'far end of the halfway line',
  spot: 'centre spot',
  gl_n: 'left goal, foot of the near post',
};
const details = {
  panorama: 'pano',
  marks: ORDER,
  meanings,
  help: 'Near is the side of the field where the camera stands.',
  missing: ORDER,
};
const SIZES = { length_m: 70, width_m: 45 };
const marksOf = (n: number) =>
  Object.fromEntries(
    ORDER.slice(0, n).map((name, i) => [name, { x: 100 * i, y: 50 }]),
  );
const aFieldQuestion = (changes: Partial<FilmQuestion> = {}) =>
  aQuestion('field_marks', {
    message: 'Mark the points',
    pictures: ['/panorama.jpg?1'],
    details,
    ...changes,
  });

describe('marking the field', () => {
  let frame: { width: number; height: number };
  let isNarrow: boolean;
  let onWidth: () => void;
  beforeEach(() => {
    vi.stubEnv('VITE_ESRI_KEY', '');
    // The picture fits at half its size: a pixel on the screen is two of it
    frame = { width: 1000, height: 400 };
    isNarrow = false;
    vi.stubGlobal('PointerEvent', class extends MouseEvent {});
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return isNarrow;
      },
      addEventListener: (_: string, listener: () => void) =>
        (onWidth = listener),
      removeEventListener: () => undefined,
    }));
    Element.prototype.setPointerCapture = () => undefined;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ left: 0, top: 0, ...frame }) as DOMRect,
    );
    for (const [name, size] of [
      ['naturalWidth', 2000],
      ['naturalHeight', 800],
    ] as const) {
      vi.spyOn(HTMLImageElement.prototype, name, 'get').mockReturnValue(size);
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const loaded = () => fireEvent.load(screen.getByAltText('The panorama'));
  const show = (
    settings: Record<string, unknown> = { field: { ...SIZES, marks: {} } },
    question = aFieldQuestion(),
    venues: FilmVenue[] = [],
  ) => {
    const onSend = vi.fn();
    const form = (question: FilmQuestion) => (
      <FieldForm
        teamId="ours"
        question={question}
        settings={settings}
        onSend={onSend}
      />
    );
    const api = fakeFilmApi({ FilmVenues: () => ({ venues }) });
    const { rerender } = render(api.wrap(form(question)));
    if (!isNarrow) loaded();
    return {
      onSend,
      update: (next: FilmQuestion) => rerender(api.wrap(form(next))),
      sent: () => {
        fireEvent.click(button('Done'));
        return onSend.mock.lastCall?.[0];
      },
    };
  };
  const picture = () => screen.getByRole('application');
  const button = (name: string | RegExp) =>
    screen.getByRole<HTMLButtonElement>('button', { name });
  const click = (x: number, y: number) => {
    fireEvent.pointerDown(picture(), { clientX: x, clientY: y });
    fireEvent.pointerUp(picture(), { clientX: x, clientY: y });
  };
  const key = (key: string, shiftKey = false) =>
    fireEvent.keyDown(picture(), { key, shiftKey });
  const asked = () => screen.getByTestId('asked-point').textContent;
  const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });

  describe('point by point', () => {
    it('names one after the other, and shows which on a drawing', () => {
      show();
      expect(asked()).toContain('near left corner');
      const dot = () =>
        screen.getByTestId('drawn-point').getAttribute('data-point');
      expect(dot()).toBe('c_nl');
      click(10, 300);
      expect(asked()).toContain('near right corner');
      expect(dot()).toBe('c_nr');
    });

    it('sends the pixels of the picture', () => {
      const { sent } = show();
      for (let i = 0; i < 6; i++) click(100 * i + 10, 300);
      expect(sent().marks).toEqual(
        Object.fromEntries(
          ORDER.slice(0, 6).map((name, i) => [
            name,
            { x: 200 * i + 20, y: 600 },
          ]),
        ),
      );
    });

    it('goes past a point that cannot be seen', () => {
      const { sent } = show();
      fireEvent.click(button("Can't see it"));
      expect(asked()).toContain('near right corner');
      for (let i = 0; i < 6; i++) click(100 * i + 10, 300);
      expect(Object.keys(sent().marks)).toEqual(ORDER.slice(1, 7));
    });

    it('comes back to a point that is chosen from the list', () => {
      const { sent } = show();
      fireEvent.click(button("Can't see it"));
      for (let i = 0; i < 6; i++) click(100 * i + 10, 300);

      fireEvent.click(button(/^near left corner/)); // skipped
      click(1, 1);
      fireEvent.click(button(/^far left corner/)); // marked
      expect(asked()).toContain('far left corner');
      click(2, 2);

      expect(sent().marks).toMatchObject({
        c_nl: { x: 2, y: 2 },
        c_fl: { x: 4, y: 4 },
      });
    });

    it('marks nothing beside the picture', () => {
      frame = { width: 1000, height: 1000 }; // the picture is at 300 to 700
      show();
      click(500, 100);
      expect(asked()).toContain('near left corner');
    });

    it('marks nothing when the picture is dragged', () => {
      show();
      fireEvent.click(button('Zoom in'));
      fireEvent.pointerDown(picture(), { clientX: 500, clientY: 200 });
      fireEvent.pointerMove(picture(), { clientX: 450, clientY: 200 });
      fireEvent.pointerUp(picture(), { clientX: 450, clientY: 200 });
      expect(asked()).toContain('near left corner');
    });

    it('moves the last point with the arrow keys', () => {
      const { sent } = show({
        field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
      });
      click(100, 100); // the centre spot
      key('ArrowRight');
      key('ArrowDown', true);
      expect(sent().marks.spot).toEqual({ x: 201, y: 210 });
      key('ArrowLeft', true);
      key('ArrowUp');
      expect(sent().marks.spot).toEqual({ x: 191, y: 209 });
    });

    it('keeps a moved point on the picture', () => {
      const { sent } = show({
        field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
      });
      click(0, 0);
      key('ArrowLeft', true);
      key('ArrowUp');
      expect(sent().marks.spot).toEqual({ x: 0, y: 0 });
    });

    it('takes back one change after the other', () => {
      const { sent } = show({
        field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
      });
      click(100, 100);
      key('ArrowRight');
      fireEvent.click(button('Undo'));
      expect(sent().marks.spot).toEqual({ x: 200, y: 200 });
      fireEvent.click(button('Undo'));
      expect(sent().marks).toEqual(marksOf(6));
      expect(asked()).toContain('centre spot');
      expect(button('Undo').disabled).toBe(true);
    });

    it('says how many are missing', () => {
      show();
      for (let i = 0; i < 4; i++) click(100 * i + 10, 300);
      expect(button('2 more points needed').disabled).toBe(true);
      click(500, 300);
      expect(button('1 more point needed').disabled).toBe(true);
      click(600, 300);
      expect(button('Done').disabled).toBe(false);
    });

    it('moves no point with an update, a new link or another window', () => {
      const { update, sent } = show();
      for (let i = 0; i < 6; i++) click(100 * i + 10, 300);
      const before = sent().marks;

      update(aFieldQuestion({ pictures: ['/panorama.jpg?2'] }));
      expect(screen.getByAltText('The panorama').getAttribute('src')).toBe(
        '/panorama.jpg?1&of=question',
      );
      frame = { width: 700, height: 300 };
      act(() => void window.dispatchEvent(new Event('resize')));

      expect(sent().marks).toEqual(before);
    });
  });

  describe('beginning with what is known', () => {
    it('has the points of the same panorama', () => {
      const { sent } = show({
        field: { ...SIZES, marks: marksOf(7), marks_panorama: 'pano' },
      });
      expect(sent().marks).toEqual(marksOf(7));
    });

    it('has those of the earlier answer', () => {
      const { sent } = show(
        { field: { ...SIZES, marks: {} } },
        aFieldQuestion({
          previous: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
        }),
      );
      expect(sent().marks).toEqual(marksOf(6));
    });

    it('has none of another panorama, but the sizes', () => {
      const other = { ...SIZES, marks: marksOf(6), marks_panorama: 'other' };
      show({ field: other }, aFieldQuestion({ previous: other }));
      expect(button('6 more points needed')).toBeTruthy();
      expect(field('Length').value).toBe('70');
      expect(field('Width').value).toBe('45');
    });
  });

  describe('the sizes', () => {
    const marked = (more = {}) => ({
      field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano', ...more },
    });

    it('are typed in yards and sent in metres', () => {
      const { sent } = show(marked());
      fireEvent.click(screen.getByLabelText('yards'));
      expect(field('Length').value).toBe('76.55');
      expect(sent().length_m).toBe(70); // what was not typed is not rounded

      type('Length', '80');
      expect(sent().length_m).toBeCloseTo(73.152);
      expect(sent().width_m).toBe(45);
    });

    it.each([
      ['Length', '39', /length must be 40 to 120 m/],
      ['Length', '121', /length must be 40 to 120 m/],
      ['Width', '24', /width must be 25 to 80 m/],
      ['Width', '81', /width must be 25 to 80 m/],
      ['Width', '70', /length must be more than the width/],
      ['Width', 'wide', /width must be 25 to 80 m/],
    ])('refuse a %s of %s', (name, value, message) => {
      show(marked());
      type(name, value);
      expect(screen.getByText(message)).toBeTruthy();
      expect(button('Done').disabled).toBe(true);
    });

    it('are needed', () => {
      show({});
      expect(
        screen.getByText("Enter the field's length and width."),
      ).toBeTruthy();
    });

    it('take a comma', () => {
      const { sent } = show(marked());
      type('Length', '70,5');
      expect(sent().length_m).toBe(70.5);
    });

    it('send no boxes that nobody has changed', () => {
      const { sent } = show(marked());
      expect(sent()).not.toHaveProperty('boxes');
      expect(screen.queryByText(/These box sizes/)).toBeNull();
    });

    it('send all six boxes if one has changed', () => {
      const { sent } = show(marked());
      type('Goal width', '5');
      const { boxes } = sent();
      expect(boxes.goal_w).toBe(5);
      expect(boxes.penalty_w).toBeCloseTo(36 * 0.9144);
      expect(boxes.penalty_d).toBeCloseTo(14 * 0.9144);
      expect(boxes.goal_area_w).toBeCloseTo(12 * 0.9144);
      expect(boxes.goal_area_d).toBeCloseTo(5 * 0.9144);
      expect(boxes.circle_r).toBeCloseTo(8 * 0.9144);
    });

    it('show what was given, not rounded', () => {
      show(marked({ width_m: 47.35 }));
      expect(field('Width').value).toBe('47.35');
    });

    it('refuse a box without a size', () => {
      show(marked());
      type('Goal width', '0');
      expect(button('Done').disabled).toBe(true);
      expect(screen.getByText('Enter a size for each box.')).toBeTruthy();
    });

    it('begin with the boxes that were given before', () => {
      show(marked({ boxes: { goal_w: 6 } }));
      expect(field('Goal width').value).toBe('6');
    });

    it('ask to check the boxes of another game than 9v9', () => {
      show({ ...marked(), players_on_field: 7 });
      expect(
        screen.getByText('These box sizes are for 9v9. Check them.'),
      ).toBeTruthy();
      expect(field('Goal width').closest('details')?.open).toBe(true);
    });
  });

  it('takes the size and lines of a saved field, and keeps the points', async () => {
    const venue: FilmVenue = {
      __typename: 'Venue',
      id: 'north',
      name: 'North Park',
      lengthM: 72,
      widthM: 48,
      boxes: null,
      snapLines: ['halfway'],
    };
    const { sent } = show({}, aFieldQuestion(), [venue]);
    for (let i = 0; i < 6; i++) click(100 * i + 10, 300);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use this field' }),
    );
    const answer = sent();
    expect(answer).toMatchObject({
      length_m: 72,
      width_m: 48,
      snap_lines: ['halfway'],
    });
    expect(Object.keys(answer.marks)).toHaveLength(6);
  });

  it('asks which lines are painted', () => {
    const { sent } = show({
      field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
    });
    expect(sent().snap_lines).toEqual(['touchlines', 'goal_lines', 'halfway']);
    fireEvent.click(screen.getByLabelText('American football yard lines'));
    fireEvent.click(screen.getByLabelText('Halfway line'));
    expect(sent().snap_lines).toEqual([
      'touchlines',
      'goal_lines',
      'football_yards',
    ]);
  });

  it('asks for a bigger screen', () => {
    isNarrow = true;
    show();
    expect(
      screen.getByText(
        'Marking the field needs a bigger screen. Open this page on a laptop.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('keeps the points when the window is made narrow', () => {
    const { sent } = show();
    for (let i = 0; i < 6; i++) click(100 * i + 10, 300);
    const before = sent().marks;
    expect(Object.keys(before)).toHaveLength(6);

    isNarrow = true;
    act(() => onWidth());
    expect(sent().marks).toEqual(before);
  });

  it('comes back with its message, picture and points if it did not fit', async () => {
    const asking = (question: FilmQuestion) =>
      aRun({
        state: 'NEEDS_INPUT',
        steps: [aStep('field', { state: 'NEEDS_INPUT', question })],
      });
    const run = asking(aFieldQuestion());
    const video = aVideo({
      runs: [
        {
          __typename: 'Run',
          id: 'run',
          state: 'NEEDS_INPUT',
          createdAt: run.createdAt,
        },
      ],
    });
    let document: object = {};
    const api = fakeFilmApi({
      FilmPage: () => aPage({ videos: [video] }),
      FilmRun: () => ({ run }),
      FilmVideo: () => ({
        video: {
          ...video,
          settings: { __typename: 'VideoSettings', version: 2, document },
        },
      }),
    });
    api.render(<FilmPage gameId="game" userId="user" />);
    await screen.findByAltText('The panorama');
    expect(button('6 more points needed')).toBeTruthy();

    document = {
      field: { ...SIZES, marks: marksOf(6), marks_panorama: 'pano' },
    };
    await api.update(
      asking(
        aFieldQuestion({
          id: 'next',
          message: 'The mark that fits worst is "c_fl", 2 degrees off',
          pictures: ['/check.jpg?1'],
        }),
      ),
    );

    await waitFor(() =>
      expect(screen.queryByAltText('The panorama')?.getAttribute('src')).toBe(
        '/check.jpg?1&of=next',
      ),
    );
    expect(
      screen.getByText(
        'The mark that fits worst is the far left corner (3), 2 degrees off',
      ),
    ).toBeTruthy();
    expect(button('Done').disabled).toBe(false);
  });
});
