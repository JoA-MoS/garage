import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  forwardRef,
} from '@nestjs/common';

import { UsersService } from '../users/users.service';

import { AuthenticatedUser } from './authenticated-user.type';
import { ClerkActor, ClerkPayload, ClerkService } from './clerk.service';

/** What a verified token tells us. Assigned onto the request. */
export interface Authentication {
  user: AuthenticatedUser;
  clerkPayload: ClerkPayload;
  actor: ClerkActor | null;
  isImpersonating: boolean;
}

/** Turns an Authorization value into the signed-in user. */
@Injectable()
export class AuthenticationService {
  private readonly logger = new Logger(AuthenticationService.name);

  constructor(
    private readonly clerkService: ClerkService,
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
  ) {}

  /**
   * @throws UnauthorizedException when the token is missing or not valid
   * @throws ServiceUnavailableException when the token is valid but the user
   *   can't be loaded. The app signs people out on an Unauthorized error, so
   *   an outage must not look like one.
   */
  async authenticate(authorization: unknown): Promise<Authentication> {
    if (typeof authorization !== 'string' || !authorization) {
      throw new UnauthorizedException('Authorization header missing');
    }
    const token = authorization.replace('Bearer ', '');
    if (!token) {
      throw new UnauthorizedException('Token missing');
    }

    let clerkPayload: ClerkPayload;
    try {
      clerkPayload = await this.clerkService.verifyToken(token);
    } catch (error) {
      // Log the actual error for debugging but return generic message
      this.logger.error('Authentication failed', messageOf(error));
      throw new UnauthorizedException('Invalid token');
    }

    let user: AuthenticatedUser;
    try {
      const clerkUser = await this.clerkService.getUser(clerkPayload.sub);
      // Look up or create internal user (JIT provisioning)
      // This is the single point where Clerk ID is mapped to internal user
      const internal =
        await this.usersService.findOrCreateByClerkUser(clerkUser);
      user = {
        id: internal.id,
        clerkId: clerkUser.id,
        email: clerkUser.emailAddresses?.[0]?.emailAddress ?? '',
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        imageUrl: clerkUser.imageUrl,
        internal,
      };
    } catch (error) {
      this.logger.error('Could not load signed-in user', messageOf(error));
      throw new ServiceUnavailableException(
        'Could not load your account. Please try again.',
      );
    }

    const actor = clerkPayload.act ?? null;
    if (actor) {
      // Log impersonation for audit purposes
      this.logger.log(
        `Impersonation session: Admin ${actor.sub} acting as user ${user.id} (${user.internal.firstName} ${user.internal.lastName})`,
      );
    }
    return { user, clerkPayload, actor, isImpersonating: !!actor };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
