import { passingLanes } from './analysis/lanes';
import { ballOwner } from './analysis/ball-owner';
import { aGame, aLastSeen, aMoment, aPerson } from './testing/a-moment';
import { beginWhatIf, describePasses, movePiece, putBack } from './what-if';

const game = aGame();
const moment = aMoment({
  people: [
    aPerson({ trackId: 1, x: 0, speed: { x: 3, y: 1 } }),
    aPerson({ trackId: 2, x: 20, number: 10 }),
    aPerson({ trackId: 3, x: 10, y: 15, role: 'them' }),
  ],
  lastSeen: [aLastSeen({ trackId: 4, x: -30, isKeeper: true })],
  ball: { x: 1, y: 0.5 },
});
const personIn = (whatIf: ReturnType<typeof beginWhatIf>, trackId: number) =>
  whatIf.now.people.find((one) => one.trackId === trackId);

describe('What if', () => {
  it('moves a copy, who then stands still', () => {
    const before = structuredClone(moment);
    const moved = movePiece(beginWhatIf(moment), 2, { x: 5, y: 6 }, game);

    expect(personIn(moved, 2)).toMatchObject({
      x: 5,
      y: 6,
      speed: { x: 0, y: 0 },
    });
    expect([...moved.moved]).toEqual([2]);
    expect(moved.now.ball).toEqual(moment.ball);
    expect(moved.start).toEqual(before);
    expect(moment).toEqual(before);
    expect(putBack(moved)).toEqual(beginWhatIf(moment));
  });

  it('takes the ball along with who has it', () => {
    const moved = movePiece(beginWhatIf(moment), 1, { x: -5, y: 2 }, game);
    expect(moved.now.ball).toEqual({ x: -4, y: 2.5 });
  });

  it('moves the ball alone', () => {
    const moved = movePiece(beginWhatIf(moment), 'ball', { x: 20, y: 1 }, game);
    expect(moved.now.ball).toEqual({ x: 20, y: 1 });
    expect(moved.now.people).toEqual(moment.people);
    expect(ballOwner(moved.now, null)?.trackId).toBe(2);
  });

  it('holds all within 3 m of the field', () => {
    const start = beginWhatIf(moment);
    expect(personIn(movePiece(start, 2, { x: 99, y: -99 }, game), 2)).toMatchObject(
      { x: 38, y: -28 },
    ); // prettier-ignore
    expect(movePiece(start, 'ball', { x: -99, y: 99 }, game).now.ball).toEqual({
      x: -38,
      y: 28,
    });
  });

  it('counts a last-seen player as seen once moved', () => {
    const moved = movePiece(beginWhatIf(moment), 4, { x: 9, y: 0 }, game);
    expect(moved.now.lastSeen).toEqual([]);
    expect(personIn(moved, 4)).toMatchObject({
      x: 9,
      role: 'them',
      isKeeper: true,
      number: null,
    });
    expect(personIn(movePiece(moved, 4, { x: 8, y: 0 }, game), 4)?.x).toBe(8);
  });

  it('starts with a ball in the middle if none was found', () => {
    expect(beginWhatIf({ ...moment, ball: null }).now.ball).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('leaves the ball with who had it, until another is clearly nearer', () => {
    const people = [
      aPerson({ trackId: 1, x: 0 }),
      aPerson({ trackId: 2, x: 20, number: 10 }),
      aPerson({ trackId: 3, x: 1.7, role: 'them' }),
    ];
    const pressed = aMoment({ people, ball: { x: 1.2, y: 0 } });
    expect(beginWhatIf(pressed).owner).toBe(3);
    const start = beginWhatIf(pressed, 1);
    expect(start.owner).toBe(1);

    const nearer = movePiece(start, 3, { x: 1.2, y: 0.1 }, game);
    expect(nearer.owner).toBe(3);
    expect(putBack(nearer)).toEqual(start);
    // Who has it takes it along, though another stands nearer to it
    const moved = movePiece(start, 1, { x: 0, y: -5 }, game);
    expect(moved.now.ball).toEqual({ x: 1.2, y: -5 });
    expect(moved.owner).toBe(1);
  });

  it('changes what is open', () => {
    const isOpen = ({ now }: ReturnType<typeof beginWhatIf>) => {
      const owner = ballOwner(now, null);
      return owner && passingLanes(now, owner, game.field)[0].isOpen;
    };
    const start = beginWhatIf(moment);
    expect(isOpen(start)).toBe(true);
    expect(describePasses(start, game)).toBe('1 pass is open: to 10.');
    const blocked = movePiece(start, 3, { x: 10, y: 1 }, game);
    expect(isOpen(blocked)).toBe(false);
    expect(describePasses(blocked, game)).toBe('No pass is open.');
  });

  it('says how many passes are open, and to whom', () => {
    const people = [
      aPerson({ x: 0 }),
      aPerson({ x: 10, number: 12 }),
      aPerson({ y: 10, number: 7 }),
      aPerson({ y: -10 }),
    ];
    const ball = { x: 0, y: 0 };
    expect(describePasses(beginWhatIf(aMoment({ people, ball })), game)).toBe(
      '3 passes are open: to 7, 12 and 1 without a number.',
    );
    expect(
      describePasses(
        beginWhatIf(aMoment({ people, ball: { x: 30, y: 20 } })),
        game,
      ),
    ).toBe('Nobody has the ball.');
  });
});
