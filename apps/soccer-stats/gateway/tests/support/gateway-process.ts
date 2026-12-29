import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { compose } from '../../src/compose';

import { FakeSubgraph } from './fake-subgraph';

const PROJECT = join(__dirname, '../..');
const GATEWAY_BIN = join(
  dirname(require.resolve('@graphql-hive/gateway/package.json')),
  'dist/bin.js',
);

const START_MS = 60_000;
const READINESS_MS = 5_000;

/** Node code that ends the gateway when the tests' end of its stdin closes. */
const EXIT_WITH_TESTS =
  "process.stdin.on('end', () => process.exit()).resume();";

/** Runs the real gateway, with this project's config, in front of the subgraphs. */
export async function startGateway(stats: FakeSubgraph, video: FakeSubgraph) {
  const folder = await mkdtemp(join(tmpdir(), 'gateway-'));
  const supergraph = join(folder, 'supergraph.graphql');
  // Not the real address, so the tests show that *_API_URL is used
  const url = 'http://subgraph.invalid/api/graphql';
  const composed = compose([
    { name: stats.name, sdl: stats.sdl, url },
    { name: video.name, sdl: video.sdl, url },
  ]);
  await writeFile(supergraph, composed.supergraph);

  const port = await freePort();
  const gateway = spawn(
    process.execPath,
    [
      // Even a killed test run leaves no gateway behind
      `--import=data:text/javascript,${encodeURIComponent(EXIT_WITH_TESTS)}`,
      GATEWAY_BIN,
      'supergraph',
      '--config-path',
      'gateway.config.ts',
    ],
    {
      cwd: PROJECT,
      // Nothing from process.env: settings such as LOG_JSON change the log,
      // which the tests read, and it has colours unless told otherwise
      env: {
        NO_COLOR: '1',
        SUPERGRAPH: supergraph,
        PORT: String(port),
        STATS_API_URL: stats.url,
        VIDEO_API_URL: video.url,
      },
    },
  );
  let output = '';
  gateway.stdout.on('data', (chunk) => (output += chunk));
  gateway.stderr.on('data', (chunk) => (output += chunk));

  const stop = async () => {
    if (gateway.exitCode === null && gateway.kill('SIGKILL')) {
      await once(gateway, 'exit');
    }
    await rm(folder, { recursive: true });
  };

  const isUp = () =>
    fetch(`http://localhost:${port}/readiness`, {
      signal: AbortSignal.timeout(READINESS_MS),
    }).then(
      ({ ok }) => ok,
      () => false,
    );
  const deadline = Date.now() + START_MS;
  while (!(await isUp())) {
    if (gateway.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The gateway did not start:\n${output}`);
    }
    await delay(100);
  }

  return {
    httpUrl: `http://localhost:${port}/api/graphql`,
    wsUrl: `ws://localhost:${port}/api/graphql`,
    output: () => output,
    stop,
  };
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, 'close');
  return port;
}
