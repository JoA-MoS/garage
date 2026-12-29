import { homedir } from 'node:os';
import { join } from 'node:path';

import { getFilmDataFolder } from '../src/app/environment';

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
