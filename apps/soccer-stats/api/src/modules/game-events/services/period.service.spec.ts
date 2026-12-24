import { GameEvent } from '../../../entities/game-event.entity';
import { GameTimingService } from '../../games/game-timing.service';

import { EventCoreService } from './event-core.service';
import { LineupService } from './lineup.service';
import { PeriodService } from './period.service';

describe('PeriodService.createGameRosterForNextPeriod', () => {
  const rosterPositions = async (positions: (string | null)[]) => {
    const save = jest.fn();
    const service = new PeriodService(
      {
        gameEventsRepository: {
          find: jest
            .fn()
            .mockResolvedValue(
              positions.map((position, i) => ({ playerId: `p${i}`, position })),
            ),
          create: (event: Partial<GameEvent>) => event,
          save,
        },
        gameTeamsRepository: {
          findOne: jest.fn().mockResolvedValue({ id: 'gt-1', gameId: 'g-1' }),
        },
        getEventTypeByName: (name: string) => ({ id: name, name }),
      } as unknown as EventCoreService,
      {} as LineupService,
      {} as GameTimingService,
    );
    await service.createGameRosterForNextPeriod('gt-1', '2', 'user', 'end-1');
    return save.mock.calls[0][0].map((e: GameEvent) => e.position);
  };

  it('keeps positions from the previous period', async () => {
    expect(await rosterPositions(['GK', 'ST'])).toEqual(['GK', 'ST']);
  });

  it('keeps players on the field when positions are not tracked', async () => {
    // A null position would mean "on the bench" for the whole next half
    expect(await rosterPositions([null, null])).toEqual(['FIELD', 'FIELD']);
  });
});

describe('PeriodService.setSecondHalfLineup', () => {
  it('announces the events it deletes when the lineup is set again', async () => {
    const publishDeletedEvents = jest.fn();
    const previous = [{ id: 'old-sub-in', gameId: 'g-1' }];
    const find = jest.fn().mockResolvedValueOnce(previous);
    find.mockResolvedValueOnce([{ id: 'new-sub-in' }]);
    const gameEventsRepository = {
      find,
      create: (event: Partial<GameEvent>) => event,
      save: jest.fn().mockResolvedValue([{ id: 'new-sub-in' }]),
      // As TypeORM does
      remove: jest.fn(async (events: Partial<GameEvent>[]) =>
        events.forEach((e) => delete e.id),
      ),
      manager: {
        transaction: (run: (manager: object) => unknown) =>
          run({ getRepository: () => gameEventsRepository }),
      },
    };
    const service = new PeriodService(
      {
        gameEventsRepository,
        gameTeamsRepository: {
          findOne: jest.fn().mockResolvedValue({
            id: 'gt-1',
            game: { id: 'g-1', status: 'HALFTIME' },
          }),
        },
        getEventTypeByName: (name: string) => ({ id: name, name }),
        ensurePlayerInfoProvided: jest.fn(),
        publishGameEvent: jest.fn(),
        publishDeletedEvents,
      } as unknown as EventCoreService,
      {} as LineupService,
      {} as GameTimingService,
    );

    await service.setSecondHalfLineup(
      { gameTeamId: 'gt-1', lineup: [{ playerId: 'p1', position: 'GK' }] },
      'user',
    );

    expect(publishDeletedEvents).toHaveBeenCalledWith('g-1', ['old-sub-in']);
  });
});
