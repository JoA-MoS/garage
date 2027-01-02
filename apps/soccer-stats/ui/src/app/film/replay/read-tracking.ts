import type { GameInfo, LastSeen, Moment, Person, Side } from './moment';

/** `replay.json`, as the worker's `replay_data.game_info` writes it. */
export interface InfoFile {
  made: string;
  fps: number;
  n: number;
  window_s: number;
  windows: number;
  field: Record<
    'HX' | 'HY' | 'CIRCLE_R' | 'PEN_W' | 'PEN_D' | 'GOAL_W' | 'GA_W' | 'GA_D',
    number
  >;
  teams: Record<Side, string>;
  colors_rgb: Record<
    'us' | 'them' | 'us_gk' | 'them_gk' | 'official' | 'unknown',
    number[]
  >;
  attack: Record<Side, [number, number][]>;
}

/** `window-0000.json.gz`. The frames are described in `replay_data.py`. */
export interface WindowFile {
  made: string;
  index: number;
  frames: {
    p: number[][];
    b: number[] | null;
    g: number[][];
    H: number[] | null;
  }[];
}

/** By the codes of `replay_data.CODES`. */
const ROLES: Pick<Person, 'role' | 'isKeeper'>[] = [
  { role: 'us', isKeeper: false },
  { role: 'them', isKeeper: false },
  { role: 'us', isKeeper: true },
  { role: 'them', isKeeper: true },
  { role: 'official', isKeeper: false },
  { role: 'unknown', isKeeper: false },
];

export function readInfo(file: InfoFile): GameInfo {
  const { field, colors_rgb: colours } = file;
  const css = (rgb: number[]) => `rgb(${rgb.join(', ')})`;
  return {
    made: file.made,
    fps: file.fps,
    frames: file.n,
    windowFrames: file.window_s * file.fps,
    windows: file.windows,
    field: {
      halfLength: field.HX,
      halfWidth: field.HY,
      circleRadius: field.CIRCLE_R,
      penaltyWidth: field.PEN_W,
      penaltyDepth: field.PEN_D,
      goalWidth: field.GOAL_W,
      goalAreaWidth: field.GA_W,
      goalAreaDepth: field.GA_D,
    },
    teams: file.teams,
    colours: {
      us: css(colours.us),
      them: css(colours.them),
      usKeeper: css(colours.us_gk),
      themKeeper: css(colours.them_gk),
      official: css(colours.official),
      unknown: css(colours.unknown),
    },
    attack: file.attack as GameInfo['attack'],
  };
}

export function readWindow(file: WindowFile, info: GameInfo): Moment[] {
  const first = file.index * info.windowFrames;
  return file.frames.map(({ p, b, g, H }, i) => ({
    frame: first + i,
    time: (first + i) / info.fps,
    people: p.map(([x, y, code, number, trackId, vx, vy]) => ({
      ...ROLES[code],
      x,
      y,
      trackId,
      number: number || null,
      speed: { x: vx, y: vy },
    })),
    lastSeen: g.map(
      ([x, y, code, secondsAgo, trackId]) =>
        ({ ...ROLES[code], x, y, secondsAgo, trackId }) as LastSeen,
    ),
    ball: b && { x: b[0], y: b[1] },
    toFilm: H,
  }));
}
