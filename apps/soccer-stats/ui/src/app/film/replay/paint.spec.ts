import type { Shape } from './analysis/shapes';
import { paint, textOn } from './paint';
import type { View } from './paint';
import { fakeCanvas } from './testing/fake-canvas';
import { aGame } from './testing/a-moment';

describe('painting shapes', () => {
  let canvas: ReturnType<typeof fakeCanvas>;
  beforeEach(() => {
    canvas = fakeCanvas();
    document.body.innerHTML = '<canvas data-testid="film-overlay"></canvas>';
  });
  afterEach(() => canvas.remove());

  const draw = (shape: Shape, changes: Partial<View> = {}) => {
    const context = document.querySelector('canvas')?.getContext('2d');
    if (!context) throw new Error('none');
    context.clearRect(0, 0, 1, 1);
    paint(context, [shape], {
      on: 'film',
      toScreen: (place) => place,
      toField: ({ x, y }) => ({ x: x / 50 - 2, y: 0.5 - y / 50 }),
      size: { width: 200, height: 50 },
      textSize: 10,
      game: aGame(),
      ...changes,
    });
    return canvas.on('film-overlay');
  };
  const points = [
    { x: 0, y: 0 },
    { x: 9, y: 0 },
    { x: 9, y: 9 },
  ];
  const did = (strokes: ReturnType<typeof draw>, name: string) =>
    strokes.filter((stroke) => stroke.did === name);

  it('tells a blocked lane from an open one by its edge', () => {
    const edge = (tone: 'open' | 'blocked') =>
      did(draw({ kind: 'area', points, tone, isLane: true }), 'stroke')[0].dash;
    expect(edge('open')).toEqual([]);
    expect(edge('blocked')).not.toEqual([]);
  });

  it('dashes an offside line that is not sure', () => {
    const line = (isSure: boolean) =>
      did(
        draw({ kind: 'line', points: points.slice(0, 2), isSure }),
        'stroke',
      )[0].dash;
    expect(line(true)).toEqual([]);
    expect(line(false)).not.toEqual([]);
  });

  it('leaves out an area with a corner behind the camera', () => {
    const toScreen: View['toScreen'] = (place) => (place.x > 5 ? null : place);
    const area = draw(
      { kind: 'area', points, tone: 'open', isLane: true },
      { toScreen },
    );
    expect(did(area, 'fill')).toEqual([]);
  });

  it('draws the part of a line that can be seen', () => {
    const toScreen: View['toScreen'] = (place) => (place.x > 5 ? null : place);
    const line = draw(
      { kind: 'line', points: points.slice(0, 2), isSure: true },
      { toScreen },
    );
    const last = did(line, 'lineTo').at(-1)?.args[0];
    expect(last).toBeGreaterThan(3);
    expect(last).toBeLessThanOrEqual(5);
  });

  describe('space', () => {
    // 4 × 1 m: ours on the left, and theirs on the right
    const us = new Float32Array([1, 1, 0, 0]);
    const spread = (changes: Partial<View> = {}) => {
      draw({ kind: 'space', space: { columns: 4, rows: 1, us } }, changes);
      const picture = canvas.pictureOn('film-overlay');
      if (!picture) throw new Error('There is no picture');
      return picture;
    };
    const rgb = (colour: string) => (colour.match(/\d+/g) ?? []).map(Number);

    it('has the teams’ colours, and goes from one to the other smoothly', () => {
      const at = spread();
      const { us: ours, them: theirs } = aGame().colours;
      expect(at(0.05, 0.5).slice(0, 3)).toEqual(rgb(ours));
      expect(at(0.95, 0.5).slice(0, 3)).toEqual(rgb(theirs));
      const between = Array.from(
        { length: 9 },
        (_, i) => at(0.4 + i / 40, 0.5)[0],
      );
      expect(new Set(between).size).toBe(9);
      const sorted = [...between].sort((a, b) => a - b);
      expect([sorted, sorted.reverse()]).toContainEqual(between);
    });

    it('is as strong everywhere, and lets more of the film through', () => {
      const film = spread();
      const strength = film(0.05, 0.5)[3];
      expect(film(0.5, 0.5)[3]).toBe(strength);
      expect(spread({ on: 'map' })(0.05, 0.5)[3]).toBeGreaterThan(strength);
    });

    it('ends at the lines of the field, and at the horizon', () => {
      const at = spread({
        toField: ({ x }) => (x < 50 ? null : { x: x / 25 - 2, y: 0 }),
        size: { width: 200, height: 20 },
      });
      expect(at(0.1, 0.5)[3]).toBe(0); // no ground there
      expect(at(0.3, 0.5)[3]).toBeGreaterThan(0);
      expect(at(0.9, 0.5)[3]).toBe(0); // beyond the field
    });
  });

  it('writes numbers so that they can be read', () => {
    expect(textOn('rgb(250, 250, 250)')).toBe('black');
    expect(textOn('rgb(20, 20, 90)')).toBe('white');
  });
});
