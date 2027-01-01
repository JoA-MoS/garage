import { ApolloClient, InMemoryCache } from '@apollo/client';

import { apolloClient } from '../services/apollo-client';

export const createFilmCache = () => new InMemoryCache();

/**
 * On the app's connection, with a cache of its own: the app's is saved on the
 * device, and film must not be.
 */
export const createFilmClient = () =>
  new ApolloClient({
    link: apolloClient.link,
    cache: createFilmCache(),
    defaultOptions: {
      watchQuery: { errorPolicy: 'all' },
      query: { errorPolicy: 'all' },
    },
  });
