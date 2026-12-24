import type { FastifyRequest } from 'fastify';

export const BUNDLED_AUDIO_LICENSE = 'https://creativecommons.org/publicdomain/zero/1.0/';

// These IDs also appear in the audio catalog data migration.
export const BUNDLED_AUDIO_FILES = new Map([
  ['6cc72342-6413-4fd4-88da-2ffd84aae320', 'wedding-golden-vows.wav'],
  ['6cc72342-6413-4fd4-88da-2ffd84aae321', 'engagement-rose-lights.wav'],
  ['6cc72342-6413-4fd4-88da-2ffd84aae322', 'graduation-forward.wav'],
]);

export function audioPlaybackUrl(url: string | null, request: FastifyRequest) {
  const prefix = '/api/v1/audio-library/preview/';
  if (!url?.startsWith(prefix) || !BUNDLED_AUDIO_FILES.has(url.slice(prefix.length))) return url;
  const origin = process.env.PUBLIC_API_ORIGIN?.trim() || `${request.protocol}://${request.host}`;
  return new URL(url, origin).href;
}
