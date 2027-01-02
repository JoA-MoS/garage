import { act, screen } from '@testing-library/react';

import { aPage, aVideo, fakeFilmApi, refusal } from '../testing/fake-film';
import type { Answers } from '../testing/fake-film';

import { ReplayPage } from './replay-page';
import { anInfoFile, aWindowFile } from './testing/a-moment';
import { fakeCanvas } from './testing/fake-canvas';
import { fakeVideo } from './testing/fake-video';

const aReplay = (id: string, signature = 'a') =>
  aVideo({
    id,
    film: `/${id}/video.mp4?${signature}`,
    replay: {
      __typename: 'VideoReplay',
      info: `/${id}/replay.json?${signature}`,
      windows: [`/${id}/window-0?${signature}`],
    } as never,
  });

describe('ReplayPage', () => {
  let video: ReturnType<typeof fakeVideo>;
  let canvas: ReturnType<typeof fakeCanvas>;
  let linkStatus: number;
  const show = (answers: Answers, address = '/games/game/film/replay') => {
    const api = fakeFilmApi(answers);
    api.render(<ReplayPage gameId="game" />, address);
    return api;
  };
  const source = async () => {
    await screen.findByRole('button', { name: 'Play' });
    return video.element().getAttribute('src');
  };

  beforeEach(() => {
    linkStatus = 200;
    video = fakeVideo();
    canvas = fakeCanvas();
    vi.stubGlobal('fetch', async (link: string) =>
      linkStatus === 200 || !link.endsWith('?a')
        ? new Response(
            JSON.stringify(
              link.includes('replay.json')
                ? anInfoFile({ n: 900, windows: 1 })
                : aWindowFile(0),
            ),
          )
        : new Response(null, { status: linkStatus }),
    );
  });
  afterEach(() => {
    video.remove();
    canvas.remove();
  });

  it('opens the latest film that is ready, or the one in the address', async () => {
    const videos = [aVideo({ id: 'new' }), aReplay('two'), aReplay('one')];
    show({ ReplayPage: () => aPage({ videos }) });
    expect(await source()).toBe('/two/video.mp4?a');
    video.remove();
    video = fakeVideo();

    show(
      { ReplayPage: () => aPage({ videos }) },
      '/games/game/film/replay?video=one',
    );
    expect(await source()).toBe('/one/video.mp4?a');
  });

  it('says that a film is not ready, and leads to it', async () => {
    show(
      { ReplayPage: () => aPage({ videos: [aVideo({ id: 'new' })] }) },
      '/games/game/film/replay?video=new',
    );
    await screen.findByText('This film isn’t ready for Replay yet.');
    expect(
      screen.getByRole('link', { name: 'Go to the film' }).getAttribute('href'),
    ).toBe('/games/game/film?video=new');
  });

  it('is for the staff of the team', async () => {
    show({ ReplayPage: () => aPage({ videos: [], staffOf: [] }) });
    expect((await screen.findByRole('alert')).textContent).toMatch(
      'Only the team',
    );
  });

  it('can try again when nothing could be loaded', async () => {
    let isDown = true;
    show({
      ReplayPage: () =>
        isDown
          ? refusal('INTERNAL_SERVER_ERROR')
          : aPage({ videos: [aReplay('one')] }),
    });
    const again = await screen.findByRole('button', { name: 'Try again' });
    isDown = false;
    act(() => again.click());
    expect(await source()).toBe('/one/video.mp4?a');
  });

  it('gets new links when one has ended, and keeps the place', async () => {
    let signature = 'a';
    linkStatus = 403;
    const api = show({
      ReplayPage: () => {
        const videos = [aReplay('one', signature)];
        signature = 'b';
        return aPage({ videos });
      },
    });
    await source();
    video.hasLoaded();
    video.show(42);
    await vi.waitFor(() => expect(api.asked('ReplayPage')).toHaveLength(2));
    await act(async () => undefined);
    expect(video.element().getAttribute('src')).toBe('/one/video.mp4?a');

    video.breaks();
    expect(video.element().getAttribute('src')).toBe('/one/video.mp4?b');
    video.startsAnew();
    video.hasLoaded();
    expect(video.element().currentTime).toBe(42);
  });

  it('stays while the worker replaces the files', async () => {
    let videos = [aReplay('one')];
    const api = show({ ReplayPage: () => aPage({ videos }) });
    await source();
    videos = [aVideo({ id: 'one', film: '/one/video.mp4?a', replay: null })];
    video.breaks();
    await vi.waitFor(() => expect(api.asked('ReplayPage')).toHaveLength(2));
    await act(async () => undefined);
    expect(video.element()).toBeTruthy();
    expect(screen.queryByText(/isn’t ready/)).toBeNull();
  });
});
