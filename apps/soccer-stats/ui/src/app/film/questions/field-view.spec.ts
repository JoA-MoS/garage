import { describe, expect, it } from 'vitest';

import { clampView, drag, toPicture, toScreen, zoomAt } from './field-view';
import type { Limits, View } from './field-view';

const limits: Limits = {
  picture: { width: 6000, height: 1500 },
  frame: { width: 1200, height: 600 },
};
const whole = clampView({ scale: 0, x: 0, y: 0 }, limits);
const close = (view: View) => zoomAt(view, { x: 700, y: 300 }, 1e9, limits);

describe('the view of a picture', () => {
  it('shows all of it at first, in the middle', () => {
    expect(whole).toEqual({ scale: 0.2, x: 0, y: 150 });
  });

  it.each([1, 1.7, 9, 40])('finds a point again at zoom %f', (factor) => {
    const view = zoomAt(whole, { x: 333, y: 222 }, factor, limits);
    const point = { x: 1234.5, y: 678.9 };
    const again = toPicture(view, toScreen(view, point));
    expect(Math.abs(again.x - point.x)).toBeLessThan(0.01);
    expect(Math.abs(again.y - point.y)).toBeLessThan(0.01);
  });

  it('keeps what is under the pointer in place', () => {
    const pointer = { x: 700, y: 310 };
    let view = zoomAt(whole, pointer, 4, limits);
    const under = toPicture(view, pointer);
    for (const factor of [1.3, 1.3, 0.8]) {
      view = zoomAt(view, pointer, factor, limits);
      expect(toPicture(view, pointer).x).toBeCloseTo(under.x);
      expect(toPicture(view, pointer).y).toBeCloseTo(under.y);
    }
  });

  it('ends at 8 times the size of the picture, and at all of it', () => {
    expect(close(whole).scale).toBe(8);
    expect(zoomAt(close(whole), { x: 1, y: 1 }, 1e-9, limits)).toEqual(whole);
  });

  it('does not go past the edges', () => {
    const view = close(whole);
    const first = drag(view, { x: 1e6, y: 1e6 }, limits);
    expect(toPicture(first, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    const last = drag(view, { x: -1e6, y: -1e6 }, limits);
    expect(toPicture(last, { x: 1200, y: 600 })).toEqual({ x: 6000, y: 1500 });
  });

  it('follows a drag', () => {
    const view = close(whole);
    const moved = drag(view, { x: -30, y: 20 }, limits);
    expect(moved).toEqual({ scale: 8, x: view.x - 30, y: view.y + 20 });
  });

  it('may show a small picture larger than it is', () => {
    const small = { ...limits, picture: { width: 100, height: 50 } };
    expect(clampView({ scale: 0, x: 0, y: 0 }, small).scale).toBe(8);
  });
});
