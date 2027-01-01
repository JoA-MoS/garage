// @vitest-environment node
import { join } from 'node:path';

import { build } from 'vite';
import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

/** Operations of film, and the protocol of its uploads. */
const TRACES = ['askAgain', 'FilmPage', 'upload-offset'];

async function chunksOf(mode: string, film?: string) {
  const before = process.env['VITE_FILM'];
  if (film) process.env['VITE_FILM'] = film;
  else delete process.env['VITE_FILM'];
  try {
    const { output } = (await build({
      root: join(__dirname, '..'),
      configFile: join(__dirname, '../vite.config.ts'),
      mode,
      logLevel: 'error',
      build: { write: false, minify: false, reportCompressedSize: false },
    })) as Rollup.RollupOutput;
    return output.filter((file) => file.type === 'chunk');
  } finally {
    if (before === undefined) delete process.env['VITE_FILM'];
    else process.env['VITE_FILM'] = before;
  }
}
const tracesIn = (chunks: Rollup.OutputChunk[]) =>
  TRACES.filter((trace) =>
    chunks.some(({ code }) => code.toLowerCase().includes(trace.toLowerCase())),
  );

describe('film in a build', () => {
  it('is not in that of the live app', async () => {
    expect(tracesIn(await chunksOf('production'))).toEqual([]);
  }, 120_000);

  // Also shows that the search above would find it
  it('is loaded apart from the rest when it is on', async () => {
    const chunks = await chunksOf('development', 'true');
    const first = chunks.filter(({ isEntry }) => isEntry);

    expect(tracesIn(chunks)).toEqual(TRACES);
    expect(first).toHaveLength(1);
    expect(tracesIn(first)).toEqual([]);
  }, 120_000);
});
