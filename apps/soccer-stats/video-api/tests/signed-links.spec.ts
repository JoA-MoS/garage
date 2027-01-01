import {
  isSignedLink,
  linkTo,
  mediaLink,
  sign,
  verify,
} from '../src/media/signed-links';

const HOUR = 3_600_000;

describe('signed links', () => {
  const before = process.env;
  const expiresAt = new Date(Date.now() + HOUR);
  const signature = () => sign('media', 'video', 'step/file.jpg', expiresAt);

  beforeEach(() => {
    process.env = { ...before, MEDIA_SECRET: 'test-media-secret' };
  });
  afterEach(() => {
    process.env = before;
  });

  it('takes what it signed', () => {
    expect(
      verify('media', 'video', 'step/file.jpg', expiresAt, signature()),
    ).toBe(true);
  });

  it.each([
    ['scope', 'upload', 'video', 'step/file.jpg', expiresAt],
    ['video', 'media', 'other', 'step/file.jpg', expiresAt],
    ['path', 'media', 'video', 'step/other.jpg', expiresAt],
    // The same text, divided differently
    ['division', 'media', 'video/step', 'file.jpg', expiresAt],
    ['time', 'media', 'video', 'step/file.jpg', new Date(+expiresAt + 1)],
    ['impossible time', 'media', 'video', 'step/file.jpg', new Date(NaN)],
  ] as const)('refuses another %s', (_name, scope, id, path, until) => {
    expect(verify(scope, id, path, until, signature())).toBe(false);
  });

  it.each(['', 'x', 'ü'.repeat(43)])('refuses the signature "%s"', (other) => {
    expect(verify('media', 'video', 'step/file.jpg', expiresAt, other)).toBe(
      false,
    );
  });

  it('refuses a signature made with another secret', () => {
    const made = signature();
    process.env['MEDIA_SECRET'] = 'another-secret';

    expect(verify('media', 'video', 'step/file.jpg', expiresAt, made)).toBe(
      false,
    );
  });

  it('refuses its own signature once it has expired', () => {
    const now = jest.spyOn(Date, 'now');
    const made = signature();
    const check = () =>
      verify('media', 'video', 'step/file.jpg', expiresAt, made);

    now.mockReturnValue(+expiresAt - 1);
    expect(check()).toBe(true);
    now.mockReturnValue(+expiresAt);
    expect(check()).toBe(false);
    now.mockRestore();
  });

  it('gives the same link for an hour, which works for 4 to 5 hours', () => {
    const now = jest.spyOn(Date, 'now');
    const at = (time: number) => {
      now.mockReturnValue(time);
      const link = mediaLink('video', 'step/file.jpg');
      const until = +(/expires=(\d+)/.exec(link) as RegExpExecArray)[1];
      return { link, hours: (until - time) / HOUR };
    };
    const hour = 500_000 * HOUR;

    const first = at(hour + 1);
    const last = at(hour + HOUR);
    const next = at(hour + HOUR + 1);
    now.mockRestore();

    expect(last.link).toBe(first.link);
    expect(next.link).not.toBe(first.link);
    expect(last.hours).toBe(4);
    expect(first.hours).toBeGreaterThan(4);
    expect(first.hours).toBeLessThan(5);
  });

  it('reads the link it made', () => {
    const link = linkTo('media', 'video', 'step/file.jpg', expiresAt);
    const isGood = (url: string) =>
      isSignedLink('media', 'video', 'step/file.jpg', url);

    expect(link).toMatch(/^\/api\/film\/media\/video\/step\/file\.jpg\?/);
    expect(isGood(link)).toBe(true);
    expect(isGood(link.replace(/expires=\d+/, 'expires='))).toBe(false);
    expect(isGood(link.replace(/signature=.*/, ''))).toBe(false);
    expect(isGood('/api/film/media/video/step/file.jpg')).toBe(false);
  });
});
