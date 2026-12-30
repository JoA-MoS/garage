import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';
import { VideosModule } from '../videos/videos.module';
import { WorkerResolver } from '../worker/worker.resolver';

import { QueueService } from './queue.service';
import {
  RunsResolver,
  RunStepResolver,
  VideoRunsResolver,
} from './runs.resolver';
import { RunsService } from './runs.service';

@Module({
  imports: [AccessModule, VideosModule],
  providers: [
    QueueService,
    RunsResolver,
    RunsService,
    RunStepResolver,
    VideoRunsResolver,
    WorkerResolver,
  ],
})
export class RunsModule {}
