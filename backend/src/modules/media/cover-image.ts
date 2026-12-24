import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';

export const COVER_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_COVER_IMAGE_BYTES = 5 * 1024 * 1024;

export function coverImageExtension(body: Buffer, mimeType?: string, purpose: 'cover' | 'gallery' = 'cover') {
  if (body.length > MAX_COVER_IMAGE_BYTES) throw new PayloadTooLargeException('Image exceeds 5 MiB');
  const contentType = mimeType?.split(';', 1)[0].trim().toLowerCase();
  const jpeg = body.length > 4 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff && body.readUInt16BE(body.length - 2) === 0xffd9;
  const png = body.length >= 45 && body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    body.readUInt32BE(8) === 13 && body.toString('ascii', 12, 16) === 'IHDR' &&
    body.toString('ascii', body.length - 8, body.length - 4) === 'IEND';
  const webp = body.length >= 20 && body.toString('ascii', 0, 4) === 'RIFF' &&
    body.readUInt32LE(4) === body.length - 8 && body.toString('ascii', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(body.toString('ascii', 12, 16));
  switch (contentType) {
    case 'image/jpeg': if (jpeg) return { extension: 'jpg', contentType }; break;
    case 'image/png': if (png) return { extension: 'png', contentType }; break;
    case 'image/webp': if (webp) return { extension: 'webp', contentType }; break;
    default: throw new UnsupportedMediaTypeException('Use image/jpeg, image/png or image/webp');
  }
  throw new BadRequestException({
    message: 'The file does not match its image type',
    error: purpose === 'gallery' ? 'INVALID_GALLERY_IMAGE' : 'INVALID_COVER_IMAGE',
  });
}
