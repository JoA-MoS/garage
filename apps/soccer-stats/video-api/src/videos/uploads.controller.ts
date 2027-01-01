import {
  BadRequestException,
  Controller,
  Head,
  Logger,
  OnApplicationBootstrap,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ERRORS, Server } from '@tus/server';
import type { Request, Response } from 'express';

import { isSignedLink, LINK_ROUTES } from '../media/signed-links';
import { FilmFiles } from '../storage/film-files';

import { PartStore } from './part-store';
import { uploadId, UploadLocks } from './upload-locks';
import { VideosService } from './videos.service';

/**
 * Takes the files of videos, in pieces and with interruptions (https://tus.io).
 * A link from `createVideo` is the address for all requests about one file.
 */
@Controller(`${LINK_ROUTES.upload}/:videoId/:key`)
export class UploadsController implements OnApplicationBootstrap {
  private readonly logger = new Logger(UploadsController.name);
  private readonly tus: Server;

  constructor(
    private readonly http: HttpAdapterHost,
    videos: VideosService,
    files: FilmFiles,
    locks: UploadLocks,
  ) {
    const declared = (id: string) => videos.declaredFile(...partOf(id));

    this.tus = new Server({
      // Required, but only used where the functions below are not given
      path: `/${LINK_ROUTES.upload}`,
      datastore: new PartStore(files, declared),
      locker: locks.locker,
      // How long a request may go on when another one needs the upload
      lockDrainTimeout: 1_000,
      // The app is on the same origin; by default tus lets every site in
      allowedOrigins: [],

      namingFunction: (request) => idIn(request.url),
      getFileIdFromRequest: (request) => idIn(request.url),
      // The same link again, with its signature
      generateUrl: (request) => {
        const { pathname, search } = new URL(request.url);
        return pathname + search;
      },
      onIncomingRequest: async (request, id) => {
        if (!isSignedLink('upload', ...partOf(id), request.url)) {
          throw { status_code: 403, body: 'This link is not valid\n' };
        }
      },
      onUploadCreate: async (_request, upload) => {
        const file = await declared(upload.id);
        if (!file) throw ERRORS.FILE_NOT_FOUND;
        if (upload.size !== file.size) throw ERRORS.ERR_SIZE_EXCEEDED;
        return {};
      },
      onUploadFinish: async (_request, upload) => {
        const isKept = await videos.finishFile(...partOf(upload.id));
        if (!isKept) throw ERRORS.FILE_NO_LONGER_EXISTS;
        return {};
      },
      onResponseError: (_request, error) => {
        // tus itself is silent about its failures
        const status = 'status_code' in error ? error.status_code : 500;
        if (status >= 500) {
          const { code, name } = error as { code?: string; name?: string };
          this.logger.error(`An upload failed: ${code ?? name ?? status}`);
        }
        return undefined;
      },
    });
  }

  onApplicationBootstrap(): void {
    // Node ends every request after five minutes, and film takes longer
    this.http.httpAdapter.getHttpServer().requestTimeout = 0;
  }

  @Post()
  begin(@Req() request: Request, @Res() response: Response) {
    return this.handle(request, response);
  }

  @Patch()
  goOn(@Req() request: Request, @Res() response: Response) {
    return this.handle(request, response);
  }

  @Head()
  progress(@Req() request: Request, @Res() response: Response) {
    return this.handle(request, response);
  }

  private async handle(request: Request, response: Response): Promise<void> {
    // tus would obey it, and has methods that read and delete
    if (request.headers['x-http-method-override']) {
      throw new BadRequestException();
    }
    await this.tus.handle(request, response);
  }
}

/** The id of an upload is the end of its address. */
function idIn(url: string): string {
  const [videoId, key] = new URL(url).pathname.split('/').slice(-2);
  return uploadId(videoId, key);
}

function partOf(id: string): [videoId: string, key: string] {
  const [videoId, key] = id.split('/');
  return [videoId, key];
}
