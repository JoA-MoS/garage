import type { Moment, Person, Place } from '../moment';
import { aGame, aLastSeen, aMoment, aPerson } from '../testing/a-moment';

import { offsideLine } from './offside';

const none = () => null;
const theirs = (x: number, changes: Partial<Person> = {}) =>
  aPerson({ role: 'them', x, y: x / 2, ...changes });
/** We have the ball and attack to the right. */
const attack = (x: number, ...others: Person[]) => ({
  ball: { x, y: 0 } as Place,
  people: [aPerson({ x, y: 0 }), ...others],
});
const KEEPER = theirs(34, { isKeeper: true });
const line = (moment: Partial<Moment>, earlier = none as () => Moment | null) =>
  offsideLine(aMoment(moment), aGame(), earlier);
/** Shows only what is right of x = 10. */
const ZOOMED = [20, 0, -200, 0, -20, 540, 0, 0, 1];

describe('the offside line', () => {
  it('is level with the second-last defender', () => {
    const moment = attack(5, KEEPER, theirs(20), theirs(15));
    expect(line(moment)).toEqual({ x: 20, by: 'defender', isSure: true });
  });

  it('is the same the other way around', () => {
    const people = [
      aPerson({ role: 'them', x: -5, y: 0 }),
      aPerson({ x: -34, y: 1, isKeeper: true }),
      aPerson({ x: -20, y: 2 }),
      aPerson({ x: -15, y: 3 }),
    ];
    expect(line({ ball: { x: -5, y: 0 }, people })?.x).toBe(-20);
  });

  it('is at the ball or the halfway line if that is further forward', () => {
    const others = [KEEPER, theirs(20), theirs(15)];
    expect(line(attack(25, ...others))).toEqual({
      x: 25,
      by: 'ball',
      isSure: true,
    });
    const high = [theirs(-3), theirs(-4), theirs(-8)];
    expect(line(attack(-10, ...high, theirs(-2, { isKeeper: true })))).toEqual({
      x: 0,
      by: 'halfway',
      isSure: true,
    });
  });

  it('needs three defenders, and counts none beside the field', () => {
    expect(line(attack(5, KEEPER, theirs(20)))).toBeNull();
    const beside = (y: number) =>
      line(attack(5, KEEPER, theirs(20), theirs(30, { y })))?.x;
    expect(beside(26.5)).toBe(30);
    expect(beside(26.6)).toBeUndefined();
  });

  it('is for the team that had the ball last, up to 90 frames ago', () => {
    // Theirs are at the left, so without that they would be the attackers
    const now = aMoment({
      people: [
        ...[KEEPER, theirs(20), theirs(15), theirs(-20), theirs(-21)],
        ...[-22, -23, -24, -25, -26].map((x) => aPerson({ x })),
      ],
    });
    const before = aMoment(attack(5));
    const since = (frames: number) =>
      offsideLine(now, aGame(), (back) => (back === frames ? before : null));
    expect(since(90)?.x).toBe(20);
    expect(since(91)?.x).not.toBe(20);
  });

  it('else is for the team whose end the play is at', () => {
    const { people } = attack(5, KEEPER, theirs(20), theirs(15));
    expect(line({ people })?.x).toBe(20);
  });

  it('remembers a defender who is hidden for a moment', () => {
    const hidden = theirs(25);
    const before = aMoment({ people: [hidden] });
    const moment = attack(5, KEEPER, theirs(20), theirs(15));
    const since = (frames: number) =>
      offsideLine(aMoment(moment), aGame(), (back) =>
        back === frames ? before : null,
      );
    expect(since(15)).toEqual({ x: 25, by: 'defender', isSure: false });
    expect(since(16)?.x).toBe(20);
  });

  it('counts defenders off camera, but is not sure of them', () => {
    const moment = attack(5, KEEPER, theirs(20), theirs(15));
    const lastSeen = [aLastSeen({ x: 28, y: -10 })];
    expect(line({ ...moment, lastSeen })).toMatchObject({
      x: 28,
      isSure: false,
    });
    // The same player, seen again under another track
    const twice = [aLastSeen({ x: 20.5, y: 10.5 })];
    expect(line({ ...moment, lastSeen: twice })?.x).toBe(20);
  });

  it('is not sure if the keeper is not known where the goal is seen', () => {
    const moment = attack(5, theirs(30), theirs(20), theirs(15));
    expect(line(moment)).toEqual({ x: 20, by: 'defender', isSure: false });
  });

  it('puts an unknown keeper on a goal line that is not seen', () => {
    const toFilm = [20, 0, 300, 0, -20, 540, 0, 0, 1]; // up to x = 81
    const away = [20, 0, 1400, 0, -20, 540, 0, 0, 1]; // up to x = 26
    const people = [theirs(20), theirs(15)];
    expect(line({ ...attack(5, ...people), toFilm })).toBeNull();
    expect(line({ ...attack(5, ...people), toFilm: away })?.x).toBe(20);
  });

  it('is not sure if a quarter of the ground behind it is not seen', () => {
    const moment = attack(5, KEEPER, theirs(20), theirs(15));
    expect(line({ ...moment, toFilm: ZOOMED })?.isSure).toBe(true);
    // Up to x = 29: 3 of 7 columns behind the line are missing
    const cut = [20, 0, 1340, 0, -20, 540, 0, 0, 1];
    expect(line({ ...moment, toFilm: cut })?.isSure).toBe(false);
    expect(line({ ...moment, toFilm: null })?.isSure).toBe(false);
  });

  it('is not known without the direction of attack', () => {
    const moment = aMoment(attack(5, KEEPER, theirs(20), theirs(15)));
    const game = aGame({ attack: { us: [], them: [] } });
    expect(offsideLine(moment, game, none)).toBeNull();
    expect(line({})).toBeNull();
  });
});
