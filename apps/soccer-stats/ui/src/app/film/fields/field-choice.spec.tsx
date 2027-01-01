import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FilmVenue } from '../film-operations';
import { beginSizes, readSizes } from '../questions/field-sizes';
import type { Answers } from '../testing/fake-film';
import { fakeFilmApi, refusal } from '../testing/fake-film';

import { FieldChoice } from './field-choice';
import type { FieldValue } from './field-choice';
import type { MeasureField } from './measure-field';

vi.mock('./measure-field', () => ({
  MeasureField: ({ onUse, onType }: Parameters<typeof MeasureField>[0]) => (
    <>
      <button onClick={() => onUse({ length_m: 71.5, width_m: 47.25 })}>
        Use this size
      </button>
      <button onClick={onType}>Type the size instead</button>
    </>
  ),
}));

const BOXES = {
  penalty_w: 30,
  penalty_d: 12,
  goal_area_w: 11,
  goal_area_d: 4.5,
  circle_r: 7,
  goal_w: 5,
};
const aVenue = (changes: Partial<FilmVenue> = {}): FilmVenue => ({
  __typename: 'Venue',
  id: 'north',
  name: 'North Park',
  lengthM: 72,
  widthM: 48,
  boxes: BOXES,
  snapLines: ['touchlines'],
  ...changes,
});
const SOUTH = aVenue({
  id: 'south',
  name: 'South Park',
  lengthM: 64,
  widthM: 46,
  boxes: null,
  snapLines: ['halfway'],
});

describe('which field the game was on', () => {
  // The developer may have a real one
  beforeEach(() => vi.stubEnv('VITE_ESRI_KEY', ''));

  const show = async (
    field: Parameters<typeof beginSizes>[0] = {},
    { venues = [aVenue(), SOUTH], answers = {} as Answers } = {},
  ) => {
    let kept = venues;
    const api = fakeFilmApi({
      FilmVenues: () => ({ venues: kept }),
      FilmSaveVenue: ({ id, venue }) => {
        const saved = aVenue({
          ...(venue as Partial<FilmVenue>),
          id: (id as string) ?? 'new',
        });
        kept = [...kept.filter((one) => one.id !== saved.id), saved];
        return { saveVenue: saved };
      },
      FilmDeleteVenue: ({ id }) => {
        kept = kept.filter((one) => one.id !== id);
        return { deleteVenue: true };
      },
      ...answers,
    });
    let value: FieldValue = { sizes: beginSizes(field), lines: ['goal_lines'] };
    const Form = () => {
      const [now, setNow] = useState(value);
      value = now;
      return (
        <FieldChoice teamId="ours" players={9} value={now} onChange={setNow} />
      );
    };
    render(api.wrap(<Form />));
    // The list arrives
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    return {
      api,
      sizes: () => readSizes(value.sizes).sizes,
      lines: () => value.lines,
    };
  };
  const button = (name: string | RegExp, scope = within(document.body)) =>
    scope.getByRole<HTMLButtonElement>('button', { name });
  const press = (name: string | RegExp, scope = within(document.body)) =>
    fireEvent.click(button(name, scope));
  const item = (name: string) => within(screen.getByRole('listitem', { name }));
  const input = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  const type = (name: string, value: string) =>
    fireEvent.change(input(name), { target: { value } });

  it('lists the saved ones with their sizes', async () => {
    const { api } = await show();
    expect(screen.getByText('Which field was this game on?')).toBeTruthy();
    expect(api.asked('FilmVenues')).toEqual([{ teamId: 'ours' }]);
    expect(
      item('North Park').getByText('72.0 × 48.0 m (78.7 × 52.5 yards)'),
    ).toBeTruthy();
    expect(button('Use this field', item('South Park'))).toBeTruthy();
    expect(screen.queryByLabelText('Length')).toBeNull();
  });

  it('fills in the one that is used, and shows its name', async () => {
    const { sizes, lines } = await show();
    press('Use this field', item('North Park'));
    expect(sizes()).toEqual({ length_m: 72, width_m: 48, boxes: BOXES });
    expect(lines()).toEqual(['touchlines']);
    expect(screen.getByText('North Park')).toBeTruthy();
    expect(screen.queryByText('South Park')).toBeNull();

    press('Choose another field');
    press('Use this field', item('South Park'));
    // The usual boxes are what the worker takes when none are sent
    expect(sizes()).toEqual({ length_m: 64, width_m: 46 });
    expect(lines()).toEqual(['halfway']);
  });

  it('replaces boxes that an earlier answer had by the usual ones', async () => {
    const { sizes } = await show({ length_m: 70, width_m: 45, boxes: BOXES });
    press('Choose another field');
    press('Use this field', item('South Park'));
    expect(sizes()?.boxes?.penalty_w).toBeCloseTo(32.9184, 4);
  });

  describe('when the settings have a size', () => {
    it('shows the name of the saved field with the same numbers', async () => {
      const { sizes } = await show({
        length_m: 72,
        width_m: 48,
        boxes: BOXES,
      });
      expect(screen.getByText('North Park')).toBeTruthy();
      expect(screen.queryByLabelText('Length')).toBeNull();
      expect(sizes()).toMatchObject({ length_m: 72 });
    });

    it('keeps the boxes open while a size is typed that a saved field has', async () => {
      await show({ length_m: 7, width_m: 46 });
      type('Length', '64');
      expect(input('Length').value).toBe('64');
    });

    it('shows the size if no saved field has it', async () => {
      await show({ length_m: 72, width_m: 48 }); // with other boxes
      expect(input('Length').value).toBe('72');
      expect(screen.queryByText('North Park')).toBeNull();
      press('Choose another field');
      expect(item('North Park')).toBeTruthy();
    });
  });

  describe('a size that is typed', () => {
    const typed = async (answers: Answers = {}) => {
      const shown = await show({}, { answers });
      press('Type the size instead');
      type('Length', '80');
      type('Width', '50');
      return shown;
    };

    it('needs no name', async () => {
      const { sizes } = await typed();
      expect(sizes()).toEqual({ length_m: 80, width_m: 50 });
    });

    it('can be saved for next time, whole', async () => {
      const { api, sizes } = await typed();
      press('Save this field for next time');
      expect(button('Save').disabled).toBe(true);
      type('Name of the field', ' East Park ');
      press('Save');
      expect(await screen.findByText('East Park')).toBeTruthy();
      const [{ venue, ...asked }] = api.asked('FilmSaveVenue');
      expect(asked).toEqual({ teamId: 'ours' });
      expect(venue).toMatchObject({
        name: 'East Park',
        lengthM: 80,
        widthM: 50,
        snapLines: ['goal_lines'],
      });
      const { boxes } = venue as { boxes: object };
      expect(Object.keys(boxes).sort()).toEqual(Object.keys(BOXES).sort());
      expect(screen.queryByLabelText('Length')).toBeNull();
      expect(sizes()).toMatchObject({ length_m: 80, width_m: 50 });
    });

    it('cannot be saved before it is right', async () => {
      await typed();
      type('Width', '90');
      expect(
        screen.queryByRole('button', { name: 'Save this field for next time' }),
      ).toBeNull();
    });

    it('stays when the name is taken', async () => {
      const { sizes } = await typed({
        FilmSaveVenue: () => refusal('VENUE_NAME_TAKEN', 'No: North Park'),
      });
      press('Save this field for next time');
      type('Name of the field', 'North Park');
      press('Save');
      expect((await screen.findByRole('alert')).textContent).toBe(
        'You already have a field with that name.',
      );
      expect(input('Name of the field').value).toBe('North Park');
      expect(input('Length').value).toBe('80');
      expect(sizes()).toEqual({ length_m: 80, width_m: 50 });
    });
  });

  describe('with a key for the satellite photo', () => {
    beforeEach(() => vi.stubEnv('VITE_ESRI_KEY', 'a key'));

    it('a measured size is filled in, and can be saved', async () => {
      const { sizes } = await show();
      press('Measure a new field');
      press('Use this size');
      expect(sizes()).toEqual({ length_m: 71.5, width_m: 47.25 });
      expect(input('Length').value).toBe('71.5');
      expect(button('Save this field for next time')).toBeTruthy();
    });

    it('is offered too when nothing is saved', async () => {
      await show({}, { venues: [] });
      expect(button('Measure a new field')).toBeTruthy();
      press('Type the size instead');
      expect(input('Length').value).toBe('');
      expect(button('Measure a new field')).toBeTruthy();
    });

    it('measuring can be left for typing', async () => {
      await show();
      press('Measure a new field');
      press('Type the size instead');
      expect(input('Length')).toBeTruthy();
    });
  });

  describe('correcting a saved one', () => {
    const line = (name: string) =>
      screen.getByLabelText<HTMLInputElement>(name);
    const update = () => screen.queryByRole('button', { name: /^Update/ });

    it('keeps its painted lines when they are changed', async () => {
      const { api, lines } = await show();
      press('Use this field', item('North Park'));
      expect(update()).toBeNull();
      fireEvent.click(line('Halfway line'));
      expect(lines()).toEqual(['touchlines', 'halfway']);
      press('Update North Park');
      await waitFor(() => expect(update()).toBeNull());
      expect(api.asked('FilmSaveVenue')).toEqual([
        {
          teamId: 'ours',
          id: 'north',
          venue: {
            name: 'North Park',
            lengthM: 72,
            widthM: 48,
            boxes: BOXES,
            snapLines: ['touchlines', 'halfway'],
          },
        },
      ]);
    });

    it('keeps its size when that is changed', async () => {
      const { api } = await show();
      press('Use this field', item('North Park'));
      press('Change the size');
      expect(update()).toBeNull();
      type('Length', '75');
      press('Update North Park');
      await screen.findByText(/^75\.0 × 48\.0 m/);
      expect(api.asked('FilmSaveVenue')).toMatchObject([
        { id: 'north', venue: { name: 'North Park', lengthM: 75 } },
      ]);
    });

    it('says why it was not kept', async () => {
      await show(
        {},
        { answers: { FilmSaveVenue: () => refusal('FORBIDDEN') } },
      );
      press('Use this field', item('North Park'));
      fireEvent.click(line('Halfway line'));
      press('Update North Park');
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(update()).toBeTruthy();
    });

    it('is not offered for another field', async () => {
      await show();
      press('Use this field', item('North Park'));
      press('Choose another field');
      press('Type the size instead');
      type('Length', '75');
      expect(update()).toBeNull();
      expect(button('Save this field for next time')).toBeTruthy();
    });
  });

  it('offers no measuring without a key', async () => {
    await show();
    expect(
      screen.queryByRole('button', { name: 'Measure a new field' }),
    ).toBeNull();
  });

  it('a saved one can get another name', async () => {
    const { api } = await show();
    press('Rename', item('South Park'));
    expect(input('New name').value).toBe('South Park');
    type('New name', 'Far Park');
    press('Save');
    expect(
      await screen.findByRole('listitem', { name: 'Far Park' }),
    ).toBeTruthy();
    expect(screen.queryByText('South Park')).toBeNull();
    expect(api.asked('FilmSaveVenue')).toEqual([
      {
        teamId: 'ours',
        id: 'south',
        venue: {
          name: 'Far Park',
          lengthM: 64,
          widthM: 46,
          boxes: null,
          snapLines: ['halfway'],
        },
      },
    ]);
  });

  it('a saved one is deleted only after a second question', async () => {
    const { api } = await show();
    press('Delete', item('North Park'));
    expect(screen.getByText(/Earlier games keep their size/)).toBeTruthy();
    press('Keep it');
    expect(api.asked('FilmDeleteVenue')).toEqual([]);

    press('Delete', item('North Park'));
    press('Yes, delete');
    await waitFor(() => expect(screen.queryByText('North Park')).toBeNull());
    expect(api.asked('FilmDeleteVenue')).toEqual([{ id: 'north' }]);
    expect(item('South Park')).toBeTruthy();
  });

  it('says why one could not be deleted', async () => {
    await show(
      {},
      { answers: { FilmDeleteVenue: () => refusal('FORBIDDEN') } },
    );
    press('Delete', item('North Park'));
    press('Yes, delete');
    expect((await screen.findByRole('alert')).textContent).toMatch(/owners/);
    expect(item('North Park')).toBeTruthy();
  });

  it('begins with typing when nothing is saved', async () => {
    await show({}, { venues: [] });
    expect(input('Length').value).toBe('');
    expect(
      screen.queryByRole('button', { name: 'Choose another field' }),
    ).toBeNull();
  });

  it('still lets a size be typed when the list cannot be loaded', async () => {
    const { sizes } = await show(
      {},
      { answers: { FilmVenues: () => refusal('SERVICE_UNAVAILABLE') } },
    );
    expect(screen.getByText(/saved fields can.t be loaded/)).toBeTruthy();
    type('Length', '80');
    type('Width', '50');
    expect(sizes()).toEqual({ length_m: 80, width_m: 50 });
  });
});
