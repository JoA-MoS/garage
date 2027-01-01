import { ApolloProvider } from '@apollo/client/react';
import { useState } from 'react';
import { useParams } from 'react-router';

import { useSession } from '../auth/session';

import { createFilmClient } from './film-client';
import { FilmPage } from './film-page';

/** The route /games/:gameId/film. The router loads this file when it is opened. */
export function Component() {
  const { gameId } = useParams();
  const { userId } = useSession();
  const [client] = useState(createFilmClient);
  if (!gameId || !userId) return null;
  return (
    <ApolloProvider client={client}>
      <FilmPage key={gameId} gameId={gameId} userId={userId} />
    </ApolloProvider>
  );
}
