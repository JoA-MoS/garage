import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';

import { distance } from './analysis/geometry';
import type { Shape } from './analysis/shapes';
import { colourOf } from './moment';
import type {
  FieldSize,
  GameInfo,
  LastSeen,
  Moment,
  Person,
  Place,
  Side,
} from './moment';
import { paint, paintMoved, textOn } from './paint';
import type { View } from './paint';
import { useCanvas } from './use-canvas';
import type { Piece } from './what-if';

export interface WhatIfControls {
  moved: ReadonlySet<Piece>;
  /** The last one picked up, which lies on top. */
  picked: Piece | null;
  onPick: (piece: Piece) => void;
  /** Where it is now, while it is being dragged. */
  onDrag: (piece: Piece, to: Place) => void;
  /** It was let go. */
  onDrop: () => void;
  onStep: (piece: Piece, by: Place) => void;
}

/** Around the field, in metres. */
const MARGIN = 4;
/** From the middle of a dot, in pixels. */
const TOUCH = 22;
const ARROWS: Record<string, Place> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
};
const STEP_M = 0.5;
const LONG_STEP_M = 2;

/** The field from above, with everybody on it at one moment. */
export function FieldMap({
  moment,
  shapes,
  game,
  spaceColours,
  whatIf,
  onTouchPerson,
  children,
}: {
  moment: Moment | null;
  shapes: Shape[];
  game: GameInfo | null;
  spaceColours: Record<Side, string>;
  whatIf?: WhatIfControls;
  /** Somebody or the ball was touched, and What if isn't on. */
  onTouchPerson?: () => void;
  /** Written over the map. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ piece: Piece; from: Place } | null>(null);
  const size = sizeOf(game?.field);

  const canvas = useCanvas((context, { width }) => {
    const scale = width / size.width;
    context.fillStyle = 'rgb(58, 110, 52)';
    context.fillRect(0, 0, width, size.height * scale);
    if (!game) return;
    const toScreen = ({ x, y }: Place) => ({
      x: (x + size.width / 2) * scale,
      y: (size.height / 2 - y) * scale,
    });
    const dot = Math.max(5, 1.25 * scale);
    const view: View = {
      on: 'map',
      game,
      spaceColours,
      toScreen,
      toField: ({ x, y }) => ({
        x: x / scale - size.width / 2,
        y: size.height / 2 - y / scale,
      }),
      size: { width, height: size.height * scale },
      textSize: dot * 1.25,
    };
    const isBelow = ({ kind }: Shape) => kind === 'space';
    const isAbove = ({ kind }: Shape) => kind === 'number';
    if (moment) paint(context, shapes.filter(isBelow), view);
    drawField(context, game.field, toScreen, scale);
    if (!moment) return;
    paint(
      context,
      shapes.filter((shape) => !isBelow(shape) && !isAbove(shape)),
      view,
    );
    for (const one of moment.lastSeen) {
      // The longer ago, the fainter
      context.globalAlpha = Math.max(0.4, 1 - one.secondsAgo / 60);
      ring(context, toScreen(one), dot, game.colours[colourOf(one)]);
    }
    context.globalAlpha = 1;
    for (const one of moment.people) {
      disc(context, toScreen(one), dot, game.colours[colourOf(one)]);
      if (whatIf?.moved.has(one.trackId)) paintMoved(context, one, view);
    }
    paint(context, shapes.filter(isAbove), view);
    if (moment.ball) {
      disc(context, toScreen(moment.ball), dot * 0.6, 'rgb(255, 255, 255)');
    }
  });

  const placeOf = ({ clientX, clientY }: PointerEvent): Place => {
    const { left, top, width } = (
      box.current as HTMLDivElement
    ).getBoundingClientRect();
    const scale = width / size.width;
    return {
      x: (clientX - left) / scale - size.width / 2,
      y: size.height / 2 - (clientY - top) / scale,
    };
  };
  /** The nearest in reach. At the same spot, the one picked up last. */
  const pieceAt = (place: Place): Piece | null => {
    if (!moment) return null;
    const scale =
      (box.current?.getBoundingClientRect().width ?? 0) / size.width;
    const near = piecesOf(moment)
      .map(({ piece, at }) => ({ piece, away: distance(at, place) }))
      .filter(({ away }) => away * scale <= TOUCH)
      .sort(
        (a, b) =>
          a.away - b.away ||
          Number(b.piece === whatIf?.picked) -
            Number(a.piece === whatIf?.picked),
      );
    return near[0]?.piece ?? null;
  };

  const down = (event: PointerEvent) => {
    if (!whatIf || !moment || event.button !== 0) return;
    const place = placeOf(event);
    const piece = pieceAt(place);
    if (piece === null) return;
    const at = piecesOf(moment).find((one) => one.piece === piece)?.at ?? place;
    // Where it was taken hold of stays under the finger
    drag.current = {
      piece,
      from: { x: place.x - at.x, y: place.y - at.y },
    };
    box.current?.setPointerCapture?.(event.pointerId);
    box.current?.querySelector<HTMLElement>(`[data-piece="${piece}"]`)?.focus();
    whatIf.onPick(piece);
  };
  const move = (event: PointerEvent) => {
    if (!drag.current) return;
    const { piece, from } = drag.current;
    const place = placeOf(event);
    whatIf?.onDrag(piece, { x: place.x - from.x, y: place.y - from.y });
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    whatIf?.onDrop();
  };
  const press = (event: KeyboardEvent, piece: Piece) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault(); // neither the page nor the film moves
    const length = event.shiftKey ? LONG_STEP_M : STEP_M;
    whatIf?.onStep(piece, { x: way.x * length, y: way.y * length });
  };

  return (
    <div
      ref={box}
      role="group"
      aria-label="Map of the field"
      className={`relative w-full select-none overflow-hidden rounded-md ${
        whatIf ? 'cursor-grab touch-none' : ''
      }`}
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      // The browser would focus the handle that lies on top
      onMouseDown={(event) => whatIf && event.preventDefault()}
      onClick={(event) => {
        if (whatIf || !onTouchPerson) return;
        const place = placeOf(event as unknown as PointerEvent);
        if (pieceAt(place) !== null) onTouchPerson();
      }}
    >
      <canvas
        ref={canvas}
        aria-hidden
        data-testid="field-map"
        className="absolute inset-0 h-full w-full"
      />
      {whatIf &&
        moment &&
        piecesOf(moment).map(({ piece, at, name }) => (
          <button
            key={piece}
            type="button"
            data-piece={piece}
            aria-label={name}
            className="absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            style={{
              left: `${(100 * (at.x + size.width / 2)) / size.width}%`,
              top: `${(100 * (size.height / 2 - at.y)) / size.height}%`,
            }}
            onKeyDown={(event) => press(event, piece)}
          />
        ))}
      {children}
    </div>
  );
}

const sizeOf = (field?: FieldSize) => ({
  width: 2 * ((field?.halfLength ?? 50) + MARGIN),
  height: 2 * ((field?.halfWidth ?? 32) + MARGIN),
});

/** All that can be moved, always in the same order. */
const piecesOf = (moment: Moment) => [
  ...[...moment.people, ...moment.lastSeen]
    .sort((a, b) => a.trackId - b.trackId)
    .map((one) => ({
      piece: one.trackId as Piece,
      at: one as Place,
      name: nameOf(one),
    })),
  ...(moment.ball
    ? [{ piece: 'ball' as Piece, at: moment.ball, name: 'Ball' }]
    : []),
];

const ROLE_NAMES = {
  us: 'Our player',
  them: 'Opponent',
  official: 'Official',
  unknown: 'Somebody',
};

function nameOf(one: Person | LastSeen): string {
  const { role, isKeeper } = one;
  const name = isKeeper
    ? role === 'us'
      ? 'Our keeper'
      : 'Their keeper'
    : ROLE_NAMES[role];
  if ('secondsAgo' in one) return `${name}, off camera`;
  if (one.number !== null) return `${name} ${one.number}`;
  return role === 'us' || role === 'them' ? `${name}, number not known` : name;
}

function disc(
  context: CanvasRenderingContext2D,
  { x, y }: Place,
  radius: number,
  colour: string,
): void {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fillStyle = colour;
  context.fill();
  context.lineWidth = 1.2;
  context.strokeStyle = textOn(colour);
  context.stroke();
}

function ring(
  context: CanvasRenderingContext2D,
  { x, y }: Place,
  radius: number,
  colour: string,
): void {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.lineWidth = 4;
  context.strokeStyle = 'white';
  context.stroke();
  context.lineWidth = 2.5;
  context.strokeStyle = colour;
  context.stroke();
}

function drawField(
  context: CanvasRenderingContext2D,
  field: FieldSize,
  toScreen: (place: Place) => Place,
  scale: number,
): void {
  const { halfLength, halfWidth } = field;
  const box = (x: number, y: number, width: number, height: number) => {
    const at = toScreen({ x, y });
    context.strokeRect(at.x, at.y, width * scale, height * scale);
  };
  context.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  context.lineWidth = 1.2;
  box(-halfLength, halfWidth, halfLength, 2 * halfWidth);
  box(0, halfWidth, halfLength, 2 * halfWidth);
  const centre = toScreen({ x: 0, y: 0 });
  context.beginPath();
  context.arc(centre.x, centre.y, field.circleRadius * scale, 0, 2 * Math.PI);
  context.stroke();
  for (const [depth, width] of [
    [field.penaltyDepth, field.penaltyWidth],
    [field.goalAreaDepth, field.goalAreaWidth],
    [-1.2, field.goalWidth], // the goal stands behind the line
  ]) {
    box(-halfLength, width / 2, depth, width);
    box(halfLength - depth, width / 2, depth, width);
  }
}
