import { ApolloProvider } from '@apollo/client/react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { createFilmClient } from '../../src/app/film/film-client';
import { FilmPage } from '../../src/app/film/film-page';
import { setTokenGetter } from '../../src/app/services/apollo-client';
import '../../src/styles.css';

/** Set by gateway/tests/film-page.browser.ts before the page loads. */
declare global {
  interface Window {
    underTest: { gameId: string; token: string };
  }
}

// The Film page without the sign-in around it, which a test can't pass
const { gameId, token } = window.underTest;
setTokenGetter(async () => token);
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <BrowserRouter>
      <ApolloProvider client={createFilmClient()}>
        <FilmPage gameId={gameId} userId="coach" />
      </ApolloProvider>
    </BrowserRouter>,
  );
}
