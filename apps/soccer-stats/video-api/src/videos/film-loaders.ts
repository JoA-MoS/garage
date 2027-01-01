import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import { DataSource, In, IsNull, Not } from 'typeorm';

import {
  GameSettings,
  Question,
  Run,
  StepRun,
  Video,
  Worker,
} from '../entities';
import { secondsPerMinute } from '../runs/expected-time';

/** How long after its last call a worker still counts as there. */
const SEEN_SECONDS = 60;

/**
 * Loads what hangs on videos and runs, for all items of a list in one query.
 *
 * These only batch and keep nothing. So one set serves every request, and a
 * live update or a second mutation in a request reads the rows as they are now.
 * They check nobody's access: ask only for what belongs to a checked video, and
 * check each of `videosOfGame`.
 */
@Injectable()
export class FilmLoaders {
  constructor(private readonly dataSource: DataSource) {}

  /** By game, the latest first: those of both teams. */
  readonly videosOfGame = batch<string, Video[]>(async (ids) => {
    const found = await this.dataSource.manager.find(Video, {
      where: { gameId: In(ids) },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return (id) => found.filter(({ gameId }) => gameId === id);
  });

  /** By video. */
  readonly settings = batch<string, GameSettings | undefined>(async (ids) => {
    const found = await this.dataSource.manager.findBy(GameSettings, {
      videoId: In(ids),
    });
    const byVideo = new Map(found.map((one) => [one.videoId, one]));
    return (id) => byVideo.get(id);
  });

  /** By video, the latest first. */
  readonly runs = batch<string, Run[]>(async (ids) => {
    const found = await this.dataSource.manager.find(Run, {
      where: { videoId: In(ids) },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return (id) => found.filter(({ videoId }) => videoId === id);
  });

  /**
   * By run, in the order of the pipeline. Each with its run, read in the same
   * statement: a claim writes both, and the caller's own copy of the run may be
   * from before it.
   */
  readonly steps = batch<string, StepRun[]>(async (ids) => {
    const found = await this.dataSource.manager.find(StepRun, {
      where: { runId: In(ids) },
      relations: { run: true },
      order: { position: 'ASC' },
    });
    return (id) => found.filter(({ runId }) => runId === id);
  });

  /** By step of a run: the last one it asked, which replaces any before it. */
  readonly question = batch<string, Question | null>(async (ids) => {
    const found = await this.dataSource.manager
      .createQueryBuilder(Question, 'question')
      .distinctOn(['question.stepRunId'])
      .where('question.stepRunId IN (:...ids)', { ids })
      .orderBy('question.stepRunId')
      .addOrderBy('question.createdAt', 'DESC')
      .getMany();
    const byStep = new Map(found.map((one) => [one.stepRunId, one]));
    return (id) => byStep.get(id) ?? null;
  });

  /** By video: the runs that asked something again, the latest first. */
  readonly asksAgain = batch<string, Run[]>(async (ids) => {
    const found = await this.dataSource.manager.find(Run, {
      where: { videoId: In(ids), replaced: Not(IsNull()) },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return (id) => found.filter(({ videoId }) => videoId === id);
  });

  /** By `timingKey`: seconds for a minute of film, or null if never timed. */
  readonly pace = batch<string, number | null>(async (keys) => {
    const found = await secondsPerMinute(this.dataSource.manager, keys);
    return (key) => found.get(key) ?? null;
  });

  private readonly workerSeen = batch<'any', boolean>(async () => {
    const isSeen = await this.dataSource.manager
      .createQueryBuilder(Worker, 'worker')
      .where(
        `worker.lastSeenAt > clock_timestamp() - interval '${SEEN_SECONDS} seconds'`,
      )
      .getExists();
    return () => isSeen;
  });

  /** Whether any worker is there. */
  isWorkerSeen(): Promise<boolean> {
    return this.workerSeen.load('any');
  }
}

/** @param load finds everything for these keys, and gives what belongs to one */
const batch = <Key, Value>(
  load: (keys: Key[]) => Promise<(key: Key) => Value>,
) =>
  new DataLoader<Key, Value>(
    async (keys) => {
      const valueOf = await load([...new Set(keys)]);
      return keys.map(valueOf);
    },
    { cache: false },
  );
