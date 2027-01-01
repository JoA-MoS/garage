import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FilmRun } from '../film-operations';
import { aRun, aStep, fakeFilmApi, refusal } from '../testing/fake-film';

import { StepPanel } from './step-panel';
import { usePictureLink, useRun, useSteady } from './use-run';

describe('a run that is followed', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const follow = async (run: FilmRun) => {
    let now = run;
    const fake = fakeFilmApi({ FilmRun: () => ({ run: now }) });
    const api = {
      ...fake,
      update: (next: FilmRun) => fake.update((now = next)),
    };
    const { result } = renderHook(() => useRun('run'), {
      wrapper: ({ children }) => api.wrap(children),
    });
    await waitFor(() => expect(result.current.run).not.toBeNull());
    return { api, result };
  };
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const at = (done: number) =>
    aRun({
      steps: [
        aStep('a', {
          state: 'RUNNING',
          progress: {
            __typename: 'StepProgress',
            done,
            total: 100,
            note: '',
          },
        }),
      ],
    });

  it('changes with each update, without another query', async () => {
    const { api, result } = await follow(at(1));
    await api.update(at(71));

    expect(result.current.run?.steps[0].progress?.done).toBe(71);
    expect(api.asked('FilmRun')).toEqual([{ id: 'run' }]);
  });

  it('is silent after 75 s without an update, and keeps its last state', async () => {
    const { api, result } = await follow(at(1));
    await pass(50_000);
    await api.update(at(2));
    await pass(70_000);
    expect(result.current.isSilent).toBe(false);

    await pass(6_000);
    expect(result.current.isSilent).toBe(true);
    expect(result.current.run?.steps[0].progress?.done).toBe(2);

    await api.update(at(2)); // also one without news
    expect(result.current.isSilent).toBe(false);
  });

  it.each(['DONE', 'FAILED', 'CANCELLED'] as const)(
    'is never silent when it is %s',
    async (state) => {
      const { result } = await follow(aRun({ state }));
      await pass(300_000);
      expect(result.current.isSilent).toBe(false);
    },
  );

  it('asks again when it has been silent, for what it missed', async () => {
    const { api } = await follow(at(1));
    await pass(76_000);
    expect(api.asked('FilmRun')).toHaveLength(2);
  });

  it('follows it again when the updates have ended', async () => {
    const { api, result } = await follow(at(1));
    await api.endUpdates();
    expect(api.isWatched).toBe(false);

    await pass(76_000);
    await api.update(at(5));
    expect(result.current.run?.steps[0].progress?.done).toBe(5);
    expect(result.current.isSilent).toBe(false);
  });

  it('says what went wrong', async () => {
    const api = fakeFilmApi({ FilmRun: () => refusal('FORBIDDEN') });
    const { result } = renderHook(() => useRun('run'), {
      wrapper: ({ children }) => api.wrap(children),
    });
    await waitFor(() => expect(result.current.error).toBeDefined());
    expect(result.current.run).toBeNull();
  });
});

describe('a link that is in use', () => {
  it('stays until what it leads to is another', () => {
    const { result, rerender } = renderHook(
      ({ key, link }) => useSteady(key, link),
      { initialProps: { key: 'a', link: '/a?1' } },
    );
    rerender({ key: 'a', link: '/a?2' });
    expect(result.current).toBe('/a?1');
    rerender({ key: 'b', link: '/b?3' });
    expect(result.current).toBe('/b?3');
    rerender({ key: 'b', link: '/b?4' });
    expect(result.current).toBe('/b?3');
  });

  it('to a picture is another for each owner, and else the same', () => {
    const { result, rerender } = renderHook(
      ({ owner, link }) => usePictureLink(owner, link),
      { initialProps: { owner: 'first', link: '/a.jpg?expires=1' } },
    );
    const first = result.current;
    rerender({ owner: 'first', link: '/a.jpg?expires=2' });
    expect(result.current).toBe(first);
    // The same file, made anew in the same hour
    rerender({ owner: 'second', link: '/a.jpg?expires=1' });
    expect(result.current).not.toBe(first);
  });

  it('stays through ten updates of a run', () => {
    const api = fakeFilmApi({});
    const panel = (n: number) => {
      const step = aStep('a', {
        state: 'DONE',
        pictures: [`/api/film/media/a/b/c.jpg?expires=${n}&signature=${n}`],
      });
      return api.wrap(<StepPanel run={aRun({ steps: [step] })} step={step} />);
    };
    const { rerender } = render(panel(0));
    for (let n = 1; n <= 10; n++) rerender(panel(n));
    expect(screen.getByRole('img').getAttribute('src')).toMatch(/expires=0&/);
  });
});
