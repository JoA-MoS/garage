import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import { writeLocalSecrets } from '../src/setup/local-secrets';

const API = 'apps/soccer-stats/video-api/.env.local';
const WORKER = 'apps/soccer-stats/video-worker/.env.local';

describe('writeLocalSecrets', () => {
  let workspace: string;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'video-setup-'));
    for (const file of [API, WORKER]) {
      await mkdir(join(workspace, file, '..'), { recursive: true });
    }
  });

  afterEach(() => rm(workspace, { recursive: true }));

  const text = (file: string) => readFile(join(workspace, file), 'utf8');
  const values = async (file: string) => parseEnv(await text(file));
  const put = (file: string, content: string) =>
    writeFile(join(workspace, file), content);

  it('gives the worker the token it shares with the API, and no more', async () => {
    const report = await writeLocalSecrets(workspace, {});

    const api = await values(API);
    expect(api['VIDEO_WORKER_TOKEN']).toMatch(/^[\w-]{43}$/);
    expect(api['MEDIA_SECRET']).toMatch(/^[\w-]{43}$/);
    expect(api['MEDIA_SECRET']).not.toBe(api['VIDEO_WORKER_TOKEN']);
    expect(await values(WORKER)).toEqual({
      VIDEO_WORKER_TOKEN: api['VIDEO_WORKER_TOKEN'],
    });

    const printed = report.join('\n');
    expect(printed).not.toContain(api['VIDEO_WORKER_TOKEN']);
    expect(printed).not.toContain(api['MEDIA_SECRET']);
  });

  it('changes nothing the second time', async () => {
    await writeLocalSecrets(workspace, {});
    const before = [await text(API), await text(WORKER)];

    await writeLocalSecrets(workspace, {});

    expect([await text(API), await text(WORKER)]).toEqual(before);
  });

  it('keeps what is there, and copies it to the file that lacks it', async () => {
    await put(API, 'CLERK_SECRET_KEY=sk_test_local\nMEDIA_SECRET=');
    await put(WORKER, 'VIDEO_WORKER_TOKEN=already-here');

    await writeLocalSecrets(workspace, {});

    const api = await values(API);
    expect(api['CLERK_SECRET_KEY']).toBe('sk_test_local');
    expect(api['VIDEO_WORKER_TOKEN']).toBe('already-here');
    expect(api['MEDIA_SECRET']).toBeTruthy();
    expect((await values(WORKER))['VIDEO_WORKER_TOKEN']).toBe('already-here');
  });

  // Values that only read back whole if they are quoted
  it.each([
    `'with # a hash'`,
    `' spaces at the edges '`,
    `"an ' apostrophe # too"`,
    '`both \' and " quotes`',
  ])('copies the token %s without changing it', async (written) => {
    const token = written.slice(1, -1);
    for (const [from, to] of [
      [API, WORKER],
      [WORKER, API],
    ]) {
      await put(from, `VIDEO_WORKER_TOKEN=${written}\n`);
      await put(to, '');

      await writeLocalSecrets(workspace, {});

      expect((await values(from))['VIDEO_WORKER_TOKEN']).toBe(token);
      expect((await values(to))['VIDEO_WORKER_TOKEN']).toBe(token);
    }
  });

  it('says so, without the values, when the two files disagree', async () => {
    await put(API, 'VIDEO_WORKER_TOKEN=one-token\n');
    await put(WORKER, 'VIDEO_WORKER_TOKEN=another-token\n');

    const report = (await writeLocalSecrets(workspace, {})).join('\n');

    expect(report).toContain('VIDEO_WORKER_TOKEN differs');
    expect(report).not.toMatch(/one-token|another-token/);
    expect((await values(API))['VIDEO_WORKER_TOKEN']).toBe('one-token');
    expect((await values(WORKER))['VIDEO_WORKER_TOKEN']).toBe('another-token');
  });

  it('says where to add CLERK_SECRET_KEY, and does not make one up', async () => {
    const report = (await writeLocalSecrets(workspace, {})).join('\n');

    expect(report).toContain(`Add CLERK_SECRET_KEY to ${API}`);
    expect((await values(API))['CLERK_SECRET_KEY']).toBeUndefined();
  });

  it('does not ask for a CLERK_SECRET_KEY that is there', async () => {
    await put(API, 'CLERK_SECRET_KEY=sk_test_local\n');
    const inFile = await writeLocalSecrets(workspace, {});
    await rm(join(workspace, API));
    const inEnvironment = await writeLocalSecrets(workspace, {
      CLERK_SECRET_KEY: 'sk_test_local',
    });

    expect([...inFile, ...inEnvironment].join('\n')).not.toContain('CLERK');
  });
});
