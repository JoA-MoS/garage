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

  it('draws space in the teams’ colours, and nothing where it is even', () => {
    const us = new Float32Array([1, 1, 0.5, 0]);
    const space = draw({ kind: 'space', space: { columns: 4, rows: 1, us } });
    expect(did(space, 'fill').map(({ fillStyle }) => fillStyle)).toEqual([
      aGame().colours.us,
      aGame().colours.them,
    ]);
  });

  it('writes numbers so that they can be read', () => {
    expect(textOn('rgb(250, 250, 250)')).toBe('black');
    expect(textOn('rgb(20, 20, 90)')).toBe('white');
  });
});
