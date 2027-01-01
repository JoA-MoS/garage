export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** How a picture lies in its frame: its scale, and where its corner is. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export interface Limits {
  picture: Size;
  frame: Size;
}

const MOST = 8;

export const toPicture = (view: View, { x, y }: Point): Point => ({
  x: (x - view.x) / view.scale,
  y: (y - view.y) / view.scale,
});

export const toScreen = (view: View, { x, y }: Point): Point => ({
  x: x * view.scale + view.x,
  y: y * view.scale + view.y,
});

/** The nearest view that shows no more than the picture, and not too close. */
export function clampView(view: View, { picture, frame }: Limits): View {
  const whole = Math.min(
    frame.width / picture.width,
    frame.height / picture.height,
  );
  const scale = Math.min(MOST, Math.max(whole, view.scale));
  const place = (at: number, size: number, room: number) =>
    size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, at));
  return {
    scale,
    x: place(view.x, picture.width * scale, frame.width),
    y: place(view.y, picture.height * scale, frame.height),
  };
}

/** Closer by a factor, with what is at this point of the screen in place. */
export function zoomAt(
  view: View,
  point: Point,
  factor: number,
  limits: Limits,
): View {
  const { scale } = clampView({ ...view, scale: view.scale * factor }, limits);
  const under = toPicture(view, point);
  return clampView(
    { scale, x: point.x - under.x * scale, y: point.y - under.y * scale },
    limits,
  );
}

export const drag = (view: View, by: Point, limits: Limits): View =>
  clampView({ ...view, x: view.x + by.x, y: view.y + by.y }, limits);
