import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { EntityLookupsResolver } from './entity-lookups.resolver';

/** What makes this API a subgraph: see entity-lookups.resolver.ts. */
@Module({
  imports: [AuthModule],
  providers: [EntityLookupsResolver],
})
export class FederationModule {}
