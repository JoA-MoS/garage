import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compose } from './compose';

const APPS = join(__dirname, '../..');

/** With the addresses of local development, which *_API_URL can replace. */
const APIS = [
  { name: 'stats', folder: 'api', url: 'http://localhost:3333/api/graphql' },
  {
    name: 'video',
    folder: 'video-api',
    url: 'http://localhost:3334/api/graphql',
  },
];

/** Joins the two APIs, as their committed schemas describe them. */
export const composeApis = () =>
  compose(
    APIS.map(({ name, folder, url }) => ({
      name,
      url,
      sdl: readFileSync(join(APPS, folder, 'schema.graphql'), 'utf8'),
    })),
  );
