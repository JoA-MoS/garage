/**
 * Links that open one file for a limited time, without signing in: a player or
 * an upload can't send a token, and an upload outlives one. Never log a link.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { API_PREFIX, getMediaSecret } from '../app/environment';

const HOUR_MS = 3_600_000;
const MEDIA_LINK_HOURS = 4;

export type LinkScope = 'upload' | 'media';

/** Where the controllers answer. */
export const LINK_ROUTES = {
  upload: 'film/uploads',
  media: 'film/media',
} satisfies Record<LinkScope, string>;

export function sign(
  scope: LinkScope,
  id: string,
  path: string,
  expiresAt: Date,
): string {
  return createHmac('sha256', getMediaSecret())
    .update(JSON.stringify([scope, id, path, expiresAt.getTime()]))
    .digest('base64url');
}

/** Whether `sign` made the signature, and it has not expired. */
export function verify(
  scope: LinkScope,
  id: string,
  path: string,
  expiresAt: Date,
  signature: string,
): boolean {
  const expected = Buffer.from(sign(scope, id, path, expiresAt));
  const given = Buffer.from(signature);
  return (
    given.length === expected.length &&
    timingSafeEqual(given, expected) &&
    Date.now() < expiresAt.getTime()
  );
}

/** Without a host, for the app reaches this API through its own address. */
export function linkTo(
  scope: LinkScope,
  id: string,
  path: string,
  expiresAt: Date,
): string {
  const query = new URLSearchParams({
    expires: String(expiresAt.getTime()),
    signature: sign(scope, id, path, expiresAt),
  });
  const address = [id, ...path.split('/')].map(encodeURIComponent).join('/');
  return `/${API_PREFIX}/${LINK_ROUTES[scope]}/${address}?${query}`;
}

/**
 * To a part ("part-1.mp4") or a result of the worker ("step/file"). It is the
 * same for an hour, or each live update would have the browser load it again.
 */
export function mediaLink(videoId: string, path: string): string {
  const hour = Math.ceil(Date.now() / HOUR_MS) + MEDIA_LINK_HOURS;
  return linkTo('media', videoId, path, new Date(hour * HOUR_MS));
}

/** Whether the address that was asked for came from `linkTo`. */
export function isSignedLink(
  scope: LinkScope,
  id: string,
  path: string,
  url: string,
): boolean {
  const { searchParams } = new URL(url, 'http://localhost');
  const expiresAt = new Date(Number(searchParams.get('expires')));
  const signature = searchParams.get('signature') ?? '';
  return verify(scope, id, path, expiresAt, signature);
}
