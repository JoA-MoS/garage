import { act, renderHook } from '@testing-library/react';

import { anInfoFile, aWindowFile } from './testing/a-moment';
import { useTracking } from './use-tracking';

const linksOf = (video: string, signature: string) => ({
  info: `/${video}/replay.json?${signature}`,
  windows: [`/${video}/window-0?${signature}`],
});

describe('useTracking', () => {
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    vi.stubGlobal('fetch', async (link: string) => {
      asked.push(link);
      return new Response(
        JSON.stringify(
          link.includes('info') || link.includes('replay.json')
            ? anInfoFile({ windows: 1, n: 900 })
            : aWindowFile(0),
        ),
      );
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the same tracking for new links, and another for another film', async () => {
    const { result, rerender, unmount } = renderHook(
      ({ links }) => useTracking(links, () => undefined),
      { initialProps: { links: linksOf('one', 'a') } },
    );
    await act(async () => undefined);
    await vi.waitFor(() =>
      expect(result.current.tracking?.at(0)).toMatchObject({ frame: 0 }),
    );
    const { tracking, version } = result.current;
    expect(version).toBeGreaterThan(0);

    rerender({ links: linksOf('one', 'b') });
    await act(async () => undefined);
    expect(result.current.tracking).toBe(tracking);
    expect(asked.at(-1)).toBe('/one/replay.json?b');

    rerender({ links: linksOf('two', 'b') });
    await act(async () => undefined);
    expect(result.current.tracking).not.toBe(tracking);
    unmount();
  });
});
