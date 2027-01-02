import { ApolloClient, ApolloLink, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render } from '@testing-library/react';
import { GraphQLError } from 'graphql';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

import type {
  FilmQuestion,
  FilmRun,
  FilmStep,
  FilmVideo,
} from '../film-operations';
import { createFilmCache } from '../film-client';

// jsdom has no screen. This is a large one.
window.matchMedia ??= () =>
  ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

type Variables = Record<string, unknown>;
/** The data, or the error, for an operation, by its name. */
export type Answers = Record<string, (variables: Variables) => unknown>;

/** What the API says when it refuses. */
export const refusal = (code: string, message = 'No') =>
  new GraphQLError(message, { extensions: { code } });

/**
 * Stands in for the APIs. Keeps what was asked, and sends live updates of runs
 * when told to.
 */
export function fakeFilmApi(given: Answers) {
  const answers: Answers = { FilmVenues: () => ({ venues: [] }), ...given };
  const asked: { name: string; variables: Variables }[] = [];
  const listeners = new Set<(run: FilmRun) => void>();
  const ends = new Set<() => void>();
  const link = new ApolloLink(({ operationName, variables }) => {
    const name = operationName ?? '';
    return new Observable((observer) => {
      if (name === 'FilmRunUpdated') {
        const listener = (run: FilmRun) =>
          observer.next({ data: { runUpdated: run } });
        const end = () => observer.complete();
        listeners.add(listener);
        ends.add(end);
        return () => {
          listeners.delete(listener);
          ends.delete(end);
        };
      }
      asked.push({ name, variables });
      void (async () => {
        await Promise.resolve();
        const answer = answers[name];
        if (!answer) throw new Error(`The test has no answer for ${name}`);
        const given = await answer(variables);
        if (given instanceof GraphQLError) {
          observer.next({ data: null, errors: [given] });
        } else {
          observer.next(
            given && typeof given === 'object' && 'errors' in given
              ? (given as object)
              : { data: given as Record<string, unknown> },
          );
        }
        observer.complete();
      })().catch((error) => observer.error(error));
      return undefined;
    });
  });
  const client = new ApolloClient({
    link,
    cache: createFilmCache(),
    defaultOptions: {
      watchQuery: { errorPolicy: 'all' },
      query: { errorPolicy: 'all' },
    },
  });
  return {
    client,
    /** The variables of each time that this was asked. */
    asked: (name: string) =>
      asked.filter((one) => one.name === name).map((one) => one.variables),
    update: (run: FilmRun) =>
      act(async () => listeners.forEach((listener) => listener(run))),
    /** As when the API stops: the updates end, and nothing says why. */
    endUpdates: () => act(async () => [...ends].forEach((end) => end())),
    get isWatched() {
      return listeners.size > 0;
    },
    wrap: (children: ReactNode, address = '/games/game/film') => (
      <MemoryRouter initialEntries={[address]}>
        <ApolloProvider client={client}>{children}</ApolloProvider>
      </MemoryRouter>
    ),
    render(children: ReactNode, address?: string) {
      return render(this.wrap(children, address));
    },
  };
}

export const aVideo = (changes: Partial<FilmVideo> = {}): FilmVideo => ({
  __typename: 'Video',
  id: 'video',
  gameId: 'game',
  teamId: 'ours',
  state: 'READY',
  createdAt: '2030-01-02T10:00:00Z',
  film: null,
  replay: null,
  files: [{ __typename: 'VideoFile', size: 1000, uploaded: true }],
  settings: { __typename: 'VideoSettings', version: 1, document: {} },
  runs: [],
  ...changes,
});

export const aStep = (
  stepId: string,
  changes: Partial<FilmStep> = {},
): FilmStep => ({
  __typename: 'RunStep',
  id: `step-${stepId}`,
  stepId,
  label: `Step ${stepId}`,
  description: `Does ${stepId}.`,
  needs: [],
  state: 'WAITING',
  progress: null,
  duration: null,
  expectedSeconds: null,
  warnings: [],
  error: null,
  pictures: [],
  measurements: null,
  question: null,
  ...changes,
});

export const aRun = (changes: Partial<FilmRun> = {}): FilmRun => ({
  __typename: 'Run',
  id: 'run',
  videoId: 'video',
  state: 'RUNNING',
  createdAt: '2030-01-02T11:00:00Z',
  startedAt: '2030-01-02T11:00:00Z',
  finishedAt: null,
  waitingForWorker: false,
  steps: [],
  ...changes,
});

/** The answer to the page's query. */
export const aPage = ({
  videos = [aVideo()] as FilmVideo[] | null,
  staffOf = ['ours'],
} = {}) => ({
  game: {
    __typename: 'Game',
    id: 'game',
    name: 'The game',
    teams: ['ours', 'theirs'].map((id) => ({
      __typename: 'GameTeam',
      id: `in-game-${id}`,
      team: { __typename: 'Team', id, name: `Team ${id}` },
    })),
    videos,
  },
  myTeamMemberships: staffOf.map((teamId) => aMembership(teamId)),
});

export const aMembership = (
  teamId: string,
  role = 'COACH',
  isActive = true,
) => ({
  __typename: 'TeamMember',
  id: `member-${teamId}`,
  teamId,
  isActive,
  roles: [{ __typename: 'TeamMemberRole', id: `role-${teamId}`, role }],
});

export const aQuestion = (
  kind: string,
  changes: Partial<FilmQuestion> = {},
): FilmQuestion => ({
  __typename: 'Question',
  id: 'question',
  kind,
  message: 'A question',
  pictures: [],
  details: {},
  proposed: null,
  previous: null,
  answer: null,
  answeredAt: null,
  ...changes,
});
