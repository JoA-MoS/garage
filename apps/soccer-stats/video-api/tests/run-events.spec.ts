import { setTimeout as delay } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { PubSub } from 'graphql-subscriptions';

import { RunEvents } from '../src/runs/run-events';

describe('RunEvents', () => {
  let events: RunEvents;
  let publish: jest.SpyInstance;
  let sentAt: number[];

  beforeEach(() => {
    const pubSub = new PubSub();
    sentAt = [];
    publish = jest.spyOn(pubSub, 'publish').mockImplementation(async () => {
      sentAt.push(Date.now());
    });
    events = new RunEvents(pubSub);
  });
  afterEach(async () => {
    await events.onModuleDestroy();
    jest.restoreAllMocks();
  });

  const sent = async (count: number) => {
    while (publish.mock.calls.length < count) await delay(5);
  };
  const runsSent = () => publish.mock.calls.map(([, { runId }]) => runId);

  it('sends the first change at once, and one more for all that follow', async () => {
    for (let i = 0; i < 100; i++) events.changed('one');
    expect(publish).toHaveBeenCalledTimes(1);

    await sent(2);
    expect(sentAt[1] - sentAt[0]).toBeGreaterThanOrEqual(990);
    // Nothing is left to send
    await delay(1_100);
    expect(publish).toHaveBeenCalledTimes(2);

    // And the next one goes at once again
    events.changed('one');
    expect(publish).toHaveBeenCalledTimes(3);
  });

  it('counts each run by itself', () => {
    events.changed('one');
    events.changed('two');
    events.changed('one');

    expect(runsSent()).toEqual(['one', 'two']);
  });

  it('keeps nothing of a run that no longer changes', async () => {
    events.changed('one');
    expect(events['recent'].size).toBe(1);

    await delay(1_100);
    expect(events['recent'].size).toBe(0);
  });

  it('does not keep the process alive', async () => {
    const timers = () =>
      process.getActiveResourcesInfo().filter((name) => name === 'Timeout')
        .length;
    const before = timers();

    events.changed('one');
    // Until it waits for the second to pass
    await new Promise(setImmediate);

    expect(timers()).toBe(before);
  });

  it('sends a change again that could not be sent, and logs only the id', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    publish.mockRejectedValueOnce(new Error('secret-message'));

    expect(() => events.changed('one')).not.toThrow();
    await sent(2);

    expect(runsSent()).toEqual(['one', 'one']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('run one');
    expect(warn.mock.calls[0][0]).not.toContain('secret-message');
  });

  it('sends what is left when it stops, and nothing after', async () => {
    events.changed('one');
    events.changed('one');
    events.changed('two');

    await events.onModuleDestroy();
    expect(runsSent()).toEqual(['one', 'two', 'one']);

    events.changed('one');
    await delay(1_100);
    expect(publish).toHaveBeenCalledTimes(3);
  });

  it('stops listening if it can only half begin to', async () => {
    const pubSub = new PubSub();
    const subscribe = pubSub.subscribe.bind(pubSub);
    jest
      .spyOn(pubSub, 'subscribe')
      .mockImplementationOnce(subscribe)
      .mockRejectedValueOnce(new Error('no connection'));

    await expect(new RunEvents(pubSub).watch('one')).rejects.toThrow(
      'no connection',
    );
    expect(pubSub['subscriptions']).toEqual({});
  });
});
