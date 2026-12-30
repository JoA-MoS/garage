import { randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';

import { FilmContext } from '../src/access/film-access.service';
import { Video, VideoState } from '../src/entities';
import { GameVideosResolver } from '../src/videos/game-videos.resolver';

import { startVideoApi, VideoApi } from './support/video-api';

/** As the gateway asks. */
const GAMES = `query ($games: [_Any!]!) {
  _entities(representations: $games) {
    ... on Game { id videos { id teamId state settings { version } } }
  }
}`;

describe('Game.videos', () => {
  let api: VideoApi;

  beforeAll(async () => {
    api = await startVideoApi();
  }, 120_000);
  afterAll(() => api?.stop());
  beforeEach(() => api.database.query('TRUNCATE videos CASCADE'));
  afterEach(() => {
    jest.restoreAllMocks();
    api.stats.status = 200;
  });

  const games = (...ids: unknown[]) => ({
    games: ids.map((id) => ({ __typename: 'Game', id })),
  });
  /** A video of the API's one game. */
  const add = async (teamId: string) => {
    const { createVideo } = await api.tryToCreate(
      [{ size: 1, extension: 'mp4' }],
      { teamId, coachOf: teamId },
    );
    return createVideo.video.id;
  };
  const idsFor = async (coachOf: string) => {
    const { _entities } = await api.graphql(GAMES, games(api.game.id), coachOf);
    return _entities[0].videos.map(({ id }: { id: string }) => id);
  };

  it("gives each team's staff its own film only, the latest first", async () => {
    const ours = [await add(api.team), await add(api.team)];
    const theirs = await add(api.rivals);

    expect(await idsFor(api.team)).toEqual(ours.reverse());
    expect(await idsFor(api.rivals)).toEqual([theirs]);
  });

  it('through _entities is empty for a non-member and an error when signed out', async () => {
    await add(api.team);

    expect(await api.graphql(GAMES, games(api.game.id), randomUUID())).toEqual({
      _entities: [{ id: api.game.id, videos: [] }],
    });
    for (const authorization of ['', 'Bearer x', 'Worker test-worker-token']) {
      expect(
        await api.send(authorization, GAMES, games(api.game.id)),
      ).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    }
  });

  it('is an error, not empty, when stats gives no answer', async () => {
    await add(api.team);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    api.stats.status = 500;

    // Someone the API has not met, or it would remember their teams
    const { data, errors } = await api.ask(
      api.authorizationOf(randomUUID()),
      GAMES,
      games(api.game.id),
    );

    // The game stays, or the gateway would leave its page empty
    expect(data).toEqual({ _entities: [{ id: api.game.id, videos: null }] });
    expect(errors).toEqual([
      expect.objectContaining({
        path: ['_entities', 0, 'videos'],
        extensions: expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }),
      }),
    ]);
  });

  it('is empty for what is no id, and for a game without film', async () => {
    const id = await add(api.team);
    const query = jest.spyOn(Logger.prototype, 'error');

    const { _entities } = await api.graphql(
      GAMES,
      games('not-an-id', randomUUID(), '', api.game.id),
    );

    expect(
      _entities.map(({ videos }: { videos: { id: string }[] }) =>
        videos.map((video) => video.id),
      ),
    ).toEqual([[], [], [], [id]]);
    expect(query).not.toHaveBeenCalled();
  });

  it('believes nothing of a game but its id', async () => {
    const id = await add(api.team);
    const game = { __typename: 'Game', id: api.game.id, videos: [] };

    expect(await api.graphql(GAMES, { games: [game] })).toMatchObject({
      _entities: [{ videos: [{ id }] }],
    });
    // A list of one id would pass for it as text
    expect(
      await api.graphql(
        '{ _entities(representations: [{ __typename: "Game", id: ["' +
          api.game.id +
          '"] }]) { ... on Game { videos { id } } } }',
        {},
      ),
    ).toEqual({ _entities: [{ videos: [] }] });
  });

  describe('for many', () => {
    /** With two videos for each game. */
    const addGames = async (count: number) => {
      const ids = Array.from({ length: count }, () => randomUUID());
      const video = {
        teamId: api.team,
        ownerId: randomUUID(),
        files: [],
        state: VideoState.READY,
      };
      await api.database
        .getRepository(Video)
        .save([...ids, ...ids].map((gameId) => ({ ...video, gameId })));
      return ids;
    };

    it('twenty games cost one query', async () => {
      const ids = await addGames(20);
      const coach = randomUUID();
      const asked = api.stats.requests.length;
      const query = jest.spyOn(PostgresQueryRunner.prototype, 'query');

      const { _entities } = await api.graphql(
        `query ($games: [_Any!]!) {
          _entities(representations: $games) { ... on Game { videos { id } } }
        }`,
        games(...ids),
      );

      expect(query).toHaveBeenCalledTimes(1);
      expect(
        _entities.map(({ videos }: { videos: unknown[] }) => videos.length),
      ).toEqual(ids.map(() => 2));

      // Nor does it ask stats again for each game, or each video
      await api.graphql(GAMES, games(...ids), coach);
      expect(api.stats.requests.length - asked).toBeLessThanOrEqual(2);
    });

    it('people who ask together share a query, and nothing else', async () => {
      const ours = await add(api.team);
      const theirs = await add(api.rivals);
      const resolver = api.app.get(GameVideosResolver);
      const as = (teamId: string): FilmContext => ({
        viewer: Promise.resolve({
          userId: randomUUID(),
          filmTeamIds: new Set([teamId]),
        }),
      });
      const query = jest.spyOn(PostgresQueryRunner.prototype, 'query');

      const [forUs, forThem] = await Promise.all([
        resolver.videos({ id: api.game.id }, as(api.team)),
        resolver.videos({ id: api.game.id }, as(api.rivals)),
      ]);

      expect(query).toHaveBeenCalledTimes(1);
      expect(forUs.map(({ id }) => id)).toEqual([ours]);
      expect(forThem.map(({ id }) => id)).toEqual([theirs]);

      // Nor is anything kept for the next one who asks
      await api.database.query('TRUNCATE videos CASCADE');
      expect(await idsFor(api.team)).toEqual([]);
    });
  });
});
