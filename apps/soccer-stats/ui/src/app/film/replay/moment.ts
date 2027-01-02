/** What Replay knows of a game, in metres from the centre spot: +x right, +y away from the camera. */
export type Side = 'us' | 'them';
export type Place = { x: number; y: number };

export interface Person extends Place {
  trackId: number;
  role: Side | 'official' | 'unknown';
  isKeeper: boolean;
  /** Null if it was never read. */
  number: number | null;
  /** In metres a second. */
  speed: Place;
}

/** A player that the camera no longer shows, where they were last. */
export interface LastSeen extends Place {
  trackId: number;
  role: Side;
  isKeeper: boolean;
  secondsAgo: number;
}

/** One frame of the film. */
export interface Moment {
  frame: number;
  /** In seconds of the film. */
  time: number;
  people: Person[];
  lastSeen: LastSeen[];
  ball: Place | null;
  /**
   * From metres to pixels of a picture of 1920×1080: 3×3, row by row. Null
   * where the camera's place isn't known.
   */
  toFilm: number[] | null;
}

export interface FieldSize {
  halfLength: number;
  halfWidth: number;
  circleRadius: number;
  penaltyWidth: number;
  penaltyDepth: number;
  goalWidth: number;
  goalAreaWidth: number;
  goalAreaDepth: number;
}

export type Colour = Side | 'usKeeper' | 'themKeeper' | 'official' | 'unknown';

/** What holds for the whole game. */
export interface GameInfo {
  /** Tells this making of the files from another. */
  made: string;
  fps: number;
  frames: number;
  windowFrames: number;
  windows: number;
  field: FieldSize;
  teams: Record<Side, string>;
  colours: Record<Colour, string>;
  /** The end that a side attacks: 1 is right. */
  attack: Record<Side, [time: number, end: 1 | -1][]>;
}

export const isPlayer = (person: Person): person is Person & { role: Side } =>
  person.role === 'us' || person.role === 'them';

export const otherSide = (side: Side): Side => (side === 'us' ? 'them' : 'us');

export const colourOf = ({
  role,
  isKeeper,
}: Pick<Person, 'role' | 'isKeeper'>): Colour =>
  isKeeper && (role === 'us' || role === 'them') ? `${role}Keeper` : role;
