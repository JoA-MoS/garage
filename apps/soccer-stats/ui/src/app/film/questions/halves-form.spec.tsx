import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { HalvesForm } from './halves-form';
import type { Halves } from './halves-form';

const GUESS: Halves = {
  halftime_s: 2070,
  one_half: false,
  us_defends_first: 'left',
};

describe('the question about the halves', () => {
  const show = (
    proposed: Partial<Halves> | null = {},
    film: string | null = '/film.mp4?1',
  ) => {
    const onSend = vi.fn();
    const onFilmFailed = vi.fn();
    const form = (film: string | null) => (
      <HalvesForm
        proposed={proposed && { ...GUESS, ...proposed }}
        film={film}
        onFilmFailed={onFilmFailed}
        onSend={onSend}
      />
    );
    const { rerender } = render(form(film));
    return {
      onSend,
      onFilmFailed,
      setFilm: (film: string) => rerender(form(film)),
    };
  };
  const player = () => {
    const video = document.querySelector('video');
    if (!video) throw new Error('There is no player');
    return video;
  };
  const time = () => screen.getByLabelText<HTMLInputElement>('Half-time');
  const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>('button', { name });
  const choose = (name: string) => fireEvent.click(screen.getByLabelText(name));
  const RIGHT = 'Right, as seen in the picture';

  it('begins at the guess, and sends it', () => {
    const { onSend } = show();
    fireEvent.loadedMetadata(player());
    expect(player().currentTime).toBe(2070);
    expect(time().value).toBe('34:30');

    choose(RIGHT);
    fireEvent.click(button('Send'));
    expect(onSend).toHaveBeenCalledWith({
      halftime_s: 2070,
      one_half: false,
      us_defends_first: 'right',
    });
  });

  it('takes the moment that the player shows', () => {
    const { onSend } = show({ halftime_s: null });
    expect(time().value).toBe('');
    player().currentTime = 1867.6;
    fireEvent.click(button('Use this moment'));
    expect(time().value).toBe('31:07');
    fireEvent.click(button('Send'));
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ halftime_s: 1867 }),
    );
  });

  it.each([
    ['34:30', 2070],
    ['0:05', 5],
    ['75:00', 4500],
    ['1:04:30', 3870],
  ])('reads %s', (text, seconds) => {
    const { onSend } = show(null);
    choose(RIGHT);
    fireEvent.change(time(), { target: { value: text } });
    fireEvent.click(button('Send'));
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ halftime_s: seconds }),
    );
  });

  it.each(['', '34', '34:3', '34:75', 'half past'])(
    'does not send "%s" as a time',
    (text) => {
      show();
      fireEvent.change(time(), { target: { value: text } });
      expect(button('Send').disabled).toBe(true);
    },
  );

  it('sends no time for one half', () => {
    const { onSend } = show();
    choose('Only one half was filmed');
    expect(time().value).toBe('');
    fireEvent.click(button('Send'));
    expect(onSend).toHaveBeenCalledWith({
      halftime_s: null,
      one_half: true,
      us_defends_first: 'left',
    });
  });

  it('needs to know the end', () => {
    show({ us_defends_first: null });
    expect(button('Send').disabled).toBe(true);
    choose('Left, as seen in the picture');
    expect(button('Send').disabled).toBe(false);
  });

  it('works by typing when there is no film', () => {
    show({}, null);
    expect(document.querySelector('video')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Use this moment' }),
    ).toBeNull();
    expect(button('Send').disabled).toBe(false);
  });

  it('keeps its link while that works', () => {
    const { setFilm } = show();
    setFilm('/film.mp4?2');
    expect(player().getAttribute('src')).toBe('/film.mp4?1');
  });

  it('takes the newest link when its own fails, at the same time', () => {
    const { setFilm, onFilmFailed } = show();
    fireEvent.loadedMetadata(player());
    player().currentTime = 1900;
    fireEvent.timeUpdate(player());
    fireEvent.error(player());
    expect(onFilmFailed).toHaveBeenCalledTimes(1);

    setFilm('/film.mp4?2');
    expect(player().getAttribute('src')).toBe('/film.mp4?2');
    player().currentTime = 0;
    fireEvent.loadedMetadata(player());
    expect(player().currentTime).toBe(1900);
  });
});
