import { homedir } from 'node:os';
import { join } from 'node:path';

import {
  getClerkApiUrl,
  getFederationEnabled,
  getFilmDataFolder,
} from '../src/app/environment';

// The API and the video worker must find the same files
describe('getFilmDataFolder', () => {
  const before = process.env['GAME_FILM_DATA'];

  afterEach(() => {
    if (before === undefined) delete process.env['GAME_FILM_DATA'];
    else process.env['GAME_FILM_DATA'] = before;
  });

  it.each([
    ['', join(homedir(), 'game-film-data')],
    ['~/films', join(homedir(), 'films')],
    ['~', homedir()],
    ['/srv/films', '/srv/films'],
  ])('reads "%s" as the worker does', (value, folder) => {
    process.env['GAME_FILM_DATA'] = value;

    expect(getFilmDataFolder()).toBe(folder);
  });
});

describe('settings that depend on NODE_ENV', () => {
  const before = process.env;

  afterEach(() => {
    process.env = before;
  });

  // The same as in the stats API
  it.each([
    ['production', undefined, false],
    ['production', 'true', true],
    ['development', undefined, true],
    ['development', 'false', false],
  ])('%s with FEDERATION_ENABLED=%s: %s', (nodeEnv, value, expected) => {
    process.env = {
      ...before,
      NODE_ENV: nodeEnv,
      FEDERATION_ENABLED: value,
    };

    expect(getFederationEnabled()).toBe(expected);
  });

  it('refuses a sign-in service of its own', () => {
    process.env = { ...before, CLERK_API_URL: 'http://localhost:1' };
    expect(getClerkApiUrl()).toBe('http://localhost:1');

    process.env['NODE_ENV'] = 'production';
    expect(() => getClerkApiUrl()).toThrow('CLERK_API_URL');
  });
});
