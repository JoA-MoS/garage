import { decodeJwt } from '@clerk/backend/jwt';
import { Injectable, Logger } from '@nestjs/common';

import { ClerkService } from '@garage/soccer-stats/api-common';

import { AccessError, failureOf } from './access-error';
import { StatsClient, Viewer } from './stats-client';

const KEEP_MS = 60_000;
const MAX_PEOPLE = 1_000;

/** Clerk's reasons that are no fault of the token. */
const KEY_FAILURES = ['jwk-remote-failed-to-load', 'secret-key-invalid'];

/** The GraphQL context: who is asking. */
export interface FilmContext {
  /** The request's header. A websocket has none, but always has a viewer. */
  authorization?: string;
  /** Filled in by `FilmAccess.viewer`, once per request or connection. */
  viewer?: Promise<Viewer>;
  /** Until when a connection's viewer counts, in ms since 1970. */
  viewerUntil?: number;
}

/** Decides who may see film: only the staff of the video's team. */
@Injectable()
export class FilmAccess {
  private readonly logger = new Logger(FilmAccess.name);

  /** By verified sign-in id, oldest first. */
  private readonly known = new Map<
    string,
    { viewer: Promise<Viewer>; until: number }
  >();

  constructor(
    private readonly clerk: ClerkService,
    private readonly stats: StatsClient,
  ) {}

  /** @throws UNAUTHENTICATED, or SERVICE_UNAVAILABLE if Clerk or stats can't answer */
  async viewer(context: FilmContext): Promise<Viewer> {
    if (context.viewerUntil && Date.now() >= context.viewerUntil) {
      throw new AccessError('UNAUTHENTICATED');
    }
    return (context.viewer ??= this.findViewer(context.authorization));
  }

  /** @throws FORBIDDEN unless the caller is on the team's staff */
  async assertTeam(context: FilmContext, teamId: string): Promise<void> {
    const { filmTeamIds } = await this.viewer(context);
    if (!filmTeamIds.has(teamId)) throw new AccessError('FORBIDDEN');
  }

  private async findViewer(authorization = ''): Promise<Viewer> {
    const signInId = await this.verify(authorization);

    const known = this.known.get(signInId);
    if (known && Date.now() < known.until) return known.viewer;

    // Kept before the answer comes, so that requests made together share it
    const viewer = this.stats.viewer(authorization);
    this.remember(signInId, viewer);
    return viewer;
  }

  private async verify(authorization: string): Promise<string> {
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !isReadable(token)) {
      throw new AccessError('UNAUTHENTICATED');
    }
    try {
      return (await this.clerk.verifyToken(token)).sub;
    } catch (error) {
      const { cause } = error as { cause?: { reason?: string } };
      const reason = cause?.reason;
      // For a readable token, only loading the keys fails without a reason
      if (!reason || KEY_FAILURES.includes(reason)) {
        this.logger.warn(
          `Could not load the sign-in keys: ${reason ?? failureOf(cause ?? error)}`,
        );
        throw new AccessError('SERVICE_UNAVAILABLE');
      }
      this.logger.debug(`Refused a token: ${reason}`);
      throw new AccessError('UNAUTHENTICATED');
    }
  }

  private remember(signInId: string, viewer: Promise<Viewer>): void {
    const entry = { viewer, until: Date.now() + KEEP_MS };
    // Deleted first, for a Map keeps the place of a key it already has
    this.known.delete(signInId);
    this.known.set(signInId, entry);
    if (this.known.size > MAX_PEOPLE) {
      const [oldest] = this.known.keys();
      this.known.delete(oldest);
    }

    viewer.catch(() => {
      if (this.known.get(signInId) === entry) this.known.delete(signInId);
    });
  }
}

/** Whether it has the form of a token. Says nothing about who made it. */
function isReadable(token = ''): boolean {
  try {
    const { header, payload } = decodeJwt(token);
    return Boolean(header && payload);
  } catch {
    return false;
  }
}
