import { ApolloProvider } from '@apollo/client/react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';

import { createFilmClient } from '../../src/app/film/film-client';
import { FilmPage } from '../../src/app/film/film-page';
import { ReplayPage } from '../../src/app/film/replay/replay-page';
import { setTokenGetter } from '../../src/app/services/apollo-client';
import '../../src/styles.css';

/** Set by gateway/tests/film-page.browser.ts before the page loads. */
declare global {
  interface Window {
    underTest: { gameId: string; token: string };
  }
}

// The pages of film without the sign-in around them, which a test can't pass
const { gameId, token } = window.underTest;
setTokenGetter(async () => token);
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <BrowserRouter>
      <ApolloProvider client={createFilmClient()}>
        <Routes>
          <Route
            path="/games/:gameId/film/replay"
            element={<ReplayPage gameId={gameId} />}
          />
          <Route
            path="*"
            element={<FilmPage gameId={gameId} userId="coach" />}
          />
        </Routes>
      </ApolloProvider>
    </BrowserRouter>,
  );
}
