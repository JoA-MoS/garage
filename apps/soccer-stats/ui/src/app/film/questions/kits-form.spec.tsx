import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { FilmQuestion } from '../film-operations';
import { aQuestion } from '../testing/fake-film';

import { KitsForm } from './kits-form';

const details = {
  proposal: 'new',
  chain: ['old', 'new'],
  splits: [] as number[],
  groups: [
    { id: 0, share: 0.4512, tracks: 90 },
    { id: 1, share: 0.41, tracks: 80 },
    { id: 2, share: 0.1, tracks: 20 },
    { id: 3, share: 0.004, tracks: 1 },
  ],
  missing: [0, 1, 2],
};

describe('the question about the kits', () => {
  const show = (
    changes: Partial<FilmQuestion> = {},
    others: Partial<typeof details> = {},
  ) => {
    const onSend = vi.fn();
    render(
      <KitsForm
        question={aQuestion('name_groups', {
          pictures: ['/sheet.jpg?1'],
          details: { ...details, ...others },
          proposed: {},
          ...changes,
        })}
        onSend={onSend}
      />,
    );
    return onSend;
  };
  const row = (id: number) =>
    within(screen.getByRole('group', { name: new RegExp(`^Group ${id} `) }));
  const choice = (id: number) =>
    row(id).getByRole<HTMLSelectElement>('combobox');
  const choose = (id: number, value: string) =>
    fireEvent.change(choice(id), { target: { value } });
  const splitButton = (id: number) =>
    row(id).getByRole<HTMLButtonElement>('button', {
      name: 'These are two kinds of people',
    });
  const sendButton = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });

  it('shows each group with its share', () => {
    show();
    expect(
      screen.getAllByRole('group').map(({ textContent }) => textContent),
    ).toEqual([
      expect.stringContaining('45%'),
      expect.stringContaining('41%'),
      expect.stringContaining('10%'),
      expect.stringContaining('under 1%'),
    ]);
  });

  it('shows each group its own row of the sheet, beside its choice', () => {
    show();
    [0, 1, 2, 3].forEach((id, i) => {
      const picture = row(id).getByRole<HTMLImageElement>('img', {
        name: `Group ${id} on film`,
      });
      expect(picture.getAttribute('src')).toBe('/sheet.jpg?1&of=question');
      Object.defineProperties(picture, {
        naturalWidth: { value: 1440 },
        naturalHeight: { value: 960 },
      });
      fireEvent.load(picture);
      expect(picture.style.transform).toBe(`translateY(-${25 * i}%)`);
      expect(picture.parentElement?.style.aspectRatio).toBe('1440 / 240');
    });
  });

  it('offers the choices in words', () => {
    show();
    const words = Array.from(choice(0).options).map(({ text }) => text);
    expect(words).toEqual([
      'Choose…',
      'Our players',
      'Our keeper',
      'Their players',
      'Their keeper',
      'Referee',
      'Ignore',
      'Mixed',
    ]);
  });

  it('sends the names as the worker knows them', () => {
    const onSend = show();
    const values = Array.from(choice(0).options).map(({ value }) => value);
    const names = [1, 2, 3, 4, 5, 6, 7].map((i) => {
      choose(0, values[i]);
      choose(1, values[i]);
      choose(2, values[i]);
      fireEvent.click(sendButton());
      return onSend.mock.lastCall?.[0].names['0'];
    });
    expect(names).toEqual([
      'us',
      'us_gk',
      'them',
      'them_gk',
      'official',
      'ignore',
      null,
    ]);
  });

  it('has chosen what the worker proposes', () => {
    show({ proposed: { '0': 'us', '1': null } });
    expect(choice(0).selectedOptions[0].text).toBe('Our players');
    expect(choice(1).selectedOptions[0].text).toBe('Mixed');
    expect(choice(2).selectedOptions[0].text).toBe('Choose…');
  });

  it('has chosen the earlier answer, if it was for the same groups', () => {
    const groups = [{ id: 1, means: 'them', active: [] }];
    show({ previous: { groups, groups_proposal: 'new' } });
    expect(choice(1).selectedOptions[0].text).toBe('Their players');
  });

  it('does not take an earlier answer for other groups', () => {
    const groups = [{ id: 1, means: 'them', active: [] }];
    show({ previous: { groups, groups_proposal: 'other' } });
    expect(choice(1).selectedOptions[0].text).toBe('Choose…');
  });

  it('waits for each group that is needed, and says which', () => {
    const onSend = show();
    choose(1, 'them');
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText('Still to choose: group 0, group 2')).toBeTruthy();

    choose(0, 'us');
    choose(2, 'official');
    fireEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledWith({
      names: { '0': 'us', '1': 'them', '2': 'official' },
    });
  });

  it('splits a group, and keeps the names of the others', () => {
    const onSend = show();
    choose(0, 'us');
    choose(1, 'them');
    fireEvent.click(splitButton(1));
    expect(onSend).toHaveBeenCalledWith({ split: 1, names: { '0': 'us' } });
  });

  it('splits before anything is named', () => {
    const onSend = show();
    fireEvent.click(splitButton(0));
    expect(onSend).toHaveBeenCalledWith({ split: 0 });
  });

  it('does not split a group of one', () => {
    show();
    expect(splitButton(3).disabled).toBe(true);
  });

  it('undoes the last split only', () => {
    const onSend = show({}, { splits: [0, 1] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Undo the split of group 1' }),
    );
    expect(onSend).toHaveBeenCalledWith({ unsplit: 1 });
    expect(
      screen.queryByRole('button', { name: /split of group 0/ }),
    ).toBeNull();
  });

  it('keeps the names of the groups that an undo leaves alone', () => {
    const onSend = show({}, { splits: [1] });
    choose(0, 'us');
    choose(1, 'them');
    choose(3, 'ignore'); // the part that the split made
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(onSend).toHaveBeenCalledWith({ unsplit: 1, names: { '0': 'us' } });
  });

  it('says that a few wrong pictures do not matter', () => {
    show();
    expect(
      screen.getByText(/A few wrong pictures in a group don't matter/),
    ).toBeTruthy();
  });

  it('says what it does once a split is sent, and shows no split as pressed', () => {
    const question = aQuestion('name_groups', {
      details: { ...details, splits: [1] },
      proposed: {},
    });
    const { rerender } = render(
      <KitsForm question={question} onSend={vi.fn()} />,
    );
    fireEvent.click(splitButton(0));
    rerender(<KitsForm question={question} onSend={vi.fn()} isSent />);
    expect(
      screen.getByText(
        'Only group 0 is being split. Then you are asked again.',
      ),
    ).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);

    rerender(<KitsForm question={question} onSend={vi.fn()} />); // not sent after all
    expect(screen.queryByText(/is being split/)).toBeNull();
    expect(splitButton(0)).toBeTruthy();
  });

  it('offers nothing to choose once it is sent, only what was chosen', () => {
    const question = aQuestion('name_groups', { details, proposed: {} });
    const { rerender } = render(
      <KitsForm question={question} onSend={vi.fn()} />,
    );
    choose(0, 'us');
    rerender(<KitsForm question={question} onSend={vi.fn()} isSent />);
    expect(screen.queryAllByRole('combobox')).toEqual([]);
    expect(screen.queryByText(/Choose who/)).toBeNull();
    expect(row(0).getByText('Our players')).toBeTruthy();
    expect(screen.getByText('There is nothing to choose now.')).toBeTruthy();
  });
});
