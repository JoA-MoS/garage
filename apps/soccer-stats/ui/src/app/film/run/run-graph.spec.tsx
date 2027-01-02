import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilmPage } from '../film-page';
import type { FilmRun, FilmStep } from '../film-operations';
import type { Answers } from '../testing/fake-film';
import {
  aPage,
  aRun,
  aStep,
  aVideo,
  fakeFilmApi,
  refusal,
} from '../testing/fake-film';

import { RunGraph } from './run-graph';

const NOW = Date.parse('2030-01-02T11:21:30Z');
const progress = (done: number, total: number | null, note: string) => ({
  __typename: 'StepProgress' as const,
  done,
  total,
  note,
});

describe('the pipeline on the Film page', () => {
  let isNarrow: boolean;
  beforeEach(() => {
    isNarrow = false;
    vi.stubGlobal('matchMedia', () => ({
      matches: isNarrow,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    document.title = 'Soccer';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const show = async (run: FilmRun, answers: Answers = {}) => {
    const { id, state, createdAt } = run;
    const video = aVideo({
      runs: [{ __typename: 'Run', id, state, createdAt }],
    });
    const api = fakeFilmApi({
      FilmPage: () => aPage({ videos: [video] }),
      FilmRun: () => ({ run }),
      ...answers,
    });
    const view = api.render(<FilmPage gameId="game" userId="user" />);
    await screen.findByRole('region', { name: 'Processing' });
    return { ...view, api };
  };
  const showStep = async (
    changes: Partial<FilmStep>,
    answers?: Answers,
    runChanges: Partial<FilmRun> = {},
  ) => {
    const step = aStep('a', { label: 'Find the ball', ...changes });
    const view = await show(aRun({ steps: [step], ...runChanges }), answers);
    return { ...view, step };
  };
  const button = (name: RegExp) => screen.getByRole('button', { name });
  const open = (name = /Find the ball/) => {
    fireEvent.click(button(name));
    return within(screen.getByRole('region', { name: 'Find the ball' }));
  };

  it.each([
    ['WAITING', 'Waiting'],
    ['READY', 'Ready'],
    ['RUNNING', 'Running'],
    ['NEEDS_INPUT', 'Needs you'],
    ['DONE', 'Done'],
    ['REUSED', 'Reused'],
    ['FAILED', 'Failed'],
    ['CANCELLED', 'Cancelled'],
  ] as const)('shows %s as "%s"', async (state, word) => {
    await showStep({ state });
    expect(button(/Find the ball/).textContent).toContain(word);
  });

  it('has a sign of its own for each state', async () => {
    const states = [
      'WAITING',
      'READY',
      'RUNNING',
      'NEEDS_INPUT',
      'DONE',
      'REUSED',
      'FAILED',
      'CANCELLED',
    ] as const;
    await show(aRun({ steps: states.map((state) => aStep(state, { state })) }));
    const signs = screen
      .getAllByTestId('step-sign')
      .map(({ textContent }) => textContent);
    expect(new Set(signs).size).toBe(states.length);
  });

  it('shows how far a step is', async () => {
    await showStep({ state: 'RUNNING', progress: progress(71, 100, '') });
    expect(button(/Find the ball/).textContent).toContain('71%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '71',
    );
  });

  it('shows no percentage when the end is not known', async () => {
    await showStep({
      state: 'RUNNING',
      progress: progress(71, null, 'Reading the film'),
    });
    const text = button(/Find the ball/).textContent;
    expect(text).toContain('Running');
    expect(text).toContain('Reading the film');
    expect(text).not.toContain('%');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('tries a failed step again', async () => {
    const { api } = await showStep(
      { state: 'FAILED', error: 'The film has no sound.' },
      { FilmRerunFrom: () => ({ rerunFrom: aRun({ id: 'next' }) }) },
      { state: 'FAILED' },
    );
    const panel = open();
    expect(panel.getByText('The film has no sound.')).toBeTruthy();

    fireEvent.click(panel.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(api.asked('FilmRerunFrom')).toEqual([
        { runId: 'run', stepId: 'a' },
      ]),
    );
    // The page reads which run is the newest now
    await waitFor(() => expect(api.asked('FilmPage')).toHaveLength(2));
  });

  it('offers no new try while the run goes on', async () => {
    await showStep({ state: 'FAILED', error: 'No.' });
    expect(open().queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says why it could not try again', async () => {
    await showStep(
      { state: 'FAILED', error: 'No.' },
      { FilmRerunFrom: () => refusal('RUN_IN_PROGRESS') },
      { state: 'FAILED' },
    );
    fireEvent.click(open().getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/already being processed/)).toBeTruthy();
  });

  it('shows each warning, and that there are some', async () => {
    await showStep({ state: 'DONE', warnings: ['Little light', 'Much wind'] });
    expect(button(/Find the ball.*2 warnings/)).toBeTruthy();
    const panel = open();
    expect(panel.getByText('Little light')).toBeTruthy();
    expect(panel.getByText('Much wind')).toBeTruthy();
  });

  it('shows the pictures of a finished step, and opens each', async () => {
    const link = '/api/film/media/v/prepare/panorama.jpg?expires=1&signature=x';
    await showStep({ state: 'DONE', pictures: [link] });
    const panel = open();
    expect(panel.getByRole('img').getAttribute('src')).toBe(`${link}&of=run`);
    expect(panel.getByRole('link').getAttribute('href')).toBe(`${link}&of=run`);
    expect(panel.getByRole('link').getAttribute('target')).toBe('_blank');
  });

  describe('making the missing pictures', () => {
    const DRAWN = '/api/film/media/v/a/pictures/1.jpg?expires=1&signature=x';
    const OWN = '/api/film/media/v/a/sheet.jpg?expires=1&signature=x';
    const offer = () =>
      screen.queryByRole('button', { name: 'Make the missing pictures' });
    const finished = (pictures: string[], state: FilmRun['state'] = 'DONE') =>
      aRun({
        state,
        steps: [
          aStep('a', { state: 'DONE', pictures }),
          aStep('replay', { state: 'DONE' }),
        ],
      });

    it('is offered for a finished run from before there were any', async () => {
      const begin = vi.fn(() => ({ startRun: aRun({ id: 'new' }) }));
      await show(finished([OWN]), { FilmStartRun: begin });
      fireEvent.click(offer() as HTMLElement);
      await waitFor(() =>
        expect(begin).toHaveBeenCalledWith({ videoId: 'video' }),
      );
    });

    it('is not offered when there are some', async () => {
      await show(finished([OWN, DRAWN]));
      expect(offer()).toBeNull();
    });

    it.each(['RUNNING', 'NEEDS_INPUT', 'FAILED', 'CANCELLED'] as const)(
      'is not offered for a run that is %s',
      async (state) => {
        await show(finished([], state));
        expect(offer()).toBeNull();
      },
    );
  });

  it('says what the step does and how long it took', async () => {
    await showStep({ state: 'DONE', duration: 185 });
    const panel = open();
    expect(panel.getByText('Does a.')).toBeTruthy();
    expect(panel.getByText(/3 min/)).toBeTruthy();
  });

  it('says how long a step still needs, in its box and its panel', async () => {
    await showStep({
      state: 'RUNNING',
      progress: progress(50, 100, 'frames'),
      expectedSeconds: 600,
    });
    expect(button(/Find the ball.*50%.*about 5 min left/)).toBeTruthy();
    expect(open().getByText(/about 5 min left/)).toBeTruthy();
  });

  it('says how to start the processing computer', async () => {
    await show(aRun({ waitingForWorker: true }));
    expect(
      screen.getByText(/Waiting for the processing computer/),
    ).toBeTruthy();
    expect(
      screen.getByText('pnpm nx serve soccer-stats-video-worker'),
    ).toBeTruthy();
  });

  it('says that it has not begun', async () => {
    await show(aRun({ state: 'QUEUED', startedAt: null }));
    const region = screen.getByRole('region', { name: 'Processing' });
    expect(within(region).getByText('Waiting to begin')).toBeTruthy();
  });

  describe('when it needs the coach', () => {
    const steps = [
      aStep('a', { label: 'First', state: 'DONE' }),
      aStep('b', { label: 'Second', state: 'NEEDS_INPUT', needs: ['a'] }),
    ];

    it('opens the step, and says so in the tab', async () => {
      const { unmount } = await show(aRun({ state: 'NEEDS_INPUT', steps }));
      expect(screen.getByRole('region', { name: 'Second' })).toBeTruthy();
      expect(document.title).toMatch(/^Film needs you/);
      unmount();
      expect(document.title).toBe('Soccer');
    });

    it('leaves open what the coach has opened', async () => {
      const running = [steps[0], { ...steps[1], state: 'RUNNING' as const }];
      const { api } = await show(aRun({ steps: running }));
      fireEvent.click(button(/First/));
      await api.update(aRun({ state: 'NEEDS_INPUT', steps }));
      expect(screen.getByRole('region', { name: 'First' })).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Second' })).toBeNull();
    });
  });

  it('can be cancelled, after one more question', async () => {
    const { api } = await show(aRun(), {
      FilmCancelRun: () => ({ cancelRun: aRun({ state: 'CANCELLED' }) }),
    });
    expect(screen.getByText('Running · 21 min so far')).toBeTruthy();

    fireEvent.click(button(/^Cancel$/));
    expect(api.asked('FilmCancelRun')).toEqual([]);
    fireEvent.click(button(/^Yes, cancel$/));

    await waitFor(() =>
      expect(api.asked('FilmCancelRun')).toEqual([{ id: 'run' }]),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Cancel$/ })).toBeNull(),
    );
  });

  it('offers to process again what was cancelled', async () => {
    const { api } = await show(aRun({ state: 'CANCELLED' }), {
      FilmStartRun: () => ({ startRun: aRun({ id: 'next' }) }),
    });
    fireEvent.click(button(/^Process again$/));
    await waitFor(() =>
      expect(api.asked('FilmStartRun')).toEqual([{ videoId: 'video' }]),
    );
  });

  it('says that it has lost the connection, over the last state', async () => {
    vi.mocked(Date.now).mockRestore();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await showStep({ state: 'RUNNING' });
    await act(() => vi.advanceTimersByTimeAsync(76_000));
    expect(screen.getByText(/Reconnecting/)).toBeTruthy();
    expect(button(/Find the ball/)).toBeTruthy();
    vi.useRealTimers();
  });

  it('is a list in order on a small screen', async () => {
    isNarrow = true;
    await show(
      aRun({
        steps: [aStep('a'), aStep('b', { needs: ['a'] }), aStep('c')],
      }),
    );
    expect(screen.queryByTestId('step-lines')).toBeNull();
    expect(
      screen
        .getAllByRole('button', { name: /^Step/ })
        .map(({ textContent }) => textContent?.match(/Step \w/)?.[0]),
    ).toEqual(['Step a', 'Step b', 'Step c']);
  });

  it('draws the lines on a larger one', async () => {
    await show(aRun({ steps: [aStep('a'), aStep('b', { needs: ['a'] })] }));
    expect(
      screen.getByTestId('step-lines').querySelectorAll('path'),
    ).toHaveLength(1);
  });

  it('draws nothing before the run has its steps', () => {
    const { container } = render(<RunGraph steps={[]} onOpen={vi.fn()} />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
