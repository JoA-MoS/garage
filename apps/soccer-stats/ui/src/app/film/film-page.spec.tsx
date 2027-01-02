import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { FilmPage } from './film-page';
import type { Answers } from './testing/fake-film';
import { aPage, aRun, aVideo, fakeFilmApi, refusal } from './testing/fake-film';

const Address = () => <output>{useLocation().search}</output>;
const show = (answers: Answers, address?: string) => {
  const api = fakeFilmApi(answers);
  api.render(
    <>
      <FilmPage gameId="game" userId="user" />
      <Address />
    </>,
    address,
  );
  return api;
};
const TWO = [
  aVideo({ id: 'late', createdAt: '2030-01-05T10:00:00Z' }),
  aVideo({
    id: 'early',
    createdAt: '2030-01-02T10:00:00Z',
    state: 'UPLOADING',
  }),
];

describe('FilmPage', () => {
  it('lists the videos, the latest first, and opens that one', async () => {
    show({ FilmPage: () => aPage({ videos: TWO }) });

    const [late, early] = await screen.findAllByRole('button', {
      name: /^Film of/,
    });
    expect(late.textContent).toContain('Arrived');
    expect(early.textContent).toContain('Not complete');
    expect(late.getAttribute('aria-current')).toBe('true');

    fireEvent.click(early);

    expect(early.getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe('?video=early');
  });

  it('opens the video that the address names', async () => {
    show(
      { FilmPage: () => aPage({ videos: TWO }) },
      '/games/game/film?video=early',
    );
    const [, early] = await screen.findAllByRole('button', {
      name: /^Film of/,
    });
    expect(early.getAttribute('aria-current')).toBe('true');
  });

  it('leads to Replay once it is prepared, also during another run', async () => {
    const replay = { __typename: 'VideoReplay' as const, info: '/info' };
    show({
      FilmPage: () =>
        aPage({
          videos: [
            aVideo({
              id: 'late',
              replay,
              runs: [
                {
                  __typename: 'Run',
                  id: 'run',
                  state: 'RUNNING',
                  createdAt: '2030-01-05T10:00:00Z',
                },
              ],
            }),
            ...TWO.slice(1),
          ],
        }),
      FilmRun: () => ({ run: aRun() }),
    });
    const link = await screen.findByRole('link', { name: 'Open Replay' });
    expect(link.getAttribute('href')).toBe(
      '/games/game/film/replay?video=late',
    );
    fireEvent.click(screen.getByRole('button', { name: /Not complete/ }));
    expect(screen.queryByRole('link', { name: 'Open Replay' })).toBeNull();
  });

  it('offers an upload for a game without film', async () => {
    show({ FilmPage: () => aPage({ videos: [] }) });
    expect(
      await screen.findByText("Choose the game's video files"),
    ).toBeTruthy();
  });

  it('never shows missing film for film that cannot be told', async () => {
    let isDown = true;
    const api = show({
      FilmPage: () =>
        isDown
          ? {
              data: aPage({ videos: null }),
              errors: [refusal('SERVICE_UNAVAILABLE')],
            }
          : aPage(),
    });
    expect(await screen.findByText(/can't be reached/)).toBeTruthy();
    expect(screen.queryByText("Choose the game's video files")).toBeNull();

    isDown = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: /^Film of/ }),
    ).toBeTruthy();
    expect(api.asked('FilmPage')).toHaveLength(2);
  });

  it('says to others that they cannot see it', async () => {
    show({ FilmPage: () => aPage({ videos: [], staffOf: [] }) });
    expect(
      await screen.findByText(/Only the team's owners, managers and coaches/),
    ).toBeTruthy();
  });

  describe('Delete film', () => {
    const open = async (answer: () => unknown) => {
      let videos = [aVideo()];
      const api = show({
        FilmPage: () => aPage({ videos }),
        FilmDeleteVideo: () => {
          const given = answer();
          if (given === true) videos = [];
          return given === true ? { deleteVideo: true } : given;
        },
      });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Delete film' }),
      );
      return api;
    };

    it('asks once more first', async () => {
      const api = await open(() => true);
      expect(
        screen.getByText('The film and all results go for good.'),
      ).toBeTruthy();
      expect(api.asked('FilmDeleteVideo')).toEqual([]);

      fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
      expect(screen.queryByText(/go for good/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Delete film' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
      expect(
        await screen.findByText("Choose the game's video files"),
      ).toBeTruthy();
      expect(api.asked('FilmDeleteVideo')).toEqual([{ id: 'video' }]);
    });

    it('keeps film that is being processed', async () => {
      await open(() => refusal('VIDEO_IN_USE'));
      fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
      await waitFor(() =>
        expect(
          screen.getByText('This film is being processed. Cancel that first.'),
        ).toBeTruthy(),
      );
      expect(screen.getByRole('button', { name: /^Film of/ })).toBeTruthy();
    });
  });
});
