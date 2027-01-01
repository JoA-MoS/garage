import { randomUUID } from 'node:crypto';

import { DataSource } from 'typeorm';

import { StatsGame } from '../src/access/stats-client';
import { GameSettings, Video, VideoState } from '../src/entities';
import {
  assertValidSettings,
  SettingsError,
} from '../src/videos/settings-validation';
import { SettingsService } from '../src/videos/settings.service';

import { testDatabase } from './support/database';

describe('game settings', () => {
  let dataSource: DataSource;
  let stop: () => Promise<void>;
  let settings: SettingsService;

  beforeAll(async () => {
    ({ dataSource, stop } = await testDatabase());
    settings = new SettingsService(dataSource);
  }, 120_000);

  afterAll(() => stop?.());

  const ours = randomUUID();
  const game: StatsGame = {
    id: randomUUID(),
    playersPerTeam: 7,
    // Not ours first, so that "us" can't come from the order
    teams: [
      { teamId: randomUUID(), name: 'Bears' },
      { teamId: ours, name: 'Lions' },
    ],
  };

  const addVideo = (keys = ['part-1.mov', 'part-2.mkv']) =>
    dataSource.getRepository(Video).save({
      gameId: game.id,
      teamId: ours,
      ownerId: randomUUID(),
      files: keys.map((key) => ({ key, size: 1, uploaded: false })),
      state: VideoState.UPLOADING,
    });

  const newSettings = async (numbers = [7, 12]) => {
    const video = await addVideo();
    return { video, document: settings.create(video, game, numbers) };
  };

  const stored = (videoId: string) =>
    dataSource.getRepository(GameSettings).findOneBy({ videoId });

  /** The problems a document is refused for, against the one it came from. */
  const problemsOf = (
    changed: unknown,
    from: Parameters<typeof assertValidSettings>[1],
  ): string[] => {
    try {
      assertValidSettings(changed, from);
    } catch (error) {
      if (error instanceof SettingsError) return error.extensions.problems;
      throw error;
    }
    return [];
  };

  it("a new game's settings are valid", async () => {
    const { video, document } = await newSettings();

    expect(document).toEqual({
      schema_version: 1,
      game_id: video.id,
      sources: ['part-1.mov', 'part-2.mkv'],
      players_on_field: 7,
      us: { display_name: 'Lions', numbers: [7, 12] },
      them: { display_name: 'Bears', numbers: [] },
    });
    await settings.save(video.id, document);
    expect(await stored(video.id)).toMatchObject({
      document,
      schemaVersion: 1,
    });
  });

  it('shirt numbers that are not 0 to 99 are left out', async () => {
    const { document } = await newSettings([0, 100, 99, -1, 7.5, 250]);

    expect(document.us.numbers).toEqual([0, 99]);
  });

  it('an unknown key is refused without being quoted', async () => {
    const { video, document } = await newSettings();
    const changed = {
      ...document,
      Zed: 1,
      us: { ...document.us, Yan: 1 },
      // The only places where a key is made up by whoever writes the settings
      tuning: { Xia: 'much', '12': 'much' },
      field: {
        length_m: 60,
        width_m: 40,
        snap_lines: [],
        marks: { Wim: { x: 1, y: 2 }, '34': { x: 'far', y: 2 } },
      },
    };

    const problems = problemsOf(changed, document);

    expect(problems).toEqual(
      expect.arrayContaining([
        'the file: has a key that is not known',
        'us: has a key that is not known',
        'tuning: must be number',
        'field.marks.x: must be number',
      ]),
    );
    expect(problems.some((line) => line.startsWith('field.marks: '))).toBe(
      true,
    );
    // A made-up key of digits could be a shirt number
    expect(problems.join()).not.toMatch(/12|34/);
    const refusal = await settings.save(video.id, changed).catch((e) => e);
    expect(refusal).toBeInstanceOf(SettingsError);
    expect(JSON.stringify([refusal.message, refusal.extensions])).not.toMatch(
      /Zed|Yan|Xia|Wim/,
    );
    expect(await stored(video.id)).toBeNull();
  });

  it('says where and why, without quoting the value', async () => {
    const { document } = await newSettings();

    expect(
      problemsOf(
        {
          ...document,
          players_on_field: 'Zed',
          us: { numbers: [123] },
          halves: { halftime_s: 'Yan' },
          field: 'Xia',
        },
        document,
      ),
    ).toEqual([
      'players_on_field: must be integer',
      "us: must have required property 'display_name'",
      'us.numbers.0: must be <= 99',
      'field: must be object',
      'halves.halftime_s: must be number',
    ]);
  });

  it('sources cannot be changed', async () => {
    const { video, document } = await newSettings();
    await settings.save(video.id, document);

    for (const change of [
      { sources: ['part-1.mov'] },
      { sources: ['part-2.mkv', 'part-1.mov'] },
      { game_id: randomUUID() },
    ]) {
      const [key] = Object.keys(change);
      await expect(
        settings.save(video.id, { ...document, ...change }),
      ).rejects.toMatchObject({
        extensions: {
          code: 'BAD_USER_INPUT',
          problems: [`${key}: cannot be changed`],
        },
      });
    }
    expect((await stored(video.id))?.document).toEqual(document);
  });

  it('takes settings without what has a default', async () => {
    const { video, document } = await newSettings();
    const bare = {
      game_id: document.game_id,
      sources: document.sources,
      us: { display_name: 'Lions' },
      them: { display_name: 'Bears' },
    };

    await settings.save(video.id, bare);

    expect(await stored(video.id)).toMatchObject({
      document: bare,
      schemaVersion: 1,
    });
  });

  it('saving again replaces the settings of the video', async () => {
    const { video, document } = await newSettings();
    await settings.save(video.id, document);
    const clips = [{ id: 'first', label: 'Goal', start_s: 1, length_s: 5 }];

    await settings.save(video.id, { ...document, clips });

    expect(
      await dataSource.getRepository(GameSettings).countBy({
        videoId: video.id,
      }),
    ).toBe(1);
    expect((await stored(video.id))?.document).toEqual({ ...document, clips });
  });

  it("saves as part of the caller's transaction", async () => {
    let videoId = '';

    await expect(
      dataSource.transaction(async (manager) => {
        // Not committed yet, so only this transaction can see it
        const video = await manager.save(Video, {
          gameId: game.id,
          teamId: ours,
          ownerId: randomUUID(),
          files: [{ key: 'part-1.mp4', size: 1, uploaded: false }],
          state: VideoState.UPLOADING,
        });
        videoId = video.id;
        await settings.save(
          video.id,
          settings.create(video, game, []),
          manager,
        );
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');

    expect(await stored(videoId)).toBeNull();
  });
});
