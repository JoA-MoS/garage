import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';
import { getFilmDataFolder } from '../app/environment';
import { JsonScalar } from '../app/json.scalar';
import { MediaController } from '../media/media.controller';
import { FilmFiles } from '../storage/film-files';

import { FilmLoaders } from './film-loaders';
import { GameVideosResolver } from './game-videos.resolver';
import { SettingsService } from './settings.service';
import { UploadCleaner } from './upload-cleaner';
import { UploadLocks } from './upload-locks';
import { UploadsController } from './uploads.controller';
import { VideosResolver } from './videos.resolver';
import { VideosService } from './videos.service';

@Module({
  imports: [AccessModule],
  controllers: [UploadsController, MediaController],
  providers: [
    {
      provide: FilmFiles,
      useFactory: () => new FilmFiles(getFilmDataFolder()),
    },
    FilmLoaders,
    GameVideosResolver,
    JsonScalar,
    SettingsService,
    UploadCleaner,
    UploadLocks,
    VideosResolver,
    VideosService,
  ],
  exports: [FilmLoaders, SettingsService, VideosService],
})
export class VideosModule {}
