import { describe, expect, it } from 'vitest';

import { compareMatchEventsLatestFirst, linkEvents } from './match-events';

const ev = (
  id: string,
  period: string,
  periodSecond: number,
  parentEventId: string | null = null,
) => ({ id, period, periodSecond, parentEventId });

const pairs = (links: Map<string, { id: string }>) =>
  Object.fromEntries([...links].map(([k, v]) => [k, v.id]));

describe('linkEvents', () => {
  it('pairs by the recorded link, even for events at the same second', () => {
    const outs = [ev('outA', '1', 300), ev('outB', '1', 300)];
    const ins = [ev('inB', '1', 300, 'outB'), ev('inA', '1', 300, 'outA')];
    expect(pairs(linkEvents(outs, ins))).toEqual({ outA: 'inA', outB: 'inB' });
  });

  it('does not give a goal the assist from the same time in the other half', () => {
    const goals = [ev('g1', '1', 300), ev('g2', '2', 300)];
    expect(pairs(linkEvents(goals, [ev('a2', '2', 300, 'g2')]))).toEqual({
      g2: 'a2',
    });
    // Same without a recorded link
    expect(pairs(linkEvents(goals, [ev('a2', '2', 300)]))).toEqual({
      g2: 'a2',
    });
  });

  it('pairs the two halves of a swap once', () => {
    const linked = [ev('s1', '1', 60), ev('s2', '1', 60, 's1')];
    expect(pairs(linkEvents(linked, linked))).toEqual({ s1: 's2' });
    const unlinked = [ev('s1', '1', 60), ev('s2', '1', 60)];
    expect(pairs(linkEvents(unlinked, unlinked))).toEqual({ s1: 's2' });
  });

  it('leaves a player who went off alone unpaired', () => {
    expect(linkEvents([ev('out', '1', 300)], [ev('in', '1', 301)]).size).toBe(
      0,
    );
  });
});

describe('compareMatchEventsLatestFirst', () => {
  it('orders by game time, not by when the event was recorded', () => {
    const at = (s: number) => new Date(Date.UTC(2026, 9, 1, 10, 0, s));
    const events = [
      // Added after the match
      { id: 'late-added', period: '1', periodSecond: 100, createdAt: at(50) },
      { id: 'second-half', period: '2', periodSecond: 60, createdAt: at(20) },
      { id: 'first-half', period: '1', periodSecond: 900, createdAt: at(10) },
      { id: 'overtime', period: 'OT1', periodSecond: 5, createdAt: at(30) },
      { id: 'same-later', period: '2', periodSecond: 60, createdAt: at(21) },
    ].map((e) => ({ ...e, createdAt: e.createdAt.toISOString() }));

    expect(events.sort(compareMatchEventsLatestFirst).map((e) => e.id)).toEqual(
      ['overtime', 'same-later', 'second-half', 'first-half', 'late-added'],
    );
  });
});
