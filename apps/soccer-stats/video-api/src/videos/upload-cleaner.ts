import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { VideosService } from './videos.service';

const EVERY_MS = 60_000;

/** Runs `VideosService.cleanUp` when the API starts, and then every minute. */
@Injectable()
export class UploadCleaner implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(UploadCleaner.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly videos: VideosService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.run();
    this.timer = setInterval(() => this.run(), EVERY_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.videos.cleanUp();
    } catch (error) {
      const { code, name } = error as Error & { code?: string };
      this.logger.error(`Could not check the uploads: ${code ?? name}`);
    }
  }
}
