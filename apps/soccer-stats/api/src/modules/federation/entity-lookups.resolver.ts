import { ResolveReference, Resolver } from '@nestjs/graphql';

import { Game } from '../../entities/game.entity';
import { TeamMember } from '../../entities/team-member.entity';
import { Team } from '../../entities/team.entity';
import { AuthenticationService } from '../auth/authentication.service';
import { canSeeGame, canSeeTeam } from '../auth/team-visibility';
import { GraphQLContext } from '../dataloaders';

/** What another subgraph knows of an entity. Only the id can be relied on. */
interface Reference {
  id: string;
}

/**
 * Looks up the entities that other subgraphs refer to by id. Anyone can call
 * these directly through `_entities`, so each gives no more than the query
 * for the same type does.
 *
 * Guards don't run on @ResolveReference methods, so each must sign in first.
 * Their arguments are plain ones too: the reference, then the context.
 */
@Resolver()
export class EntityLookupsResolver {
  /** By request, so that looking up many entities signs in once. */
  private readonly signIns = new WeakMap<object, Promise<void>>();

  constructor(private readonly authentication: AuthenticationService) {}

  @Resolver('Game')
  @ResolveReference()
  async findGame(
    { id }: Reference,
    context: GraphQLContext,
  ): Promise<Game | null> {
    await this.signIn(context);
    return (await canSeeGame(context, id))
      ? context.loaders.gameLoader.load(id)
      : null;
  }

  @Resolver('Team')
  @ResolveReference()
  async findTeam({ id }: Reference, context: GraphQLContext): Promise<Team> {
    await this.signIn(context);
    return context.loaders.teamLoader.load(id);
  }

  @Resolver('TeamMember')
  @ResolveReference()
  async findTeamMember(
    { id }: Reference,
    context: GraphQLContext,
  ): Promise<TeamMember | null> {
    await this.signIn(context);
    const member = await context.loaders.teamMemberLoader.load(id);
    return member && (await canSeeTeam(context, member.teamId)) ? member : null;
  }

  /** As ClerkAuthGuard: puts the user on the request, or throws. */
  private async signIn({ req }: GraphQLContext): Promise<void> {
    const request = req as NonNullable<typeof req> & { user?: unknown };
    if (request.user) return;

    let signIn = this.signIns.get(request);
    if (!signIn) {
      signIn = this.authentication
        .authenticate(request.headers.authorization)
        .then((authentication) => void Object.assign(request, authentication));
      this.signIns.set(request, signIn);
    }
    await signIn;
  }
}
