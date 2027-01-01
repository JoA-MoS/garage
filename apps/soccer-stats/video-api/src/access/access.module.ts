import { Module } from '@nestjs/common';

import { ClerkService } from '@garage/soccer-stats/api-common';

import {
  getClerkApiUrl,
  getClerkSecretKey,
  getStatsApiUrl,
} from '../app/environment';

import { FilmAccess } from './film-access.service';
import { StatsClient } from './stats-client';

/** Import this wherever a guard is used: SignedInGuard needs FilmAccess. */
@Module({
  providers: [
    {
      provide: ClerkService,
      useFactory: () =>
        new ClerkService({
          secretKey: getClerkSecretKey(),
          apiUrl: getClerkApiUrl(),
        }),
    },
    {
      provide: StatsClient,
      useFactory: () => new StatsClient(getStatsApiUrl()),
    },
    FilmAccess,
  ],
  exports: [FilmAccess, StatsClient],
})
export class AccessModule {}
