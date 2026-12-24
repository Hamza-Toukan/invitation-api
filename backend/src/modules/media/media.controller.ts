import {
  Controller,
  Post,
  Get,
  Header,
  Param,
  StreamableFile,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { MediaService } from './media.service';
import { GeneratePresignedUrlDto, PresignedUrlResponseDto } from './dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentLanguage } from '../../common/i18n/current-language.decorator';
import type { SupportedLanguage } from '../../common/i18n/i18n.types';
import { BypassTransform } from '../../core/interceptors/bypass-transform.decorator';
import { readLocalMedia } from './local-media';

@ApiTags('Media')
@Controller('media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get('local/template-library/:kind/:filename')
  @BypassTransform()
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @ApiOperation({ summary: 'Open a template media file in local development', description: 'Available on localhost when local development storage is enabled.' })
  @ApiResponse({ status: 200, description: 'Raw image or MP3 bytes.' })
  @ApiResponse({ status: 404, description: 'File not found or local media is disabled.' })
  async getLocalTemplateMedia(@Param('kind') kind: string, @Param('filename') filename: string) {
    const file = await readLocalMedia(`template-library/${kind}/${filename}`);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Get('local/events/:eventId/:kind/:filename')
  @BypassTransform()
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @ApiOperation({ summary: 'Open an invitation media file in local development', description: 'Opens a cover, gallery image, or MP3 stored on localhost by an invitation upload.' })
  @ApiResponse({ status: 200, description: 'Raw image or MP3 bytes.' })
  @ApiResponse({ status: 404, description: 'File not found or local media is disabled.' })
  async getLocalEventMedia(@Param('eventId') eventId: string, @Param('kind') kind: string, @Param('filename') filename: string) {
    const file = await readLocalMedia(`events/${eventId}/${kind}/${filename}`);
    return new StreamableFile(file.bytes, { type: file.contentType });
  }

  @Post('presigned-url')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Generate Cloudflare R2 presigned upload URL',
    description:
      'Generates a temporary signed PUT URL (valid for 5 minutes) directly pointing to Cloudflare R2 object storage. Uploaded files can immediately be served via public CDN.',
  })
  @ApiResponse({
    status: 200,
    description: 'Presigned upload URL created successfully',
    type: PresignedUrlResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'File size exceeds limit or MIME type is not allowed',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized: Missing or invalid JWT Bearer token',
  })
  async generatePresignedUrl(
    @Body() dto: GeneratePresignedUrlDto,
    @CurrentLanguage() lang: SupportedLanguage,
  ): Promise<PresignedUrlResponseDto> {
    return this.mediaService.generatePresignedUrl(dto, lang);
  }
}
