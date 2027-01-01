/**
 * Sends a film through the whole system as a coach would: upload, start, follow,
 * answer. For trying it out until the app has a film screen. See
 * apps/soccer-stats/CLAUDE.md.
 *
 * The sign-in token comes from FILM_TOKEN only, and is never printed. It lasts
 * about a minute. The live updates keep their access for as long as they are
 * connected, but each change asks with the token again, so when it has run out
 * this says how to go on with a new one.
 */
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { parseArgs } from 'node:util';

import { createClient } from 'graphql-ws';

const COMMAND = 'pnpm nx try-film soccer-stats-video-api --';
const USAGE = `Usage: ${COMMAND} <game-id> <video-file> [--answers <file.json>]
  [--gateway http://localhost:3335] [--video-api http://localhost:3334] [--team <id>]
  To go on: --resume-video <id> or --resume-run <id>, instead of game and file`;
const STAFF = ['OWNER', 'MANAGER', 'COACH'];
/** Exit code when the person has something to do before it can go on. */
const NEEDS_YOU = 2;

const STEPS = `id state waitingForWorker steps {
  stepId label state error warnings progress { done total note }
  question { id kind message pictures proposed answeredAt }
}`;

interface Run {
  id: string;
  state: string;
  waitingForWorker: boolean;
  steps: {
    stepId: string;
    label: string;
    state: string;
    error: string | null;
    warnings: string[];
    progress: { done: number; total: number | null; note: string } | null;
    question: {
      id: string;
      kind: string;
      message: string;
      pictures: string[];
      proposed: unknown;
      answeredAt: string | null;
    } | null;
  }[];
}

/** Ends the program with this message, and nothing else. */
class Stop extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
  }
}

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    gateway: { type: 'string', default: 'http://localhost:3335' },
    'video-api': { type: 'string', default: 'http://localhost:3334' },
    answers: { type: 'string' },
    team: { type: 'string' },
    'resume-video': { type: 'string' },
    'resume-run': { type: 'string' },
  },
});
const authorization = `Bearer ${process.env['FILM_TOKEN']}`;
const videoApi = options['video-api'].replace(/\/$/, '');
const endpoint = `${options.gateway.replace(/\/$/, '')}/api/graphql`;

/** The command that goes on where this one had to stop. */
const goOn = (flag: string, id: string) => {
  const kept = (['answers', 'gateway', 'video-api'] as const)
    .filter((name) => options[name])
    .map((name) => ` --${name} "${options[name]}"`);
  return `${COMMAND} ${flag} ${id}${kept.join('')}`;
};

/** Asks the gateway. `resume` says how to go on if the token has run out. */
async function ask<T>(
  query: string,
  variables: Record<string, unknown>,
  resume?: string,
): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({ query, variables }),
  }).catch(() => {
    throw new Stop(`No answer from ${endpoint}. Is the gateway running?`);
  });
  const { data, errors } = await response.json();
  if (!errors) return data;
  const [{ message, extensions }] = errors;
  if (extensions?.code !== 'UNAUTHENTICATED') {
    throw new Stop(`${message} (${extensions?.code ?? response.status})`);
  }
  throw new Stop(
    'The sign-in token was refused; it lasts about a minute. Put a new one in ' +
      `FILM_TOKEN and run: ${resume ?? 'the same command again'}`,
    resume ? NEEDS_YOU : 1,
  );
}

/** The one team of the game whose film the caller may make. */
async function teamOf(gameId: string): Promise<string> {
  const { game, myTeamMemberships } = await ask<{
    game: { teams: { teamId: string; team: { name: string } }[] };
    myTeamMemberships: {
      teamId: string;
      isActive: boolean;
      roles: { role: string }[] | null;
    }[];
  }>(
    `query ($id: ID!) {
      game(id: $id) { teams { teamId team { name } } }
      myTeamMemberships { teamId isActive roles { role } }
    }`,
    { id: gameId },
  );
  const mine = game.teams.filter(({ teamId }) =>
    myTeamMemberships.some(
      (membership) =>
        membership.teamId === teamId &&
        membership.isActive &&
        membership.roles?.some(({ role }) => STAFF.includes(role)),
    ),
  );
  if (mine.length === 1) return mine[0].teamId;
  if (!mine.length) {
    throw new Stop('You are not on the staff of a team in this game');
  }
  const choices = mine.map(({ teamId, team }) => `${teamId} (${team.name})`);
  throw new Stop(`Say which team with --team: ${choices.join(', ')}`);
}

/** Makes a video and sends the file. The upload link needs no token. */
async function upload(gameId: string, file: string): Promise<string> {
  const found = await stat(file).catch(() => null);
  if (!found?.isFile()) throw new Stop(`There is no file ${file}`);
  const { createVideo } = await ask<{
    createVideo: { video: { id: string }; uploadUrls: string[] };
  }>(
    `mutation ($gameId: ID!, $teamId: ID!, $files: [NewVideoFile!]!) {
      createVideo(gameId: $gameId, teamId: $teamId, files: $files) {
        video { id }
        uploadUrls
      }
    }`,
    {
      gameId,
      teamId: options.team ?? (await teamOf(gameId)),
      files: [
        { size: found.size, extension: extname(file).slice(1).toLowerCase() },
      ],
    },
  );
  const { id } = createVideo.video;
  console.log(`Uploading video ${id} (${found.size} bytes)`);

  const link = videoApi + createVideo.uploadUrls[0];
  const send = async (
    method: string,
    headers: Record<string, string>,
    body?: ReadableStream,
  ) => {
    const response = await fetch(link, {
      method,
      headers: { 'tus-resumable': '1.0.0', ...headers },
      body,
      duplex: 'half',
    } as RequestInit).catch(() => {
      throw new Stop(`The upload to ${videoApi} broke off`);
    });
    if (!response.ok) throw new Stop(`The upload got ${response.status}`);
  };
  await send('POST', { 'upload-length': String(found.size) });
  await send(
    'PATCH',
    {
      'content-type': 'application/offset+octet-stream',
      'content-length': String(found.size),
      'upload-offset': '0',
    },
    Readable.toWeb(createReadStream(file)) as ReadableStream,
  );
  console.log('Uploaded');
  return id;
}

async function start(videoId: string): Promise<string> {
  const { startRun } = await ask<{ startRun: { id: string } }>(
    `mutation ($videoId: ID!) { startRun(videoId: $videoId) { id } }`,
    { videoId },
    goOn('--resume-video', videoId),
  );
  return startRun.id;
}

/** Answers from the file, which is read now, so that it can be written late. */
async function answer(
  runId: string,
  { id, kind, message, pictures, proposed }: Question,
): Promise<void> {
  console.log(`Question "${kind}": ${message}`);
  pictures.forEach((path) => console.log(`  picture: ${videoApi}${path}`));
  console.log(`  proposed: ${JSON.stringify(proposed)}`);
  const resume = goOn('--resume-run', runId);
  let answers: Record<string, unknown> = {};
  if (options.answers) {
    const text = await readFile(options.answers, 'utf8').catch(() => '{}');
    try {
      answers = JSON.parse(text);
    } catch {
      throw new Stop(`${options.answers} is not valid JSON`);
    }
  }
  if (answers[kind] === undefined) {
    throw new Stop(
      `To answer, put {"${kind}": <answer, shaped like the proposal>} in a ` +
        `JSON file, put a new token in FILM_TOKEN and run: ${resume}` +
        (options.answers ? '' : ' --answers <file.json>'),
      NEEDS_YOU,
    );
  }
  await ask(
    `mutation ($id: ID!, $answer: JSON!) {
      answerQuestion(id: $id, answer: $answer) { id }
    }`,
    { id, answer: answers[kind] },
    resume,
  );
  console.log('Answered');
}

type Question = NonNullable<Run['steps'][number]['question']>;

/** Prints what changes until the run ends. */
async function follow(runId: string): Promise<void> {
  const client = createClient({
    url: endpoint.replace(/^http/, 'ws'),
    connectionParams: { authorization },
    retryAttempts: 0,
  });
  const printed = new Map<string, string>();
  const answered = new Set<string>();
  const print = (key: string, line: string) => {
    if (printed.get(key) !== line) console.log(line);
    printed.set(key, line);
  };
  const resume = goOn('--resume-run', runId);

  try {
    const updates = client.iterate<{ runUpdated: Run }>({
      query: `subscription ($id: ID!) { runUpdated(runId: $id) { ${STEPS} } }`,
      variables: { id: runId },
    });
    for await (const { data, errors } of updates) {
      if (errors) throw new Stop(`${errors[0].message}. Go on with: ${resume}`);
      const run = (data as { runUpdated: Run }).runUpdated;
      print('run', `Run ${run.id}: ${run.state}`);
      if (run.waitingForWorker) print('worker', 'Waiting for a video worker');
      for (const step of run.steps) {
        const { done, total, note } = step.progress ?? {};
        const progress = step.progress
          ? ` ${done}${total ? `/${total}` : ''} ${note}`
          : '';
        const error = step.error ? `: ${step.error}` : '';
        print(step.stepId, `  ${step.label}: ${step.state}${progress}${error}`);
        step.warnings.forEach((warning) =>
          print(`${step.stepId} ${warning}`, `  warning: ${warning}`),
        );
        const { question } = step;
        if (
          step.state === 'NEEDS_INPUT' &&
          question &&
          !question.answeredAt &&
          !answered.has(question.id)
        ) {
          answered.add(question.id);
          await answer(runId, question);
        }
      }
      if (run.state === 'DONE') return;
      if (run.state === 'FAILED' || run.state === 'CANCELLED') {
        throw new Stop(`The run ended as ${run.state}`);
      }
    }
    throw new Stop(`The updates ended. Go on with: ${resume}`);
  } catch (error) {
    if (error instanceof Stop) throw error;
    // A closed socket or a refused subscription
    throw new Stop(`Lost the live updates. Go on with: ${resume}`);
  } finally {
    await client.dispose();
  }
}

async function main(): Promise<void> {
  if (!process.env['FILM_TOKEN']) {
    throw new Stop('Put your sign-in token in FILM_TOKEN');
  }
  let runId = options['resume-run'];
  if (!runId) {
    let videoId = options['resume-video'];
    if (!videoId) {
      const [gameId, file] = positionals;
      if (!gameId || !file) throw new Stop(USAGE);
      videoId = await upload(gameId, file);
    }
    runId = await start(videoId);
  }
  await follow(runId);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = error instanceof Stop ? error.exitCode : 1;
});
