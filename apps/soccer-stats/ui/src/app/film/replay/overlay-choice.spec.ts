import {
  keepChoice,
  keepSpaceInShirts,
  readChoice,
  readSpaceInShirts,
} from './overlay-choice';

describe('the choice of overlays', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('is shirt numbers at first, and then what was chosen', () => {
    expect([...readChoice()]).toEqual(['numbers']);
    keepChoice(new Set(['space', 'lanes']));
    expect([...readChoice()]).toEqual(['lanes', 'space']);
    keepChoice(new Set());
    expect([...readChoice()]).toEqual([]);
  });

  it.each(['{', '"lanes"', '{"lanes":true}', 'null'])(
    'is the first one again if %s was kept',
    (kept) => {
      localStorage.setItem('film.replay.overlays', kept);
      expect([...readChoice()]).toEqual(['numbers']);
    },
  );

  it('leaves out what is not an overlay', () => {
    localStorage.setItem('film.replay.overlays', '["trails", "shot", 3]');
    expect([...readChoice()]).toEqual(['shot']);
  });

  it('works where the browser keeps nothing', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect([...readChoice()]).toEqual(['numbers']);
    expect(() => keepChoice(new Set(['shot']))).not.toThrow();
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
