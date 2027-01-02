import { aGame, anInfoFile, aWindowFile } from './testing/a-moment';
import { readInfo, readWindow } from './read-tracking';
import { createTracking } from './tracking';
import type { Found } from './tracking';

const linksFor = (signature: string, windows = 10) => ({
  info: `/replay.json?${signature}`,
  windows: Array.from(
    { length: windows },
    (_, index) => `/window-${index}?${signature}`,
  ),
});

describe('reading the worker’s files', () => {
  it('turns codes into roles, and a missing number into null', () => {
    const p = [0, 1, 2, 3, 4, 5].map((code) => [
      code, 2, code, code ? 0 : 25, 10 + code, 1, -1, 7,
    ]); // prettier-ignore
    const [moment] = readWindow(
      {
        made: 'first',
        index: 2,
        frames: [{ p, b: [3, 4], g: [[5, 6, 3, 12, 99]], H: null }],
      },
      aGame(),
    );

    expect(moment.people.map(({ role, isKeeper }) => [role, isKeeper])).toEqual(
      [
        ['us', false],
        ['them', false],
        ['us', true],
        ['them', true],
        ['official', false],
        ['unknown', false],
      ],
    );
    expect(moment.people.map(({ number }) => number)).toEqual([
      25,
      ...Array(5).fill(null),
    ]);
    expect(moment.people[0]).toMatchObject({
      x: 0,
      y: 2,
      trackId: 10,
      speed: { x: 1, y: -1 },
    });
    expect(moment).toMatchObject({
      frame: 1800,
      time: 60,
      ball: { x: 3, y: 4 },
      toFilm: null,
    });
    expect(moment.lastSeen).toEqual([
      { x: 5, y: 6, role: 'them', isKeeper: true, secondsAgo: 12, trackId: 99 },
    ]);
  });

  it('reads what holds for the whole game', () => {
    expect(readInfo(anInfoFile())).toEqual(
      aGame({ attack: { us: [[0, 1]], them: [[0, -1]] } }),
    );
  });
});

describe('the tracking of a film', () => {
  /** What each address answers. By default, what belongs there. */
  let answers: (path: string, link: string) => unknown;
  let asked: string[];
  let aborted: string[];
  const onChange = vi.fn();
  const onStale = vi.fn();
  let stop: () => void;

  const usual = (path: string) =>
    path === '/replay.json'
      ? anInfoFile()
      : aWindowFile(Number(path.split('-')[1]));
  const begin = (links = linksFor('a')) => {
    const tracking = createTracking(links, { onChange, onStale });
    stop = tracking.stop;
    return tracking;
  };
  const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const windowAt = (found: Found) =>
    typeof found === 'string' ? found : found.people[0].x;
  const since = async (act: () => void) => {
    asked = [];
    act();
    await settle();
    return asked;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    onChange.mockReset();
    onStale.mockReset();
    asked = [];
    aborted = [];
    answers = usual;
    vi.stubGlobal('fetch', async (link: string, { signal }: RequestInit) => {
      const path = link.split('?')[0];
      asked.push(path);
      signal?.addEventListener('abort', () => aborted.push(path));
      const answer = await answers(path, link);
      if (typeof answer === 'number') {
        return new Response(null, { status: answer });
      }
      return new Response(JSON.stringify(answer));
    });
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loads the start of the film first', async () => {
    const tracking = begin();
    expect(tracking.at(0)).toBe('loading');
    await settle();

    expect(asked).toEqual(['/replay.json', '/window-0', '/window-1']);
    expect(windowAt(tracking.at(899))).toBe(0);
    expect(windowAt(tracking.at(900))).toBe(1);
    expect(tracking.at(1800)).toBe('loading');
    expect(tracking.at(9000)).toBe('past the end');
    expect(onChange).toHaveBeenCalled();
  });

  it('starts at the place that was wanted before the first file came', async () => {
    const tracking = begin();
    tracking.want(4000);
    await settle();

    expect(asked).toEqual([
      '/replay.json',
      '/window-4',
      '/window-5',
      '/window-3',
    ]);
  });

  it('after a jump loads there first, and ignores what comes late', async () => {
    const late: (() => void)[] = [];
    answers = (path) =>
      ['/window-0', '/window-1'].includes(path)
        ? new Promise((resolve) => late.push(() => resolve(usual(path))))
        : usual(path);
    const tracking = begin();
    await settle();

    expect(await since(() => tracking.want(4000))).toEqual([
      '/window-4',
      '/window-5',
      '/window-3',
    ]);
    expect(aborted).toEqual(['/window-0', '/window-1']);
    expect(windowAt(tracking.at(4000))).toBe(4);
    late.forEach((answer) => answer());
    await settle();
    expect(windowAt(tracking.at(4000))).toBe(4);
    expect(tracking.at(0)).toBe('loading');
  });

  it('asks for nothing twice while the film plays', async () => {
    const tracking = begin();
    await settle();
    expect(await since(() => tracking.want(1))).toEqual([]);
    expect(await since(() => tracking.want(901))).toEqual(['/window-2']);
  });

  it('keeps the five windows nearest to the last place', async () => {
    const tracking = begin();
    await settle();
    for (const index of [1, 2, 3, 4, 5]) {
      tracking.want(index * 900);
      await settle();
    }

    const kept = Array.from({ length: 10 }, (_, i) => tracking.at(i * 900));
    expect(kept.flatMap((found) =>
      typeof found === 'string' ? [] : [found.people[0].x],
    )).toEqual([2, 3, 4, 5, 6]); // prettier-ignore
  });

  it('tries a lost connection again, and then says so', async () => {
    let isDown = true;
    answers = (path) => {
      if (isDown && path === '/window-0') throw new TypeError('no network');
      return usual(path);
    };
    const tracking = begin();
    await settle(13_999);
    expect(tracking.at(0)).toBe('loading');
    await settle(1);
    expect(tracking.at(0)).toBe('failed');
    expect(asked.filter((path) => path === '/window-0')).toHaveLength(4);
    expect(await since(() => tracking.want(5))).toEqual([]);

    isDown = false;
    tracking.retry();
    await settle();
    expect(windowAt(tracking.at(0))).toBe(0);
    expect(onStale).not.toHaveBeenCalled();
  });

  it('tries a failed window again after a visit to another', async () => {
    answers = (path) => (path === '/window-0' ? 500 : usual(path));
    const tracking = begin();
    await settle(14_000);
    expect(tracking.at(0)).toBe('failed');

    answers = usual;
    tracking.want(900);
    await settle();
    expect(windowAt(tracking.at(0))).toBe(0);
  });

  it.each([403, 404])('asks for new links once at %i', async (status) => {
    const tracking = begin();
    await settle();
    answers = (path, link) => (link.endsWith('?a') ? status : usual(path));
    tracking.want(4000);
    await settle(9000);
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(tracking.at(4000)).toBe('loading');

    tracking.renew(linksFor('b'));
    await settle();
    expect(windowAt(tracking.at(4000))).toBe(4);
    expect(onStale).toHaveBeenCalledTimes(1);
  });

  it('asks for links again when the new ones do not come', async () => {
    answers = () => 403;
    begin();
    await settle(13_000);
    expect(onStale).toHaveBeenCalledTimes(2);
  });

  it('keeps what it has when only the links are new', async () => {
    const tracking = begin();
    await settle();
    expect(await since(() => tracking.renew(linksFor('b')))).toEqual([
      '/replay.json',
    ]);
    expect(windowAt(tracking.at(0))).toBe(0);
    expect(await since(() => tracking.renew(linksFor('b')))).toEqual([]);
  });

  it('never mixes two makings of the files', async () => {
    const tracking = begin();
    await settle();
    answers = (path) =>
      path === '/replay.json'
        ? anInfoFile({ made: 'second' })
        : aWindowFile(Number(path.split('-')[1]), 'second');
    tracking.want(1800);
    await settle();
    expect(tracking.at(1800)).toBe('loading');
    expect(onStale).toHaveBeenCalledTimes(1);

    await settle(3000);
    expect(tracking.info?.made).toBe('second');
    expect(windowAt(tracking.at(1800))).toBe(2);
    expect(tracking.at(0)).toBe('loading'); // it was of the first making
  });

  it('does nothing more once it is stopped', async () => {
    const tracking = begin();
    tracking.stop();
    await settle(20_000);
    expect(
      await since(() => {
        tracking.want(4000);
        tracking.renew(linksFor('b'));
        tracking.retry();
      }),
    ).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    expect(onStale).not.toHaveBeenCalled();
  });
});
