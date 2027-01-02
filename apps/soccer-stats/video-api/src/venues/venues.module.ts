import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';

import { VenuesResolver } from './venues.resolver';
import { VenuesService } from './venues.service';

@Module({
  imports: [AccessModule],
  providers: [VenuesResolver, VenuesService],
})
export class VenuesModule {}
