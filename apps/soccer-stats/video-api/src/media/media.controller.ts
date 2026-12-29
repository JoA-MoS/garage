import { basename, dirname, extname } from 'node:path';

import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { FilmFiles } from '../storage/film-files';

import { isSignedLink, LINK_ROUTES } from './signed-links';

/** Film and pictures, for whoever has a signed link. */
@Controller(LINK_ROUTES.media)
export class MediaController {
  constructor(private readonly files: FilmFiles) {}

  @Get(':videoId/*path')
  async read(
    @Param('videoId') videoId: string,
    @Param('path') segments: string[],
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const path = segments.join('/');
    if (!isSignedLink('media', videoId, path, request.originalUrl)) {
      throw new ForbiddenException();
    }
    const file = await this.files.find(videoId, path);
    if (!file) throw new NotFoundException();

    // Answers byte ranges, so that a player can jump
    response.sendFile(
      basename(file),
      {
        root: dirname(file),
        cacheControl: false,
        headers: {
          // Express would call it application/mp4
          ...(extname(file) === '.mp4' && { 'Content-Type': 'video/mp4' }),
          'Cache-Control': 'private',
          'X-Content-Type-Options': 'nosniff',
        },
      },
      (error?: Error & { status?: number; headers?: object }) => {
        // Else the player has gone, or the answer is under way
        if (!error || response.headersSent) return;
        response
          .status(error.status ?? 500)
          .set(error.headers ?? {})
          .end();
      },
    );
  }
}
