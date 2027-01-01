import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FilmPage } from '../film-page';
import type { FilmRun, FilmStep } from '../film-operations';
import { stepsAfter } from '../run/graph-layout';
import type { Answers } from '../testing/fake-film';
import {
  aPage,
  aQuestion,
  aRun,
  aStep,
  aVideo,
  fakeFilmApi,
  refusal,
} from '../testing/fake-film';

const steps = (changes: Partial<FilmStep> = {}) => [
  aStep('panorama', { label: 'Panorama', state: 'DONE' }),
  aStep('field', { label: 'Field', state: 'DONE', needs: ['panorama'] }),
  aStep('groups', { label: 'Kits', state: 'DONE' }),
  aStep('camera', { label: 'Camera', state: 'DONE', needs: ['field'] }),
  aStep('halves', {
    label: 'Halves',
    state: 'DONE',
    needs: ['camera', 'groups'],
    ...changes,
  }),
  aStep('tracks', { label: 'Tracks', state: 'DONE', needs: ['halves'] }),
];
const FIELD = {
  length_m: 71.4,
  width_m: 47.35,
  marks: { c_nl: { x: 1, y: 1 }, c_nr: { x: 2, y: 2 } },
  marks_panorama: 'pano',
};
const HALVES = { halftime_s: 2070, one_half: false, us_defends_first: 'left' };

describe('the steps that run again', () => {
  it('are all that need it, also through others, in order', () => {
    expect(stepsAfter(steps(), 'field')).toEqual([
      'camera',
      'halves',
      'tracks',
    ]);
    expect(stepsAfter(steps(), 'tracks')).toEqual([]);
  });
});

describe('changing an earlier answer', () => {
  const show = async (
    label: string,
    document: object,
    {
      run = aRun({ state: 'DONE', steps: steps() }),
      ...answers
    }: { run?: FilmRun } & Record<string, unknown> = {},
  ) => {
    const now = { run, version: 4 };
    const video = () =>
      aVideo({
        settings: {
          __typename: 'VideoSettings',
          version: now.version,
          document,
        },
        runs: [
          {
            __typename: 'Run',
            id: now.run.id,
            state: now.run.state,
            createdAt: now.run.createdAt,
          },
        ],
      });
    const api = fakeFilmApi({
      FilmPage: () => aPage({ videos: [video()] }),
      FilmRun: () => ({ run: now.run }),
      FilmVideo: () => ({ video: video() }),
      ...(answers as Answers),
    });
    api.render(<FilmPage gameId="game" userId="user" />);
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`^${label} `) }),
    );
    const panel = within(await screen.findByRole('region', { name: label }));
    return { api, now, panel };
  };
  type Panel = Awaited<ReturnType<typeof show>>['panel'];
  const press = async (panel: Panel, name: string) =>
    fireEvent.click(await panel.findByRole('button', { name }));

  describe('shows what was used', () => {
    it('for the field', async () => {
      const { panel } = await show('Field', { field: FIELD });
      expect(
        await panel.findByText('Used: 71.4 × 47.35 m, 2 points'),
      ).toBeTruthy();
    });

    it('for the kits', async () => {
      const { panel } = await show('Kits', {
        groups: [
          { id: 0, means: 'us' },
          { id: 1, means: 'them' },
          { id: 2, means: null },
          { id: 4, means: 'us' },
        ],
      });
      expect(
        await panel.findByText(
          'Used: Our players: groups 0, 4 · Their players: group 1 · Mixed: group 2',
        ),
      ).toBeTruthy();
    });

    it.each([
      [HALVES, null, 'Used: 34:30, left end first'],
      [
        { halftime_s: null, one_half: true, us_defends_first: 'right' },
        null,
        'Used: one half only, right end first',
      ],
      [
        undefined,
        { halftime_s: 1867.4, us_defends_left: false },
        'Used: 31:07, right end first, found by the pipeline',
      ],
      [
        undefined,
        { us_defends_left: true },
        'Used: one half only, left end first, found by the pipeline',
      ],
      [undefined, null, 'Used: found by the pipeline'],
    ])('for the halves: %j, %j', async (halves, measurements, text) => {
      const run = aRun({ state: 'DONE', steps: steps({ measurements }) });
      const { panel } = await show('Halves', { halves }, { run });
      expect(await panel.findByText(text)).toBeTruthy();
    });
  });

  it('is offered for a reused step too', async () => {
    const run = aRun({ state: 'FAILED', steps: steps({ state: 'REUSED' }) });
    const { panel } = await show('Halves', { halves: HALVES }, { run });
    expect(await panel.findByRole('button', { name: 'Change' })).toBeTruthy();
  });

  it('is not offered while the run goes on', async () => {
    const run = aRun({ state: 'RUNNING', steps: steps() });
    const { panel } = await show('Halves', { halves: HALVES }, { run });
    expect(await panel.findByText(/^Used: 34:30/)).toBeTruthy();
    expect(panel.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('is not offered for a step that asks nothing', async () => {
    const { panel } = await show('Camera', {});
    expect(panel.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it.each([
    ['Field', 'field', 'Camera, Halves, Tracks'],
    ['Kits', 'groups', 'Halves, Tracks'],
  ])(
    'asks again for %s, and follows the new run',
    async (label, stepId, again) => {
      const next = aRun({
        id: 'next',
        state: 'NEEDS_INPUT',
        steps: [
          aStep(stepId, {
            label,
            state: 'NEEDS_INPUT',
            question: aQuestion('another_kind', { message: 'Once more' }),
          }),
        ],
      });
      const { api, now, panel } = await show(
        label,
        { field: FIELD, groups: [] },
        {
          FilmAskAgain: () => {
            now.run = next;
            return { askAgain: next };
          },
        },
      );
      await press(panel, 'Change');
      expect(panel.getByText(new RegExp(`: ${again}\\.`))).toBeTruthy();
      expect(api.asked('FilmAskAgain')).toEqual([]);

      await press(panel, 'Ask me again');
      expect(await screen.findByText('Once more')).toBeTruthy();
      expect(api.asked('FilmAskAgain')).toEqual([{ runId: 'run', stepId }]);
    },
  );

  it('changes nothing when the coach thinks better of it', async () => {
    const { api, panel } = await show('Field', { field: FIELD });
    await press(panel, 'Change');
    await press(panel, 'Keep it');
    expect(panel.getByRole('button', { name: 'Change' })).toBeTruthy();
    expect(api.asked('FilmAskAgain')).toEqual([]);
  });

  it('says why it could not ask again', async () => {
    const { panel } = await show(
      'Field',
      { field: FIELD },
      { FilmAskAgain: () => refusal('RUN_IN_PROGRESS') },
    );
    await press(panel, 'Change');
    await press(panel, 'Ask me again');
    expect(await panel.findByText(/already being processed/)).toBeTruthy();
  });

  describe('of the halves', () => {
    const document = { players_on_field: 9, field: FIELD, halves: HALVES };
    const saved = () => ({
      saveSettings: { __typename: 'VideoSettings', version: 5, document },
    });
    const rerun = () => ({ rerunFrom: aRun({ id: 'next' }) });
    const change = async (panel: Panel) => {
      await press(panel, 'Change');
      expect(panel.getByText(/: Tracks\./)).toBeTruthy();
      const time = panel.getByLabelText<HTMLInputElement>('Half-time');
      expect(time.value).toBe('34:30');
      fireEvent.change(time, { target: { value: '35:00' } });
      await press(panel, 'Save and run again');
    };

    it('saves only them, and runs again from there', async () => {
      const { api, panel } = await show('Halves', document, {
        FilmSaveSettings: saved,
        FilmRerunFrom: rerun,
      });
      await change(panel);
      await waitFor(() =>
        expect(api.asked('FilmRerunFrom')).toEqual([
          { runId: 'run', stepId: 'halves' },
        ]),
      );
      expect(api.asked('FilmSaveSettings')).toEqual([
        {
          videoId: 'video',
          basedOn: 4,
          document: { ...document, halves: { ...HALVES, halftime_s: 2100 } },
        },
      ]);
    });

    it('begins with what the pipeline found', async () => {
      const measurements = { halftime_s: 1867.4, us_defends_left: false };
      const run = aRun({ state: 'DONE', steps: steps({ measurements }) });
      const { panel } = await show('Halves', {}, { run });
      await press(panel, 'Change');
      expect(panel.getByLabelText<HTMLInputElement>('Half-time').value).toBe(
        '31:07',
      );
      expect(
        panel.getByLabelText<HTMLInputElement>('Right, as seen in the picture')
          .checked,
      ).toBe(true);
    });

    it('runs nothing when the settings have changed meanwhile', async () => {
      const { api, now, panel } = await show('Halves', document, {
        FilmSaveSettings: () => refusal('SETTINGS_CHANGED'),
        FilmRerunFrom: rerun,
      });
      now.version = 9;
      await change(panel);
      expect(await panel.findByText(/Look again first/)).toBeTruthy();
      expect(api.asked('FilmRerunFrom')).toEqual([]);

      // By then it knows what it is based on
      await press(panel, 'Save and run again');
      await waitFor(() =>
        expect(api.asked('FilmSaveSettings').at(-1)).toMatchObject({
          basedOn: 9,
        }),
      );
    });

    it('starts only the run once more when that alone has failed', async () => {
      let fails = 1;
      const { api, panel } = await show('Halves', document, {
        FilmSaveSettings: saved,
        FilmRerunFrom: () =>
          fails-- > 0 ? refusal('SERVICE_UNAVAILABLE') : rerun(),
      });
      await change(panel);
      expect(
        await panel.findByText(
          /The change is saved, but processing did not begin/,
        ),
      ).toBeTruthy();

      await press(panel, 'Try again');
      await waitFor(() => expect(api.asked('FilmRerunFrom')).toHaveLength(2));
      expect(api.asked('FilmSaveSettings')).toHaveLength(1);
    });
  });
});
