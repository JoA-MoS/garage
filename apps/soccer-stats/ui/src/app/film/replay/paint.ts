import type { Shape } from './analysis/shapes';
import type { Space } from './analysis/space';
import { colourOf } from './moment';
import type { GameInfo, Place, Side } from './moment';

/** How to draw on one of the two canvases. */
export interface View {
  on: 'film' | 'map';
  /** Null for a place that can't be drawn: behind the camera. */
  toScreen: (place: Place) => Place | null;
  /** The way back. Null where there is no ground: above the horizon. */
  toField: (at: Place) => Place | null;
  /** Of the canvas, in pixels of the page. */
  size: { width: number; height: number };
  /** Of the text of a shirt number, in pixels of the screen. */
  textSize: number;
  game: GameInfo;
  spaceColours: Record<Side, string>;
}

const TONES = { open: 'rgb(60, 200, 80)', blocked: 'rgb(235, 60, 60)' };
const OFFSIDE = 'rgb(255, 157, 46)';
const DASHES = [7, 5];
/** How much of the picture below the colour of space hides. */
const STRENGTH = { film: 0.45, map: 0.85 };
/** Pixels across in which space is worked out. The browser smooths the rest. */
const SPACE_WIDTH = 320;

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

let scratch: HTMLCanvasElement | undefined;

/** From one team's colour to the other's, without steps or edges. */
function paintSpace(
  context: CanvasRenderingContext2D,
  space: Space,
  { on, size, toField, spaceColours }: View,
): void {
  const zoom = Math.min(1, SPACE_WIDTH / size.width);
  const width = Math.round(size.width * zoom);
  const height = Math.round(size.height * zoom);
  scratch ??= document.createElement('canvas');
  const small = scratch.getContext('2d');
  if (!small || !width || !height) return;
  if (scratch.width !== width) scratch.width = width;
  if (scratch.height !== height) scratch.height = height;

  const image = small.createImageData(width, height);
  const us = partsOf(spaceColours.us);
  const them = partsOf(spaceColours.them);
  const halfLength = space.columns / 2;
  const halfWidth = space.rows / 2;
  for (let row = 0, at = 0; row < height; row++) {
    for (let column = 0; column < width; column++, at += 4) {
      const place = toField({
        x: ((column + 0.5) * size.width) / width,
        y: ((row + 0.5) * size.height) / height,
      });
      if (
        !place ||
        Math.abs(place.x) > halfLength ||
        Math.abs(place.y) > halfWidth
      ) {
        continue;
      }
      const ours = shareAt(space, place.x + halfLength, halfWidth - place.y);
      for (let part = 0; part < 3; part++) {
        image.data[at + part] = ours * us[part] + (1 - ours) * them[part];
      }
      image.data[at + 3] = 255 * STRENGTH[on];
    }
  }
  small.putImageData(image, 0, 0);
  context.imageSmoothingEnabled = true;
  context.drawImage(scratch, 0, 0, size.width, size.height);
}

/** Our share there, in metres from the top left, between the squares around it. */
function shareAt({ columns, rows, us }: Space, x: number, y: number): number {
  const column = Math.max(0, Math.min(columns - 1, x - 0.5));
  const row = Math.max(0, Math.min(rows - 1, y - 0.5));
  const left = Math.floor(column);
  const top = Math.floor(row);
  const right = Math.min(columns - 1, left + 1);
  const below = Math.min(rows - 1, top + 1);
  const along = column - left;
  const down = row - top;
  const upper =
    us[top * columns + left] * (1 - along) + us[top * columns + right] * along;
  const lower =
    us[below * columns + left] * (1 - along) +
    us[below * columns + right] * along;
  return upper * (1 - down) + lower * down;
}

const partsOf = (colour: string): number[] =>
  (colour.match(/\d+/g) ?? []).map(Number);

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
  const [red, green, blue] = partsOf(colour);
  return red * 0.3 + green * 0.59 + blue * 0.11 > 140 ? 'black' : 'white';
}
