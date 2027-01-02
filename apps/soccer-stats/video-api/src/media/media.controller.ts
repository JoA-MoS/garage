import { basename, dirname, extname } from 'node:path';

import {
  Controller,
  ForbiddenException,
  Get,
  InternalServerErrorException,
  Logger,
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
  private readonly logger = new Logger(MediaController.name);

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
    const file = await this.files.find(videoId, path).catch((error) => {
      this.report(error);
      throw new InternalServerErrorException();
    });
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
          ...(file.endsWith('.json.gz') && {
            'Content-Type': 'application/json',
            'Content-Encoding': 'gzip',
          }),
          // The worker may make the file anew at the same address
          'Cache-Control': 'private, no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      },
      (error?: Error & { status?: number; headers?: object }) => {
        if (!error) return;
        const { status = 500, headers = {} } = error;
        if (status >= 500 && !isGone(error)) this.report(error);
        if (response.headersSent) return;
        // Those of the file, such as its length, are wrong for this answer
        response
          .getHeaderNames()
          .forEach((name) => response.removeHeader(name));
        response.status(status).set(headers).end();
      },
    );
  }

  /** Only the code, for the message holds the path. */
  private report(error: Error & { code?: string }): void {
    this.logger.error(`Could not read a file: ${error.code ?? error.name}`);
  }
}

/** Whether it was the player that ended the request, as it does all the time. */
const isGone = ({ code }: Error & { code?: string }): boolean =>
  ['ECONNABORTED', 'ECONNRESET', 'EPIPE'].includes(String(code));
