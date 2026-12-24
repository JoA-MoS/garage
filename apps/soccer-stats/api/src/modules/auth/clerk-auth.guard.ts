import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';

import { AuthenticationService } from './authentication.service';
import { IS_PUBLIC_KEY } from './public.decorator';

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authentication: AuthenticationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Check if the route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const { req } = GqlExecutionContext.create(context).getContext();
    // Already signed in: a subscription, whose connection was authenticated
    // when it opened, or a request that has passed this guard before
    if (req.user) {
      return true;
    }

    Object.assign(
      req,
      await this.authentication.authenticate(req.headers?.authorization),
    );
    return true;
  }
}
