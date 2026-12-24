import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';

export const MUSIC_MIME_TYPE = 'audio/mpeg';
export const MAX_MUSIC_BYTES = 8 * 1024 * 1024;

const MPEG1_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

function frameLength(body: Buffer, offset: number) {
  if (offset + 4 > body.length || body[offset] !== 0xff || (body[offset + 1] & 0xe0) !== 0xe0) return 0;
  const version = (body[offset + 1] >> 3) & 3;
  const layer = (body[offset + 1] >> 1) & 3;
  const bitrateIndex = body[offset + 2] >> 4;
  const sampleRateIndex = (body[offset + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || sampleRateIndex === 3) return 0;
  const mpeg1 = version === 3;
  const bitrate = (mpeg1 ? MPEG1_BITRATES : MPEG2_BITRATES)[bitrateIndex];
  const sampleRate = [44_100, 48_000, 32_000][sampleRateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  return Math.floor((mpeg1 ? 144_000 : 72_000) * bitrate / sampleRate) + ((body[offset + 2] >> 1) & 1);
}

export function validateMusicFile(body: Buffer, mimeType?: string) {
  if (mimeType?.split(';', 1)[0].trim().toLowerCase() !== MUSIC_MIME_TYPE) {
    throw new UnsupportedMediaTypeException('Use an MP3 file with Content-Type audio/mpeg');
  }
  if (body.length > MAX_MUSIC_BYTES) throw new PayloadTooLargeException('Music file exceeds 8 MiB');
  let offset = 0;
  if (body.toString('ascii', 0, 3) === 'ID3' && body.length >= 10) {
    // ID3v2 stores the tag length in four 7-bit bytes.
    const tagSize = body.subarray(6, 10);
    if (tagSize.every(value => value < 128)) {
      const footer = body[3] === 4 && (body[5] & 0x10) ? 10 : 0;
      offset = 10 + tagSize.reduce((size, value) => size * 128 + value, 0) + footer;
    }
  }
  const first = frameLength(body, offset);
  const second = first ? frameLength(body, offset + first) : 0;
  if (!second || offset + first + second > body.length) {
    throw new BadRequestException({ message: 'The file does not contain valid MP3 audio frames', error: 'INVALID_MUSIC_FILE' });
  }
}
