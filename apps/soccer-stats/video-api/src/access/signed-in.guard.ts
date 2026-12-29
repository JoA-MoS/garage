import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { FilmAccess } from './film-access.service';

/**
 * For operations of people. It only signs them in: each operation must still
 * call `FilmAccess.assertTeam` for the film it is about.
 */
@Injectable()
export class SignedInGuard implements CanActivate {
  constructor(private readonly access: FilmAccess) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.access.viewer(GqlExecutionContext.create(context).getContext());
    return true;
  }
}
