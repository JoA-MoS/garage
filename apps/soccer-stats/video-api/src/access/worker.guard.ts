import { createHash, timingSafeEqual } from 'node:crypto';

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { getVideoWorkerToken } from '../app/environment';

import { AccessError } from './access-error';
import { FilmContext } from './film-access.service';

/** For operations of the video worker, which is not a person. */
@Injectable()
export class WorkerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { authorization = '' } =
      GqlExecutionContext.create(context).getContext<FilmContext>();
    if (!isSame(authorization, `Worker ${getVideoWorkerToken()}`)) {
      throw new AccessError('UNAUTHENTICATED');
    }
    return true;
  }
}

/** In constant time. Hashed, because timingSafeEqual needs equal lengths. */
function isSame(given: string, expected: string): boolean {
  const hash = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
