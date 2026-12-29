import { Module, forwardRef } from '@nestjs/common';

import { TeamMembersModule } from '../team-members/team-members.module';
import { UsersModule } from '../users/users.module';

import { AuthenticationService } from './authentication.service';
import { ClerkAuthGuard } from './clerk-auth.guard';
import { clerkProvider } from './clerk.provider';
import { ClerkService } from './clerk.service';
import { OptionalClerkAuthGuard } from './optional-clerk-auth.guard';
import { TeamAccessGuard } from './team-access.guard';

@Module({
  imports: [forwardRef(() => TeamMembersModule), forwardRef(() => UsersModule)],
  providers: [
    clerkProvider,
    AuthenticationService,
    ClerkAuthGuard,
    OptionalClerkAuthGuard,
    TeamAccessGuard,
  ],
  exports: [
    ClerkService,
    AuthenticationService,
    ClerkAuthGuard,
    OptionalClerkAuthGuard,
    TeamAccessGuard,
    // Re-export UsersModule so modules importing AuthModule have access to
    // UsersService (needed by ClerkAuthGuard for internal user lookup)
    UsersModule,
  ],
})
export class AuthModule {}
