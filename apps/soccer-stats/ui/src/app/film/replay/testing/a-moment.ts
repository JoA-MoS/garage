import type { GameInfo, LastSeen, Moment, Person } from '../moment';
import type { InfoFile, WindowFile } from '../read-tracking';

let lastId = 1000;

export const aPerson = (changes: Partial<Person> = {}): Person => ({
  trackId: ++lastId,
  role: 'us',
  isKeeper: false,
  number: null,
  x: 0,
  y: 0,
  speed: { x: 0, y: 0 },
  ...changes,
});

export const aLastSeen = (changes: Partial<LastSeen> = {}): LastSeen => ({
  trackId: ++lastId,
  role: 'them',
  isKeeper: false,
  x: 0,
  y: 0,
  secondsAgo: 1,
  ...changes,
});

/** From straight above: 20 pixels a metre, and the centre spot in the middle. */
export const FROM_ABOVE = [20, 0, 960, 0, -20, 540, 0, 0, 1];

export const aMoment = (changes: Partial<Moment> = {}): Moment => ({
  frame: 0,
  time: 0,
  people: [],
  lastSeen: [],
  ball: null,
  toFilm: FROM_ABOVE,
  ...changes,
});

/** On a field of 70 × 50 m. We attack to the right until minute 30. */
export const aGame = (changes: Partial<GameInfo> = {}): GameInfo => ({
  made: 'first',
  fps: 30,
  frames: 9000,
  windowFrames: 900,
  windows: 10,
  field: {
    halfLength: 35,
    halfWidth: 25,
    circleRadius: 7,
    penaltyWidth: 30,
    penaltyDepth: 12,
    goalWidth: 6,
    goalAreaWidth: 14,
    goalAreaDepth: 4.5,
  },
  teams: { us: 'Zebras', them: 'Yaks' },
  colours: {
    us: 'rgb(200, 30, 30)',
    them: 'rgb(30, 30, 200)',
    usKeeper: 'rgb(30, 200, 30)',
    themKeeper: 'rgb(200, 200, 30)',
    official: 'rgb(20, 20, 20)',
    unknown: 'rgb(128, 128, 128)',
  },
  attack: {
    us: [
      [0, 1],
      [1800, -1],
    ],
    them: [
      [0, -1],
      [1800, 1],
    ],
  },
  ...changes,
});

export const anInfoFile = (changes: Partial<InfoFile> = {}): InfoFile => ({
  made: 'first',
  fps: 30,
  n: 9000,
  window_s: 30,
  windows: 10,
  field: {
    HX: 35,
    HY: 25,
    CIRCLE_R: 7,
    PEN_W: 30,
    PEN_D: 12,
    GOAL_W: 6,
    GA_W: 14,
    GA_D: 4.5,
  },
  teams: { us: 'Zebras', them: 'Yaks' },
  colors_rgb: {
    us: [200, 30, 30],
    them: [30, 30, 200],
    us_gk: [30, 200, 30],
    them_gk: [200, 200, 30],
    official: [20, 20, 20],
    unknown: [128, 128, 128],
  },
  attack: {
    us: [[0, 1]],
    them: [[0, -1]],
  },
  ...changes,
});

/** Everybody in it stands at x = the window's index, so it shows which it is. */
export const aWindowFile = (index: number, made = 'first'): WindowFile => ({
  made,
  index,
  frames: Array.from({ length: 900 }, () => ({
    p: [[index, 1, 0, 7, 3, 0, 0, 7]],
    b: null,
    g: [],
    H: FROM_ABOVE,
  })),
});
