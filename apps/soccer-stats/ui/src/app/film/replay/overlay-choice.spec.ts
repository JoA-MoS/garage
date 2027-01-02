import {
  keepChoice,
  keepSpaceInShirts,
  readChoice,
  readSpaceInShirts,
} from './overlay-choice';

describe('the choice of overlays', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  const kept = () => {
    const { film, map } = readChoice();
    return { film: [...film], map: [...map] };
  };
  const FIRST = { film: ['numbers'], map: ['numbers'] };

  it('is shirt numbers at first, and then what was chosen for each', () => {
    expect(kept()).toEqual(FIRST);
    keepChoice({ film: new Set(['lanes']), map: new Set(['space', 'lanes']) });
    expect(kept()).toEqual({ film: ['lanes'], map: ['lanes', 'space'] });
    keepChoice({ film: new Set(), map: new Set() });
    expect(kept()).toEqual({ film: [], map: [] });
  });

  it('takes a choice from when both had the same', () => {
    localStorage.setItem('film.replay.overlays', '["trails", "shot", 3]');
    expect(kept()).toEqual({ film: ['shot'], map: ['shot'] });
  });

  it.each(['{', '"lanes"', '{"lanes":true}', '{"film":1}', 'null', '3'])(
    'is the first one again if %s was kept',
    (text) => {
      localStorage.setItem('film.replay.overlays', text);
      expect(kept()).toEqual(FIRST);
    },
  );

  it('works where the browser keeps nothing', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(kept()).toEqual(FIRST);
    expect(() =>
      keepChoice({ film: new Set(['shot']), map: new Set() }),
    ).not.toThrow();
    expect(readSpaceInShirts()).toBe(false);
    expect(() => keepSpaceInShirts(true)).not.toThrow();
  });

  it('remembers whether space has the colours of the shirts', () => {
    expect(readSpaceInShirts()).toBe(false);
    keepSpaceInShirts(true);
    expect(readSpaceInShirts()).toBe(true);
    keepSpaceInShirts(false);
    expect(readSpaceInShirts()).toBe(false);
  });
});
