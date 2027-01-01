/**
 * All environment reading is here. Nx loads `.env` and `.env.local` for local
 * runs. Errors name the variable and never a value.
 */
import { homedir } from 'node:os';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const isProduction = (): boolean => process.env['NODE_ENV'] === 'production';

export const API_PREFIX = 'api';
export const getPort = (): number => Number(process.env['PORT'] || 3334);
export const useJsonLogging = (): boolean =>
  process.env['LOG_FORMAT'] === 'json';

export const getDatabaseConnection = () => ({
  host: required('DB_HOST'),
  port: Number(required('DB_PORT')),
  username: required('DB_USERNAME'),
  password: required('DB_PASSWORD'),
  database: required('DB_NAME'),
});

/** The same database, as `pg` takes it. For live updates. */
export const getPgListenConnection = () => {
  const { username, ...connection } = getDatabaseConnection();
  return { user: username, ...connection };
};

export const getStatsApiUrl = (): string =>
  process.env['STATS_API_URL'] || 'http://localhost:3333/api/graphql';

/** The same folder as the video worker's, which also expands `~`. */
export const getFilmDataFolder = (): string =>
  (process.env['GAME_FILM_DATA'] || '~/game-film-data').replace(
    /^~(?=\/|$)/,
    homedir(),
  );

/**
 * Whether to answer `_service` and `_entities`, which only a gateway needs.
 * As in the stats API: not in production, unless told to.
 */
export const getFederationEnabled = (): boolean =>
  (process.env['FEDERATION_ENABLED'] ?? String(!isProduction())) === 'true';

export const getClerkSecretKey = (): string => required('CLERK_SECRET_KEY');

/**
 * Lets tests stand in their own sign-in service. Whoever runs that service can
 * sign in as anyone, so production refuses to start with it set.
 */
export function getClerkApiUrl(): string | undefined {
  const apiUrl = process.env['CLERK_API_URL'];
  if (apiUrl && isProduction()) {
    throw new Error('CLERK_API_URL is for tests; unset it in production');
  }
  return apiUrl || undefined;
}

export const getVideoWorkerToken = (): string => required('VIDEO_WORKER_TOKEN');
export const getMediaSecret = (): string => required('MEDIA_SECRET');

/** So that the API does not start, and fail later, without one of them. */
export function assertSecrets(): void {
  getClerkSecretKey();
  getVideoWorkerToken();
  getMediaSecret();
}
