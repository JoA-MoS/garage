import { Logger } from '@nestjs/common';

import { AccessError, failureOf } from './access-error';

// Less than the 10 s in which the gateway gives up on a new connection
const TIMEOUT_MS = 5_000;

/** Not guest coaches, who may track a game but not see film. */
const FILM_ROLES = ['OWNER', 'MANAGER', 'COACH'];

export interface Viewer {
  /** Their id in the stats API, not at the sign-in service. */
  userId: string;
  filmTeamIds: Set<string>;
}

export interface StatsGame {
  id: string;
  playersPerTeam: number;
  teams: { teamId: string; name: string }[];
}

interface ViewerData {
  /** Null, in fact, if stats does not know the caller. */
  my: { user: { id: string } };
  myTeamMemberships: {
    teamId: string;
    isActive: boolean;
    roles: { role: string }[] | null;
  }[];
}

interface GameData {
  game: {
    id: string;
    format: { playersPerTeam: number };
    teams: { teamId: string; team: { name: string } }[] | null;
  };
}

interface ShirtNumbersData {
  team: { roster: { jerseyNumber: string | null }[] };
}

interface Answer<Data> {
  data?: Data | null;
  errors?: { extensions?: { code?: string; status?: number } }[];
}

/**
 * Asks the stats API, always as the caller. None of these queries may ask for
 * anything about a player but a shirt number.
 *
 * Its errors and logs never hold a token, or anything that stats answered.
 */
export class StatsClient {
  private readonly logger = new Logger(StatsClient.name);

  constructor(
    private readonly url: string,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  async viewer(authorization: string): Promise<Viewer> {
    return this.ask(
      authorization,
      `query FilmViewer {
        my { user { id } }
        myTeamMemberships { teamId isActive roles { role } }
      }`,
      {},
      ({ my, myTeamMemberships }: ViewerData) => ({
        userId: my.user.id,
        filmTeamIds: new Set(
          myTeamMemberships
            .filter(
              ({ isActive, roles }) =>
                isActive &&
                roles?.some(({ role }) => FILM_ROLES.includes(role)),
            )
            .map(({ teamId }) => teamId),
        ),
      }),
    );
  }

  /** @throws FORBIDDEN unless the caller is on one of the game's teams */
  async game(authorization: string, gameId: string): Promise<StatsGame> {
    return this.ask(
      authorization,
      `query FilmGame($id: ID!) {
        game(id: $id) {
          id
          format { playersPerTeam }
          teams { teamId team { name } }
        }
      }`,
      { id: gameId },
      ({ game }: GameData) => ({
        id: game.id,
        playersPerTeam: game.format.playersPerTeam,
        teams: (game.teams ?? []).map(({ teamId, team }) => ({
          teamId,
          name: team.name,
        })),
      }),
    );
  }

  /** Stats gives none of a team that the caller is not on. */
  async shirtNumbers(authorization: string, teamId: string): Promise<number[]> {
    return this.ask(
      authorization,
      `query FilmShirtNumbers($id: ID!) {
        team(id: $id) { roster { jerseyNumber } }
      }`,
      { id: teamId },
      // Stats keeps them as text, and a player may have none
      ({ team }: ShirtNumbersData) =>
        team.roster
          .map(({ jerseyNumber }) => jerseyNumber ?? '')
          .filter((jerseyNumber) => /^\d+$/.test(jerseyNumber))
          .map(Number),
    );
  }

  private async ask<Data, Result>(
    authorization: string,
    query: string,
    variables: Record<string, string>,
    read: (data: Data) => Result,
  ): Promise<Result> {
    let ok: boolean;
    let answer: Answer<Data> | null;
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      ok = response.ok;
      answer = await response.json();
    } catch (error) {
      throw this.unavailable(`gave no answer: ${failureOf(error)}`);
    }

    // It reports a game or team that does not exist by status alone
    const refused = answer?.errors?.some(
      ({ extensions }) =>
        extensions?.code === 'FORBIDDEN' || extensions?.status === 404,
    );
    if (refused) throw new AccessError('FORBIDDEN');
    // Even UNAUTHENTICATED: this API has just verified the token itself, and
    // the app would sign the person out
    if (!ok || !answer?.data || answer.errors) {
      throw this.unavailable('answered with an error');
    }
    try {
      return read(answer.data);
    } catch (error) {
      throw this.unavailable(`left something out: ${failureOf(error)}`);
    }
  }

  private unavailable(reason: string): AccessError {
    this.logger.warn(`The stats API ${reason}`);
    return new AccessError('SERVICE_UNAVAILABLE');
  }
}
