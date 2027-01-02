import { PICTURE, toFilm } from './analysis/geometry';
import type { Shape } from './analysis/shapes';
import type { GameInfo, Moment, Person } from './moment';
import { paint, paintMoved } from './paint';
import type { View } from './paint';
import { useCanvas } from './use-canvas';

/** What is drawn over the film. Nothing without a moment. */
export function FilmOverlay({
  moment,
  shapes,
  game,
  moved = [],
}: {
  moment: Moment | null;
  shapes: Shape[];
  game: GameInfo | null;
  /** Who stands somewhere else than in the film. */
  moved?: Person[];
}) {
  const canvas = useCanvas((context, { width }) => {
    if (!moment || !game) return;
    const scale = width / PICTURE.width;
    const view: View = {
      on: 'film',
      game,
      textSize: Math.max(10, 22 * scale),
      toScreen: (place) => {
        const at = toFilm(moment, place);
        return at && { x: at.x * scale, y: at.y * scale };
      },
    };
    paint(context, shapes, view);
    moved.forEach((person) => paintMoved(context, person, view));
  });
  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-testid="film-overlay"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
