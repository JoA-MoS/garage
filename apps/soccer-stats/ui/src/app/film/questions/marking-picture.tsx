import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

import { Button, Problem } from '../parts';

import type { Marks } from './field-marks';
import { clampView, drag, toPicture, toScreen, zoomAt } from './field-view';
import type { Limits, Point, Size, View } from './field-view';

const WHOLE: View = { scale: 0, x: 0, y: 0 };
/** A hand that moves less while it clicks means a click. */
const STILL_PX = 4;
const LENS = { size: 168, scale: 4, away: 24 };
const ARROWS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The panorama, to look at closely and mark points on. All in its pixels. */
export function MarkingPicture({
  link,
  marks,
  order,
  chosen,
  onMark,
  onMove,
}: {
  link: string;
  marks: Marks;
  order: string[];
  /** The point that the arrow keys move. */
  chosen: string | null;
  onMark: (point: Point) => void;
  onMove: (point: Point) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [wanted, setWanted] = useState(WHOLE);
  const [lens, setLens] = useState<Point | null>(null);
  const [isBroken, setIsBroken] = useState(false);
  const held = useRef<{ from: Point; at: Point; isDrag: boolean } | null>(null);
  const view = limits && clampView(wanted, limits);

  const measure = useCallback((picture: Size) => {
    const box = frame.current?.getBoundingClientRect();
    if (box?.width) {
      setLimits({ picture, frame: { width: box.width, height: box.height } });
    }
  }, []);
  const picture = limits?.picture;
  useEffect(() => {
    if (!picture) return;
    const listener = () => measure(picture);
    window.addEventListener('resize', listener);
    return () => window.removeEventListener('resize', listener);
  }, [measure, picture]);

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const box = frame.current?.getBoundingClientRect();
    return {
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
    };
  };

  // React's own listener could not keep the page from scrolling
  const onWheel = useRef<(event: WheelEvent) => void>(() => undefined);
  onWheel.current = (event) => {
    if (!view) return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0015);
    setWanted(zoomAt(view, pointOf(event), factor, limits));
  };
  useEffect(() => {
    const element = frame.current;
    const listener = (event: WheelEvent) => onWheel.current(event);
    element?.addEventListener('wheel', listener, { passive: false });
    return () => element?.removeEventListener('wheel', listener);
  }, []);

  const onPointerMove = (event: PointerEvent) => {
    if (!view) return;
    const at = pointOf(event);
    setLens(at);
    const hold = held.current;
    if (!hold) return;
    const isFar = Math.hypot(at.x - hold.from.x, at.y - hold.from.y) > STILL_PX;
    if (hold.isDrag || isFar) {
      const by = { x: at.x - hold.at.x, y: at.y - hold.at.y };
      setWanted(drag(view, by, limits));
      held.current = { ...hold, at, isDrag: true };
    }
  };
  const onPointerUp = () => {
    const hold = held.current;
    held.current = null;
    if (!view || !hold || hold.isDrag) return;
    const point = toPicture(view, hold.from);
    if (isOn(point, limits.picture)) onMark(rounded(point));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    const point = chosen ? marks[chosen] : undefined;
    if (!arrow || !point || !view) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const { width, height } = limits.picture;
    const next = {
      x: between(0, point.x + arrow[0] * step, width),
      y: between(0, point.y + arrow[1] * step, height),
    };
    onMove(next);
    setLens(toScreen(view, next));
  };
  const zoom = (factor: number) => {
    if (!view) return;
    const { width, height } = limits.frame;
    setWanted(zoomAt(view, { x: width / 2, y: height / 2 }, factor, limits));
  };

  return (
    <div className="space-y-2">
      {isBroken && (
        <Problem>The picture can&apos;t be loaded. Reload the page.</Problem>
      )}
      <div
        ref={frame}
        role="application"
        aria-label="The panorama. A click marks the point, and the arrow keys move it."
        tabIndex={0}
        className="relative h-[55vh] min-h-[320px] cursor-crosshair touch-none select-none overflow-hidden rounded bg-gray-900"
        onPointerDown={(event) => {
          if (event.button) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const at = pointOf(event);
          held.current = { from: at, at, isDrag: false };
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (held.current = null)}
        onPointerLeave={() => setLens(null)}
        onKeyDown={onKeyDown}
      >
        <img
          src={link}
          alt="The panorama"
          draggable={false}
          onLoad={({ currentTarget }) =>
            measure({
              width: currentTarget.naturalWidth,
              height: currentTarget.naturalHeight,
            })
          }
          onError={() => setIsBroken(true)}
          className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
          style={{
            visibility: view ? 'visible' : 'hidden',
            width: picture?.width,
            transform: view
              ? `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
              : undefined,
          }}
        />
        {view &&
          order.map((name, i) => {
            const point = marks[name];
            return (
              point && (
                <Dot
                  key={name}
                  at={toScreen(view, point)}
                  number={i + 1}
                  isChosen={name === chosen}
                />
              )
            );
          })}
        {view && lens && view.scale < LENS.scale && (
          <Lens link={link} at={lens} view={view} limits={limits} />
        )}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => zoom(1.5)}>Zoom in</Button>
        <Button onClick={() => zoom(1 / 1.5)}>Zoom out</Button>
        <Button onClick={() => setWanted(WHOLE)}>Whole picture</Button>
      </div>
    </div>
  );
}

function Dot({
  at,
  number,
  isChosen,
}: {
  at: Point;
  number: number;
  isChosen: boolean;
}) {
  const color = isChosen ? '#facc15' : '#22d3ee';
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute overflow-visible"
      style={{ left: at.x, top: at.y }}
      width={1}
      height={1}
    >
      {/* Open in the middle, where the point is */}
      <path
        d="M-12 0H-3M3 0H12M0 -12V-3M0 3V12"
        stroke="black"
        strokeWidth={4}
      />
      <path
        d="M-12 0H-3M3 0H12M0 -12V-3M0 3V12"
        stroke={color}
        strokeWidth={2}
      />
      <text
        x={8}
        y={-8}
        fill={color}
        stroke="black"
        strokeWidth={3}
        paintOrder="stroke"
        fontSize={14}
        fontWeight="bold"
      >
        {number}
      </text>
    </svg>
  );
}

/** The same picture once more, larger, around the pointer. */
function Lens({
  link,
  at,
  view,
  limits: { picture, frame },
}: {
  link: string;
  at: Point;
  view: View;
  limits: Limits;
}) {
  const point = toPicture(view, at);
  const half = LENS.size / 2;
  const beside = (at: number, room: number) =>
    at + LENS.away + LENS.size > room
      ? at - LENS.away - LENS.size
      : at + LENS.away;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute overflow-hidden rounded-full border-2 border-white bg-gray-900 shadow-lg"
      style={{
        width: LENS.size,
        height: LENS.size,
        boxSizing: 'content-box',
        left: beside(at.x, frame.width),
        top: beside(at.y, frame.height),
      }}
    >
      <img
        src={link}
        alt=""
        className="absolute left-0 top-0 max-w-none origin-top-left"
        style={{
          width: picture.width,
          transform: `translate(${half - point.x * LENS.scale}px, ${
            half - point.y * LENS.scale
          }px) scale(${LENS.scale})`,
        }}
      />
      <svg className="absolute inset-0" width={LENS.size} height={LENS.size}>
        <path
          d={`M0 ${half}H${half - 6}M${half + 6} ${half}H${LENS.size}M${half} 0V${half - 6}M${half} ${half + 6}V${LENS.size}`}
          stroke="#facc15"
        />
      </svg>
    </div>
  );
}

const between = (least: number, value: number, most: number) =>
  Math.min(most, Math.max(least, value));

const isOn = ({ x, y }: Point, { width, height }: Size) =>
  x >= 0 && y >= 0 && x <= width && y <= height;

const rounded = ({ x, y }: Point): Point => ({
  x: Math.round(10 * x) / 10,
  y: Math.round(10 * y) / 10,
});
