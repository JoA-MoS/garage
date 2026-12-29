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

export const getStatsApiUrl = (): string =>
  process.env['STATS_API_URL'] || 'http://localhost:3333/api/graphql';

/** The same folder as the video worker's, which also expands `~`. */
export const getFilmDataFolder = (): string =>
  (process.env['GAME_FILM_DATA'] || '~/game-film-data').replace(
    /^~(?=\/|$)/,
    homedir(),
  );

export const getClerkSecretKey = (): string => required('CLERK_SECRET_KEY');
export const getVideoWorkerToken = (): string => required('VIDEO_WORKER_TOKEN');
export const getMediaSecret = (): string => required('MEDIA_SECRET');

/** So that the API does not start, and fail later, without one of them. */
export function assertSecrets(): void {
  getClerkSecretKey();
  getVideoWorkerToken();
  getMediaSecret();
}
