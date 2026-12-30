import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client, createClient } from 'graphql-ws';
import { DataSource } from 'typeorm';

import { AppModule } from '../../src/app/app.module';
import { setUpApp } from '../../src/app/set-up-app';
import { Video, VideoState } from '../../src/entities';

import { membership, startFakeStatsApi, viewerAnswer } from './fake-stats-api';
import { startPostgres } from './postgres';
import { startFakeSignIn } from './stats-api';

export type VideoApi = Awaited<ReturnType<typeof startVideoApi>>;

interface CreatedVideo {
  video: { id: string };
  uploadUrls: string[];
}

export const TUS = { 'tus-resumable': '1.0.0' };
export const sha256 = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');

/**
 * The whole video API on a Postgres, a sign-in service and a film folder of
 * its own. The stats API is a fake that knows one game, of `team` and `rivals`.
 */
export async function startVideoApi() {
  const before = process.env;
  const postgres = await startPostgres();
  const signIn = await startFakeSignIn();
  const stats = await startFakeStatsApi();
  // Never the developer's: that one holds real film
  const filmData = await mkdtemp(join(tmpdir(), 'film-test-'));
  process.env = {
    ...before,
    CLERK_SECRET_KEY: 'sk_test_local',
    CLERK_API_URL: signIn.url,
    STATS_API_URL: stats.url,
    MEDIA_SECRET: 'test-media-secret',
    VIDEO_WORKER_TOKEN: WORKER_TOKEN,
    GAME_FILM_DATA: filmData,
    DB_HOST: postgres.getHost(),
    DB_PORT: String(postgres.getPort()),
    DB_USERNAME: postgres.getUsername(),
    DB_PASSWORD: postgres.getPassword(),
    DB_NAME: postgres.getDatabase(),
  };

  const start = async () => {
    // Apollo says that it traces for a gateway
    const info = jest.spyOn(console, 'info').mockImplementation();
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
      logger: ['error', 'warn'],
      abortOnError: false,
    });
    setUpApp(app);
    await app.listen(0);
    info.mockRestore();
    return app;
  };
  let app = await start();

  const team: string = randomUUID();
  const rivals = randomUUID();
  const game = { id: randomUUID(), playersPerTeam: 7 };

  /** Gives the whole answer. */
  const ask = async (
    authorization: string,
    query: string,
    variables: Record<string, unknown>,
  ) => {
    const response = await fetch(`${api.url}/api/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization },
      body: JSON.stringify({ query, variables }),
    });
    return response.json();
  };

  /** Gives the data, or the first error. */
  const send = async (
    authorization: string,
    query: string,
    variables: Record<string, unknown>,
  ) => {
    const { data, errors } = await ask(authorization, query, variables);
    return errors
      ? { error: errors[0].extensions, message: errors[0].message }
      : data;
  };

  /** Signs in a coach of `coachOf`, about whom stats answers from now on. */
  const authorizationOf = (coachOf: string) => {
    stats.answer = {
      data: {
        ...viewerAnswer(membership(coachOf, 'COACH')).data,
        my: { user: { id: OWNER } },
        game: {
          id: game.id,
          format: { playersPerTeam: game.playersPerTeam },
          teams: [
            { teamId: rivals, team: { name: 'Bears' } },
            { teamId: team, team: { name: 'Lions' } },
          ],
        },
        team: {
          roster: api.numbers.map((jerseyNumber) => ({ jerseyNumber })),
        },
      },
    };
    // One person for each team, for the API remembers people's teams
    return `Bearer ${signIn.tokenFor(`coach-of-${coachOf}`)}`;
  };

  const api = {
    /** The shirt numbers on the team's roster. */
    numbers: ['7', '12'],
    team,
    rivals,
    game,
    filmData,
    stats,
    get app() {
      return app;
    },
    get url() {
      const { port } = app.getHttpServer().address() as AddressInfo;
      return `http://127.0.0.1:${port}`;
    },
    get database() {
      return app.get(DataSource);
    },

    /** Gives the data and the errors, as a gateway gets them. */
    ask,

    /** Gives the data, or the first error. */
    send,

    authorizationOf,

    /** Asks as a coach of `coachOf`. Gives the data, or the first error. */
    graphql: (
      query: string,
      variables: Record<string, unknown>,
      coachOf = team,
    ) => send(authorizationOf(coachOf), query, variables),

    /** A websocket, as the gateway opens one, for a coach of `coachOf`. */
    connect: (authorization = authorizationOf(team)): Client =>
      createClient({
        url: `${api.url.replace('http', 'ws')}/api/graphql`,
        connectionParams: { authorization },
        retryAttempts: 0,
      }),

    /** The first update, or the error with which it was refused. */
    async firstUpdate(
      query: string,
      variables: Record<string, unknown>,
      coachOf = team,
    ) {
      const client = api.connect(authorizationOf(coachOf));
      try {
        return await nextOf(client.iterate({ query, variables }));
      } finally {
        await client.dispose();
      }
    },

    /** Another process of the API, on the same database. Close it yourself. */
    startAnother: start,

    /** Asks as the video worker. */
    worker: (query: string, variables: Record<string, unknown>) =>
      send(`Worker ${WORKER_TOKEN}`, query, variables),

    tryToCreate: (
      files: { size: number; extension: string }[],
      { teamId = team, coachOf = team } = {},
    ) =>
      api.graphql(
        `mutation ($gameId: ID!, $teamId: ID!, $files: [NewVideoFile!]!) {
          createVideo(gameId: $gameId, teamId: $teamId, files: $files) {
            video { id gameId teamId ownerId state files { size uploaded } }
            uploadUrls
          }
        }`,
        { gameId: game.id, teamId, files },
        coachOf,
      ),

    /** A new video for these bytes, with nothing uploaded. */
    async create(...parts: Buffer[]): Promise<CreatedVideo> {
      const { createVideo, message } = await api.tryToCreate(
        parts.map(({ length }) => ({ size: length, extension: 'mp4' })),
      );
      if (!createVideo) throw new Error(message);
      return createVideo;
    },

    /** A new video that counts as uploaded, though it has no files. */
    async readyVideo(): Promise<string> {
      const { video } = await api.create(Buffer.from('film'));
      await api.database
        .getRepository(Video)
        .update(video.id, { state: VideoState.READY });
      return video.id;
    },

    /** Begins the upload of a part. */
    post: (link: string, size: number, headers: Record<string, string> = {}) =>
      fetch(api.url + link, {
        method: 'POST',
        headers: { ...TUS, 'upload-length': String(size), ...headers },
      }),

    /** Sends the bytes from `offset` on. */
    patch: (link: string, bytes: Buffer, offset = 0) =>
      fetch(api.url + link, {
        method: 'PATCH',
        headers: {
          ...TUS,
          'content-type': 'application/offset+octet-stream',
          'upload-offset': String(offset),
        },
        body: new Uint8Array(bytes),
      }),

    head: (link: string) =>
      fetch(api.url + link, { method: 'HEAD', headers: TUS }),

    async upload(link: string, bytes: Buffer): Promise<void> {
      await api.post(link, bytes.length);
      const { status } = await api.patch(link, bytes);
      if (status !== 204) throw new Error(`The upload ended with ${status}`);
    },

    async restart() {
      await app.close();
      app = await start();
    },

    async stop() {
      await app.close();
      process.env = before;
      await stats.stop();
      await signIn.stop();
      await postgres.stop();
      await rm(filmData, { recursive: true });
    },
  };
  return api;
}

/** The next update's data, or the first error, as `send` gives them. */
export async function nextOf(updates: AsyncIterableIterator<unknown>) {
  const errorOf = ([{ extensions, message }]: Failure[]) => ({
    error: extensions,
    message,
  });
  try {
    const { value } = await updates.next();
    return value?.errors ? errorOf(value.errors) : value?.data;
  } catch (failure) {
    if (Array.isArray(failure)) return errorOf(failure);
    throw failure;
  }
}
interface Failure {
  extensions: Record<string, unknown>;
  message: string;
}

export const WORKER_TOKEN = 'test-worker-token';

/** Who the fake stats API says is asking. */
export const OWNER = randomUUID();

/** Stands in for film. */
export const someBytes = (length = 300_000) => randomBytes(length);
