import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilmPage } from '../film-page';
import type { FilmVideo } from '../film-operations';
import type { Answers } from '../testing/fake-film';
import {
  aPage,
  aRun,
  aVideo,
  fakeFilmApi,
  refusal,
} from '../testing/fake-film';

import { uploads } from './upload-store';
import type { KeptUpload, UploadState } from './upload-store';

const fileOf = (name: string, size: number, lastModified = 1) =>
  Object.defineProperty(new File([], name, { lastModified }), 'size', {
    value: size,
  });
const EXPIRES = 2_000_000_000_000;
const links = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `/up/${i}?expires=${EXPIRES}&signature=x`,
  );

describe('uploading on the Film page', () => {
  let state: UploadState | null;
  let notify: () => void;
  let kept: KeptUpload[];

  beforeEach(() => {
    state = null;
    kept = [];
    notify = () => undefined;
    vi.spyOn(uploads, 'get').mockImplementation(() => state);
    vi.spyOn(uploads, 'subscribe').mockImplementation((_id, listener) => {
      notify = listener;
      return () => undefined;
    });
    vi.spyOn(uploads, 'kept').mockImplementation(() => kept);
    vi.spyOn(uploads, 'start').mockReturnValue();
    vi.spyOn(uploads, 'resume').mockReturnValue('resumed');
    vi.spyOn(uploads, 'forget').mockReturnValue();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const become = (next: UploadState) =>
    act(async () => {
      state = next;
      notify();
    });

  /** An API with these videos, which makes one when asked to. */
  const show = ({
    videos = [] as FilmVideo[],
    staffOf = ['ours'],
    ...answers
  }: { videos?: FilmVideo[]; staffOf?: string[] } & Record<
    string,
    unknown
  > = {}) => {
    const now = { videos };
    const api = fakeFilmApi({
      FilmPage: () => aPage({ videos: now.videos, staffOf }),
      FilmCreateVideo: ({ files }) => {
        const video = aVideo({ state: 'UPLOADING' });
        now.videos = [video];
        return {
          createVideo: {
            __typename: 'CreatedVideo',
            video,
            uploadUrls: links((files as unknown[]).length),
          },
        };
      },
      FilmStartRun: () => ({ startRun: aRun() }),
      FilmRun: () => ({ run: aRun({ state: 'QUEUED' }) }),
      ...(answers as Answers),
    });
    const { unmount } = api.render(<FilmPage gameId="game" userId="user" />);
    return { api, now, unmount };
  };
  const choose = async (...files: File[]) =>
    fireEvent.change(await screen.findByLabelText(/Choose/), {
      target: { files },
    });
  const names = () =>
    screen.getAllByTestId('film-file').map((row) => row.textContent);
  const press = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }));

  describe('of new film', () => {
    it('puts the files in order, and says how much they are', async () => {
      const { api } = show();
      await choose(fileOf('b.MP4', 8_100_000_000), fileOf('a.mov', 1000));
      await choose(fileOf('c.mkv', 7_900_000_000));
      expect(names()).toEqual([
        expect.stringContaining('b.MP4'),
        expect.stringContaining('a.mov'),
        expect.stringContaining('c.mkv'),
      ]);

      press('Move c.mkv up');
      press('Remove a.mov');
      press('Move b.MP4 down');
      expect(names()).toEqual([
        expect.stringContaining('c.mkv'),
        expect.stringContaining('b.MP4'),
      ]);
      press('Upload 16.0 GB');

      await waitFor(() => expect(uploads.start).toHaveBeenCalled());
      expect(api.asked('FilmCreateVideo')).toEqual([
        {
          gameId: 'game',
          teamId: 'ours',
          files: [
            { size: 7_900_000_000, extension: 'mkv' },
            { size: 8_100_000_000, extension: 'mp4' },
          ],
        },
      ]);
      const [userId, upload, files] = vi.mocked(uploads.start).mock.calls[0];
      expect(userId).toBe('user');
      expect(files.map(({ name }) => name)).toEqual(['c.mkv', 'b.MP4']);
      expect(upload).toEqual({
        videoId: 'video',
        gameId: 'game',
        expiresAt: EXPIRES,
        files: [
          { size: 7_900_000_000, lastModified: 1, link: links(1)[0] },
          { size: 8_100_000_000, lastModified: 1, link: links(2)[1] },
        ],
      });
      expect(
        await screen.findByRole('button', { name: /^Film of/ }),
      ).toBeTruthy();
    });

    it('refuses files that are no film', async () => {
      show();
      await choose(fileOf('a.mp4', 5), fileOf('notes.txt', 5));
      expect(names()).toEqual([expect.stringContaining('a.mp4')]);
      expect(screen.getByRole('alert').textContent).toBe(
        'Choose mp4, mov or mkv files.',
      );
    });

    it('asks whose film it is only of who is with both teams', async () => {
      const { api } = show({ staffOf: ['ours', 'theirs'] });
      await choose(fileOf('a.mp4', 5_000_000));
      const upload = screen.getByRole('button', { name: 'Upload 5 MB' });
      expect(upload.hasAttribute('disabled')).toBe(true);

      fireEvent.click(screen.getByRole('radio', { name: 'Team theirs' }));
      fireEvent.click(upload);

      await waitFor(() =>
        expect(api.asked('FilmCreateVideo')).toEqual([
          expect.objectContaining({ teamId: 'theirs' }),
        ]),
      );
    });

    it('does not ask the staff of one team', async () => {
      show();
      await choose(fileOf('a.mp4', 5));
      expect(screen.queryByRole('radio')).toBeNull();
    });

    it('sends nothing when there is too little space', async () => {
      const text = 'The film needs 32 GB of free space, and there are 9 GB';
      show({ FilmCreateVideo: () => refusal('NOT_ENOUGH_SPACE', text) });
      await choose(fileOf('a.mp4', 5));
      press(/^Upload/);

      expect(await screen.findByText(text)).toBeTruthy();
      expect(uploads.start).not.toHaveBeenCalled();
      expect(names()).toHaveLength(1);
    });

    it('can be added to a game that has film', async () => {
      show({ videos: [aVideo()] });
      fireEvent.click(await screen.findByRole('button', { name: 'Add film' }));
      expect(await screen.findByLabelText(/Choose/)).toBeTruthy();
    });
  });

  describe('once it has begun', () => {
    const incomplete = aVideo({ state: 'UPLOADING' });

    it('shows how far it is, and that it waits for a connection', async () => {
      state = { kind: 'sending', sent: 6_560_000_000, total: 16_000_000_000 };
      show({ videos: [incomplete] });

      expect(await screen.findByText('41% · 6.6 GB of 16.0 GB')).toBeTruthy();
      expect(
        screen.getByRole('progressbar').getAttribute('aria-valuenow'),
      ).toBe('41');

      await become({ kind: 'waiting', sent: 1, total: 2 });
      expect(screen.getByText(/No connection/)).toBeTruthy();
    });

    it('is never at 100% before it has arrived', async () => {
      state = { kind: 'sending', sent: 15_999_999_999, total: 16_000_000_000 };
      show({ videos: [incomplete] });
      expect(await screen.findByText(/^99%/)).toBeTruthy();
    });

    it.each([
      ['begins', () => ({ startRun: aRun() })],
      ['was begun by another page', () => refusal('RUN_IN_PROGRESS')],
    ])('processing %s when all has arrived', async (_how, answer) => {
      const { api, now } = show({ FilmStartRun: answer });
      await choose(fileOf('a.mp4', 5));
      press(/^Upload/);
      await waitFor(() => expect(uploads.start).toHaveBeenCalled());
      const onArrived = vi.mocked(uploads.start).mock.calls[0][3];

      now.videos = [
        aVideo({
          runs: [
            {
              __typename: 'Run',
              id: 'run',
              state: 'QUEUED',
              createdAt: '2030-01-02T11:00:00Z',
            },
          ],
        }),
      ];
      await act(async () => onArrived());

      expect(
        await screen.findByRole('region', { name: 'Processing' }),
      ).toBeTruthy();
      expect(api.asked('FilmStartRun')).toEqual([{ videoId: 'video' }]);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('can be begun by hand if the page was closed just then', async () => {
      const { api } = show({ videos: [aVideo()] });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Start processing' }),
      );
      await waitFor(() =>
        expect(api.asked('FilmStartRun')).toEqual([{ videoId: 'video' }]),
      );
    });

    it('says why processing did not begin', async () => {
      show({
        videos: [aVideo()],
        FilmStartRun: () => refusal('SERVICE_UNAVAILABLE'),
      });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Start processing' }),
      );
      expect(await screen.findByText(/can't be reached/)).toBeTruthy();
    });

    it('goes on with the same files after the page was closed', async () => {
      kept = [{ videoId: 'video', gameId: 'game', expiresAt: 1, files: [] }];
      show({ videos: [incomplete] });
      expect(
        await screen.findByText('Choose the same files again to continue'),
      ).toBeTruthy();

      vi.mocked(uploads.resume).mockReturnValue('other-files');
      await choose(fileOf('other.mp4', 5));
      expect(screen.getByRole('alert').textContent).toMatch(
        /not the same files/,
      );

      vi.mocked(uploads.resume).mockReturnValue('resumed');
      await choose(fileOf('a.mp4', 5));
      expect(uploads.resume).toHaveBeenLastCalledWith(
        'user',
        'video',
        [expect.objectContaining({ name: 'a.mp4' })],
        expect.any(Function),
      );
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says that another device or window has begun it', async () => {
      show({ videos: [incomplete] });
      expect(
        await screen.findByText(
          /begun on another device or in another browser/,
        ),
      ).toBeTruthy();
      expect(screen.queryByLabelText(/Choose/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Delete film' })).toBeTruthy();
    });

    it.each([
      ['expired', /24 hours are over/],
      ['refused', /can't take this film any more/],
    ] as const)('says that it has %s', async (reason, text) => {
      state = { kind: 'failed', reason };
      show({ videos: [incomplete] });
      expect(await screen.findByText(text)).toBeTruthy();
    });

    it('stops when the film is deleted', async () => {
      state = { kind: 'sending', sent: 1, total: 2 };
      show({
        videos: [incomplete],
        FilmDeleteVideo: () => ({ deleteVideo: true }),
      });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Delete film' }),
      );
      press('Delete for good');
      await waitFor(() =>
        expect(uploads.forget).toHaveBeenCalledWith('user', 'video'),
      );
    });

    it('goes on when the page is left', async () => {
      state = { kind: 'sending', sent: 1, total: 2 };
      const { unmount } = show({ videos: [incomplete] });
      await screen.findByRole('progressbar');
      unmount();
      expect(uploads.forget).not.toHaveBeenCalled();
    });
  });
});
