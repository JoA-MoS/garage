import { lazy, Suspense } from 'react';

import { isFilmEnabled } from '../services/environment';

const FilmLink = isFilmEnabled ? lazy(() => import('./film-link')) : null;

/** The way to a game's film. Nothing, and no request, in an app without film. */
export const FilmTab = (props: { gameId: string; teamIds: string[] }) =>
  FilmLink && (
    <Suspense fallback={null}>
      <FilmLink {...props} />
    </Suspense>
  );
