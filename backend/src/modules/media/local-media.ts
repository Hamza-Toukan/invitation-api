import { NotFoundException } from '@nestjs/common';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';

const types = new Map([
  ['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp'], ['mp3', 'audio/mpeg'],
]);
const localKey = /^(?:template-library\/(?:template_image|cover_image|music)|events\/[0-9a-f-]{36}\/(?:covers|gallery|music))\/[0-9a-f-]{36}\.(?:jpg|png|webp|mp3)$/i;

export function localMediaEnabled() {
  return process.env.NODE_ENV === 'development' && process.env.LOCAL_TEMPLATE_MEDIA === 'true';
}

function localPath(key: string) {
  if (!localMediaEnabled() || !localKey.test(key)) {
    throw new NotFoundException('Local media not found');
  }
  return join(process.cwd(), '.local-template-media', key);
}

export async function writeLocalMedia(key: string, bytes: Buffer) {
  const file = localPath(key);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes, { flag: 'wx' });
  return `http://localhost:${process.env.PORT || 3000}/api/v1/media/local/${key}`;
}

export async function readLocalMedia(key: string) {
  const file = localPath(key);
  try {
    return { bytes: await readFile(file), contentType: types.get(extname(file).slice(1)) ?? 'application/octet-stream' };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new NotFoundException('Local media not found');
    }
    throw error;
  }
}

export function discardLocalMedia(key: string) {
  return unlink(localPath(key));
}
