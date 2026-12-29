import { Logger } from '@nestjs/common';

import { AccessError } from './access-error';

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
    const { my, myTeamMemberships } = await this.ask<{
      my: { user: { id: string } } | null;
      myTeamMemberships: {
        teamId: string;
        isActive: boolean;
        roles: { role: string }[] | null;
      }[];
    }>(
      authorization,
      `query FilmViewer {
        my { user { id } }
        myTeamMemberships { teamId isActive roles { role } }
      }`,
    );
    if (!my) throw this.unavailable('did not know the caller');

    const filmTeams = myTeamMemberships.filter(
      ({ isActive, roles }) =>
        isActive && roles?.some(({ role }) => FILM_ROLES.includes(role)),
    );
    return {
      userId: my.user.id,
      filmTeamIds: new Set(filmTeams.map(({ teamId }) => teamId)),
    };
  }

  /** @throws FORBIDDEN unless the caller is on one of the game's teams */
  async game(authorization: string, gameId: string): Promise<StatsGame> {
    const { game } = await this.ask<{
      game: {
        id: string;
        format: { playersPerTeam: number };
        teams: { teamId: string; team: { name: string } }[] | null;
      };
    }>(
      authorization,
      `query FilmGame($id: ID!) {
        game(id: $id) {
          id
          format { playersPerTeam }
          teams { teamId team { name } }
        }
      }`,
      { id: gameId },
    );
    return {
      id: game.id,
      playersPerTeam: game.format.playersPerTeam,
      teams: (game.teams ?? []).map(({ teamId, team }) => ({
        teamId,
        name: team.name,
      })),
    };
  }

  /** Stats gives none of a team that the caller is not on. */
  async shirtNumbers(authorization: string, teamId: string): Promise<number[]> {
    const { team } = await this.ask<{
      team: { roster: { jerseyNumber: string | null }[] };
    }>(
      authorization,
      `query FilmShirtNumbers($id: ID!) {
        team(id: $id) { roster { jerseyNumber } }
      }`,
      { id: teamId },
    );
    // Stats keeps them as text, and a player may have none
    return team.roster
      .map(({ jerseyNumber }) => jerseyNumber ?? '')
      .filter((jerseyNumber) => /^\d+$/.test(jerseyNumber))
      .map(Number);
  }

  private async ask<Data>(
    authorization: string,
    query: string,
    variables?: Record<string, string>,
  ): Promise<Data> {
    let answer: Answer<Data>;
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      answer = await response.json();
    } catch (error) {
      // Not its message, which can quote the token or the answer
      const { name, cause } = error as Error & { cause?: { code?: string } };
      throw this.unavailable(`gave no answer: ${cause?.code ?? name}`);
    }

    // It reports a game or team that does not exist by status alone
    const refused = answer.errors?.some(
      ({ extensions }) =>
        extensions?.code === 'FORBIDDEN' || extensions?.status === 404,
    );
    if (refused) throw new AccessError('FORBIDDEN');
    // Even UNAUTHENTICATED: this API has just verified the token itself, and
    // the app would sign the person out
    if (answer.errors || !answer.data) {
      throw this.unavailable('answered with an error');
    }
    return answer.data;
  }

  private unavailable(reason: string): AccessError {
    this.logger.warn(`The stats API ${reason}`);
    return new AccessError('SERVICE_UNAVAILABLE');
  }
}
