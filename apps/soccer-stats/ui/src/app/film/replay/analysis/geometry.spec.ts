import { aGame, aMoment } from '../testing/a-moment';

import { attackedEnd, isInPicture, toFilm } from './geometry';

describe('geometry', () => {
  it('finds a place on the film', () => {
    expect(toFilm(aMoment(), { x: 10, y: 5 })).toEqual({ x: 1160, y: 440 });
    expect(toFilm(aMoment({ toFilm: null }), { x: 0, y: 0 })).toBeNull();
  });

  it('has no place for what is behind the camera', () => {
    // The camera stands at y = -30 and looks along y
    const moment = aMoment({ toFilm: [20, 960, 0, 0, 540, 0, 0, 1, 30] });
    expect(toFilm(moment, { x: 0, y: -29 })).not.toBeNull();
    expect(toFilm(moment, { x: 0, y: -30 })).toBeNull();
    expect(toFilm(moment, { x: 0, y: -31 })).toBeNull();
  });

  it('knows what the picture shows', () => {
    // 1920 × 1080 at 20 pixels a metre: 48 m to each side, 27 m up and down
    expect(isInPicture(aMoment(), { x: 48, y: 27 })).toBe(true);
    expect(isInPicture(aMoment(), { x: 48.1, y: 0 })).toBe(false);
    expect(isInPicture(aMoment(), { x: 0, y: -27.1 })).toBe(false);
  });

  it('turns the attack around with the worker’s times', () => {
    const game = aGame(); // [0, 1], [1800, -1]: the middle between is 960
    expect(attackedEnd(game, 'us', 0)).toBe(1);
    expect(attackedEnd(game, 'us', 959)).toBe(1);
    expect(attackedEnd(game, 'us', 961)).toBe(-1);
    expect(attackedEnd(game, 'them', 5000)).toBe(1);
    const unknown = aGame({ attack: { us: [], them: [] } });
    expect(attackedEnd(unknown, 'us', 0)).toBeNull();
  });
});
