import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UnsupportedMediaTypeException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { MUSIC_MIME_TYPE } from '../media/music-file';
import { InvitationMusicDto, MusicRevisionDto, SelectInvitationMusicDto } from './dto/invitation-music.dto';
import { InvitationMusicService } from './invitation-music.service';
import { audioPlaybackUrl } from './bundled-audio';

async function playbackState(result: ReturnType<InvitationMusicService['get']>, request: FastifyRequest) {
  const state = await result;
  return { ...state, draftUrl: audioPlaybackUrl(state.draftUrl, request), publishedUrl: audioPlaybackUrl(state.publishedUrl, request) };
}

@ApiTags('Invitation Music')
@ApiBearerAuth('JWT-auth')
@ApiExtraModels(InvitationMusicDto)
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({
  status: 200, description: 'Music state in the standard response envelope.',
  schema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' }, statusCode: { type: 'integer' }, message: { type: 'string' },
      timestamp: { type: 'string', format: 'date-time' }, data: { $ref: getSchemaPath(InvitationMusicDto) },
    },
  },
})
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event host or administrator access required.' })
@ApiResponse({ status: 404, description: 'Event or active library track not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/design/music')
export class InvitationMusicController {
  constructor(private readonly music: InvitationMusicService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read and preview invitation music', description: 'Returns the current draft audio URL, library track ID, published URL and revision numbers for any template.' })
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Req() request: FastifyRequest) {
    return playbackState(this.music.get(eventId, user.sub, user.role), request);
  }

  @Put()
  @ApiOperation({
    summary: 'Save a library track or clear music in the draft',
    description: 'Use an active track ID from GET /audio-library. Send null as trackId to preview without music. The current published invitation stays as it is.',
  })
  @ApiResponse({ status: 400, description: 'Invalid track ID or revision.' })
  @ApiResponse({ status: 409, description: 'Music revision changed (MUSIC_REVISION_CONFLICT) or the event is closed for edits.' })
  select(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: SelectInvitationMusicDto, @Req() request: FastifyRequest) {
    return playbackState(this.music.select(eventId, user.sub, user.role, dto.expectedRevision, dto.trackId), request);
  }

  @Put('upload')
  @ApiOperation({
    summary: 'Upload an MP3 and save it to the event draft',
    description: 'Send raw MP3 bytes up to 8 MiB with the expectedRevision query parameter. The uploaded file is assigned to this event by the server.',
    requestBody: { required: true, content: { [MUSIC_MIME_TYPE]: { schema: { type: 'string', format: 'binary' } } } },
  })
  @ApiResponse({ status: 400, description: 'Invalid revision or audio contents (INVALID_MUSIC_FILE).' })
  @ApiResponse({ status: 409, description: 'Music revision changed (MUSIC_REVISION_CONFLICT) or the event is closed for edits.' })
  @ApiResponse({ status: 413, description: 'File exceeds 8 MiB.' })
  @ApiResponse({ status: 415, description: 'Use Content-Type audio/mpeg.' })
  @ApiResponse({ status: 503, description: 'Object storage is unavailable or not configured.' })
  upload(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload,
    @Query() query: MusicRevisionDto, @Req() request: FastifyRequest,
  ) {
    if (!Buffer.isBuffer(request.body)) throw new UnsupportedMediaTypeException('Send the MP3 bytes as the request body');
    return playbackState(this.music.upload(eventId, user.sub, user.role, query.expectedRevision, request.body, request.headers['content-type']), request);
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish the previewed music revision',
    description: 'Applies saved music or silence on the same guest links for an active published invitation. First publication occurs during checkout approval.',
  })
  @ApiResponse({ status: 400, description: 'Invalid revision.' })
  @ApiResponse({ status: 409, description: 'Music revision changed, no choice is saved, or the event is not active and published.' })
  publish(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: MusicRevisionDto, @Req() request: FastifyRequest) {
    return playbackState(this.music.publish(eventId, user.sub, user.role, dto.expectedRevision), request);
  }
}
