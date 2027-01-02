import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { FilmStep } from '../film-operations';
import {
  aQuestion,
  aRun,
  aStep,
  aVideo,
  fakeFilmApi,
} from '../testing/fake-film';

import { RunView } from './run-view';

describe('the step that is open by itself', () => {
  const asks = (stepId: string, label: string): FilmStep =>
    aStep(stepId, {
      label,
      state: 'NEEDS_INPUT',
      question: aQuestion('another_kind', {
        id: `about-${stepId}`,
        message: `About ${label}`,
      }),
    });
  const runs = (stepId: string, label: string) =>
    aStep(stepId, { label, state: 'RUNNING' });
  const inRun = (...steps: FilmStep[]) => aRun({ steps });
  const panel = (label: string) =>
    screen.queryByRole('region', { name: label });

  const show = async () => {
    const first = inRun(runs('field', 'Field'), asks('groups', 'Kits'));
    const api = fakeFilmApi({
      FilmRun: () => ({ run: first }),
      FilmVideo: () => ({ video: aVideo() }),
    });
    api.render(<RunView runId="run" />);
    await screen.findByText('About Kits');
    return api;
  };

  it('stays open when an earlier step asks too', async () => {
    const api = await show();
    await api.update(inRun(asks('field', 'Field'), asks('groups', 'Kits')));
    expect(panel('Kits')).not.toBeNull();
    expect(panel('Field')).toBeNull();
  });

  it('makes way for the next question once it is answered', async () => {
    const api = await show();
    await api.update(inRun(asks('field', 'Field'), asks('groups', 'Kits')));
    await api.update(inRun(asks('field', 'Field'), runs('groups', 'Kits')));
    expect(panel('Field')).not.toBeNull();
  });

  it('gives way to a step that the coach opens', async () => {
    const api = await show();
    fireEvent.click(screen.getByRole('button', { name: /^Field / }));
    expect(panel('Field')).not.toBeNull();
    await api.update(inRun(runs('field', 'Field'), asks('groups', 'Kits')));
    expect(panel('Field')).not.toBeNull();
  });
});

describe('Replay', () => {
  const drawn = ['/media/video/tracks/pictures/1.jpg'];
  const show = async (...steps: FilmStep[]) => {
    const onDone = vi.fn();
    const run = aRun({ state: 'DONE', steps });
    const api = fakeFilmApi({ FilmRun: () => ({ run }) });
    api.render(<RunView runId="run" onDone={onDone} />);
    await screen.findByText(/^Done · took/);
    return { api, run, onDone };
  };
  const offers = () =>
    ['Prepare Replay', 'Make the missing pictures'].filter((name) =>
      screen.queryByRole('button', { name }),
    );

  it('can be prepared for film from before it was there', async () => {
    await show(
      aStep('tracks', { state: 'DONE', pictures: [] }),
      aStep('viewer', { state: 'DONE' }),
    );
    expect(offers()).toEqual(['Prepare Replay']);
  });

  it.each(['DONE', 'REUSED'] as const)(
    'is not offered again once its step is %s',
    async (state) => {
      await show(
        aStep('tracks', { state: 'DONE', pictures: drawn }),
        aStep('replay', { state }),
      );
      expect(offers()).toEqual([]);
    },
  );

  it('leaves the offer of pictures as it was', async () => {
    await show(
      aStep('tracks', { state: 'DONE' }),
      aStep('replay', { state: 'DONE' }),
    );
    expect(offers()).toEqual(['Make the missing pictures']);
  });

  it('tells when a run that is watched is done, and not before', async () => {
    const onDone = vi.fn();
    const api = fakeFilmApi({ FilmRun: () => ({ run: aRun() }) });
    api.render(<RunView runId="run" onDone={onDone} />);
    await screen.findByText(/^Running/);
    expect(onDone).not.toHaveBeenCalled();
    const done = aRun({ state: 'DONE' });
    await api.update(done);
    await api.update(done);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does not tell it of a run that was done before', async () => {
    const { onDone } = await show(aStep('replay', { state: 'DONE' }));
    expect(onDone).not.toHaveBeenCalled();
  });
});
