// @vitest-environment node
import { join } from 'node:path';

import { build } from 'vite';
import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

/** Operations of film, the protocol of its uploads, and its map. */
const TRACES = [
  'askAgain',
  'FilmPage',
  'ReplayPage',
  'upload-offset',
  'leaflet',
  'ibasemaps-api',
];

async function filesOf(mode: string, film?: string) {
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
    return output;
  } finally {
    if (before === undefined) delete process.env['VITE_FILM'];
    else process.env['VITE_FILM'] = before;
  }
}
const textOf = (file: Rollup.OutputChunk | Rollup.OutputAsset) =>
  String(file.type === 'chunk' ? file.code : file.source).toLowerCase();
const tracesIn = (files: (Rollup.OutputChunk | Rollup.OutputAsset)[]) =>
  TRACES.filter((trace) =>
    files.some((file) => textOf(file).includes(trace.toLowerCase())),
  );

describe('film in a build', () => {
  it('is not in that of the live app', async () => {
    expect(tracesIn(await filesOf('production'))).toEqual([]);
  }, 120_000);

  // Also shows that the search above would find it
  it('is loaded apart from the rest when it is on', async () => {
    const files = await filesOf('development', 'true');
    const first = files.filter((file) => file.type === 'chunk' && file.isEntry);

    expect(tracesIn(files)).toEqual(TRACES);
    expect(first).toHaveLength(1);
    expect(tracesIn(first)).toEqual([]);
    // And the map apart from the film page
    const page = files.filter((file) => textOf(file).includes('filmpage'));
    expect(tracesIn(page)).not.toContain('leaflet');
  }, 120_000);
});
