import type { Shape } from './analysis/shapes';
import type { Space } from './analysis/space';
import { colourOf } from './moment';
import type { GameInfo, Place } from './moment';

/** How to draw on one of the two canvases. */
export interface View {
  on: 'film' | 'map';
  /** Null for a place that can't be drawn: behind the camera. */
  toScreen: (place: Place) => Place | null;
  /** Of the text of a shirt number, in pixels of the screen. */
  textSize: number;
  game: GameInfo;
}

const TONES = { open: 'rgb(60, 200, 80)', blocked: 'rgb(235, 60, 60)' };
const OFFSIDE = 'rgb(255, 157, 46)';
const DASHES = [7, 5];
/** Steps from nobody's space to surely one team's. */
const LEVELS = 4;

/** Draws shapes, the first one lowest. */
export function paint(
  context: CanvasRenderingContext2D,
  shapes: Shape[],
  view: View,
): void {
  for (const shape of shapes) {
    context.save();
    switch (shape.kind) {
      case 'space':
        paintSpace(context, shape.space, view);
        break;
      case 'area': {
        if (!trace(context, shape.points, view)) break;
        context.closePath();
        context.fillStyle = context.strokeStyle = TONES[shape.tone];
        context.globalAlpha = view.on === 'film' ? 0.3 : 0.45;
        context.fill();
        if (!shape.isLane) break;
        // Told apart by the edge too, and not by the colour alone
        context.globalAlpha = 0.9;
        context.lineWidth = 1.5;
        context.setLineDash(shape.tone === 'open' ? [] : DASHES);
        context.stroke();
        break;
      }
      case 'line':
        if (!trace(context, drawable(shape.points, view), view)) break;
        context.strokeStyle = OFFSIDE;
        context.lineWidth = 3;
        context.setLineDash(shape.isSure ? [] : DASHES);
        context.stroke();
        break;
      case 'owner':
        // On the map it goes around the dot, which is larger than a player
        if (
          !trace(
            context,
            circle(shape.at, view.on === 'film' ? 0.9 : 1.9),
            view,
          )
        ) {
          break;
        }
        context.closePath();
        context.strokeStyle = 'white';
        context.lineWidth = 2.5;
        context.stroke();
        break;
      case 'number':
        paintNumber(context, shape, view);
        break;
    }
    context.restore();
  }
}

/** A dashed ring on the ground, for a player who was moved there. */
export function paintMoved(
  context: CanvasRenderingContext2D,
  at: Place,
  view: View,
): void {
  if (!trace(context, circle(at, view.on === 'film' ? 0.9 : 1.9), view)) return;
  context.save();
  context.closePath();
  context.strokeStyle = 'rgb(255, 211, 77)';
  context.lineWidth = 2.5;
  context.setLineDash([5, 4]);
  context.stroke();
  context.restore();
}

/** Starts a path through all places. False, and no path, if one can't be drawn. */
function trace(
  context: CanvasRenderingContext2D,
  places: Place[],
  { toScreen }: View,
): boolean {
  const points = places.map(toScreen);
  if (points.includes(null)) return false;
  context.beginPath();
  (points as Place[]).forEach(({ x, y }, index) =>
    index ? context.lineTo(x, y) : context.moveTo(x, y),
  );
  return true;
}

const circle = ({ x, y }: Place, radius: number): Place[] =>
  Array.from({ length: 20 }, (_, i) => ({
    x: x + radius * Math.cos((i / 10) * Math.PI),
    y: y + radius * Math.sin((i / 10) * Math.PI),
  }));

/** The part of a line that isn't behind the camera. */
const drawable = ([from, to]: Place[], { toScreen }: View): Place[] =>
  Array.from({ length: 25 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / 24,
    y: from.y + ((to.y - from.y) * i) / 24,
  })).filter(toScreen);

/** Squares of the same colour beside each other are drawn as one. */
function paintSpace(
  context: CanvasRenderingContext2D,
  { columns, rows, us }: Space,
  view: View,
): void {
  const { colours } = view.game;
  const levelAt = (column: number, row: number) =>
    Math.round((us[row * columns + column] - 0.5) * 2 * LEVELS);
  for (let row = 0; row < rows; row++) {
    const top = rows / 2 - row;
    for (let start = 0, end = 0; start < columns; start = end) {
      const level = levelAt(start, row);
      while (end < columns && levelAt(end, row) === level) end++;
      if (!level) continue;
      const left = start - columns / 2;
      const right = end - columns / 2;
      const isThere = trace(
        context,
        [
          { x: left, y: top },
          { x: right, y: top },
          { x: right, y: top - 1 },
          { x: left, y: top - 1 },
        ],
        view,
      );
      if (!isThere) continue;
      context.globalAlpha = (0.45 * Math.abs(level)) / LEVELS;
      context.fillStyle = level > 0 ? colours.us : colours.them;
      context.fill();
    }
  }
}

function paintNumber(
  context: CanvasRenderingContext2D,
  shape: Shape & { kind: 'number' },
  { on, toScreen, textSize, game }: View,
): void {
  const at = toScreen(shape.at);
  if (!at) return;
  const colour = game.colours[colourOf(shape)];
  context.font = `bold ${textSize}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  let { y } = at;
  if (on === 'film') {
    // Below the feet, so that it covers nobody
    const height = textSize * 1.3;
    const width = context.measureText(shape.text).width + textSize * 0.7;
    y += height * 0.8;
    context.fillStyle = colour;
    context.fillRect(at.x - width / 2, y - height / 2, width, height);
  }
  context.fillStyle = textOn(colour);
  context.fillText(shape.text, at.x, y);
}

/** Black or white, whichever can be read on this colour. */
export function textOn(colour: string): string {
  const [red, green, blue] = (colour.match(/\d+/g) ?? []).map(Number);
  return red * 0.3 + green * 0.59 + blue * 0.11 > 140 ? 'black' : 'white';
}
