import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Query, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiProperty, ApiHeader } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { audioPlaybackUrl, BUNDLED_AUDIO_FILES, BUNDLED_AUDIO_LICENSE } from './bundled-audio';
import { BypassTransform } from '../../core/interceptors/bypass-transform.decorator';
import { ApiReceptionResult } from '../guests/dto/reception.dto';

class AudioLibraryTrackDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ example: 'wedding' }) category: string;
  @ApiProperty({ format: 'uri' }) file_url: string;
  @ApiProperty({ example: 26 }) duration_seconds: number;
  @ApiProperty({ format: 'uri', description: 'Playable audio URL for listening without selecting the track.' }) previewUrl: string;
  @ApiProperty({ type: String, nullable: true, format: 'uri', description: 'CC0 for the original bundled recording. Catalog entries added by administrators may have separate terms.' }) licenseUrl: string | null;
}

@ApiTags('Audio Library')
@Controller('audio-library')
export class AudioLibraryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'List available audio tracks and zaffeh tunes',
    description: 'Play previewUrl before selecting a track. Pass its ID as trackId when saving the invitation music draft. Bundled tracks are available for wedding, engagement and graduation.',
  })
  @ApiQuery({ name: 'category', type: String, required: false, description: 'Case-insensitive filter, e.g. wedding, engagement or graduation.' })
  @ApiReceptionResult(200, AudioLibraryTrackDto, true)
  async getActiveAudio(@Req() request: FastifyRequest, @Query('category') category?: string) {
    const tracks = await this.prisma.audioLibrary.findMany({
      where: {
        is_active: true,
        ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        category: true,
        file_url: true,
        duration_seconds: true,
      },
    });
    return tracks.map(track => {
      const url = audioPlaybackUrl(track.file_url, request) ?? track.file_url;
      const bundled = BUNDLED_AUDIO_FILES.has(track.id) && track.file_url === `/api/v1/audio-library/preview/${track.id}`;
      return { ...track, file_url: url, previewUrl: url, licenseUrl: bundled ? BUNDLED_AUDIO_LICENSE : null };
    });
  }

  @Get('preview/:trackId')
  @BypassTransform()
  @ApiOperation({ summary: 'Play a bundled audio track', description: 'Returns WAV audio for preview, including byte ranges for seeking. No invitation selection or login is required.' })
  @ApiHeader({ name: 'Range', required: false, description: 'Optional single byte range, e.g. bytes=0-65535.' })
  @ApiResponse({ status: 200, description: 'Complete audio file.', content: { 'audio/wav': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 206, description: 'Requested audio bytes.', content: { 'audio/wav': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 404, description: 'Bundled track not found.' })
  @ApiResponse({ status: 416, description: 'Requested byte range cannot be served.' })
  async preview(@Param('trackId', ParseUUIDPipe) trackId: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const filename = BUNDLED_AUDIO_FILES.get(trackId.toLowerCase());
    if (!filename) throw new NotFoundException('Bundled audio track not found');
    const file = await readFile(join(__dirname, 'audio', filename));
    reply.header('Accept-Ranges', 'bytes').header('Cross-Origin-Resource-Policy', 'cross-origin');
    const range = request.headers.range;
    if (!range) {
      return reply.type('audio/wav').header('Cache-Control', 'public, max-age=86400').send(file);
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, file.length - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(Number(match[2]), file.length - 1) : file.length - 1;
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start >= file.length || end < start) {
      return reply.code(416).header('Content-Range', `bytes */${file.length}`).send();
    }
    return reply.code(206).type('audio/wav').header('Cache-Control', 'public, max-age=86400')
      .header('Content-Range', `bytes ${start}-${end}/${file.length}`).send(file.subarray(start, end + 1));
  }

  @Get('categories')
  @ApiOperation({
    summary: 'List unique audio categories',
    description: 'Returns available audio categories for filtering.',
  })
  @ApiResponse({ status: 200, description: 'List of distinct audio categories' })
  async getCategories() {
    const categories = await this.prisma.audioLibrary.findMany({
      where: { is_active: true },
      distinct: ['category'],
      select: { category: true },
    });
    return categories.map((c) => c.category);
  }
}
