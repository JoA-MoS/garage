import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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
