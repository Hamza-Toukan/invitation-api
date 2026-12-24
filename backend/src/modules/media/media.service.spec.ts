import { BadRequestException } from '@nestjs/common';
import { MediaService } from './media.service';
import { MediaUploadPurpose } from './dto';
import { I18nService } from '../../common/i18n/i18n.service';
import { coverImageExtension } from './cover-image';
import { validateMusicFile } from './music-file';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://mock-r2.com/signed-upload-url'),
}));

describe('MediaService', () => {
  let service: MediaService;
  let i18nService: I18nService;

  beforeEach(() => {
    i18nService = new I18nService();
    service = new MediaService(i18nService);
  });

  it('accepts PNG bytes and rejects a mismatched or unsupported cover format', () => {
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64');
    expect(coverImageExtension(image, 'image/png')).toEqual({ extension: 'png', contentType: 'image/png' });
    expect(() => coverImageExtension(image, 'image/jpeg')).toThrow(BadRequestException);
    expect(() => coverImageExtension(Buffer.from('<svg/>'), 'image/svg+xml')).toThrow('Use image/jpeg, image/png or image/webp');
  });

  it('validates MP3 frame boundaries after an ID3 tag', () => {
    const tag = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0]);
    const frame = Buffer.alloc(417);
    frame.set([0xff, 0xfb, 0x90, 0]);
    const audio = Buffer.concat([tag, frame, frame]);
    expect(() => validateMusicFile(audio, 'audio/mpeg')).not.toThrow();
    expect(() => validateMusicFile(audio.subarray(0, -1), 'audio/mpeg')).toThrow(BadRequestException);
    expect(() => validateMusicFile(Buffer.from('ID3'), 'audio/mpeg')).toThrow(BadRequestException);
  });

  describe('generatePresignedUrl', () => {
    it('should throw BadRequestException if an image exceeds 5MB', async () => {
      const dto = {
        filename: 'large-photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 6 * 1024 * 1024, // 6MB
        purpose: MediaUploadPurpose.EVENT_GALLERY,
      };

      await expect(service.generatePresignedUrl(dto, 'en')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if an audio file exceeds 8MB', async () => {
      const dto = {
        filename: 'heavy-song.mp3',
        mimeType: 'audio/mpeg',
        fileSize: 9 * 1024 * 1024, // 9MB
        purpose: MediaUploadPurpose.EVENT_MUSIC,
      };

      await expect(service.generatePresignedUrl(dto, 'en')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should generate a presigned PUT URL and safe sanitized key for valid image', async () => {
      const dto = {
        filename: 'my cool wedding photo (1).webp',
        mimeType: 'image/webp',
        fileSize: 2 * 1024 * 1024, // 2MB
        purpose: MediaUploadPurpose.EVENT_GALLERY,
      };

      const result = await service.generatePresignedUrl(dto, 'ar');

      expect(result.uploadUrl).toBe('https://mock-r2.com/signed-upload-url');
      expect(result.key).toMatch(/^events\/gallery\/\d+-[a-f0-9]+-my_cool_wedding_photo__1_\.webp$/);
      expect(result.publicUrl).toContain(result.key);
      expect(result.expiresInSeconds).toBe(300);
      expect(result.message).toBeDefined();
    });

    it('should organize payment receipts under orders/receipts folder', async () => {
      const dto = {
        filename: 'cliq-receipt.png',
        mimeType: 'image/png',
        fileSize: 500 * 1024,
        purpose: MediaUploadPurpose.PAYMENT_RECEIPT,
      };

      const result = await service.generatePresignedUrl(dto, 'ar');
      expect(result.key).toMatch(/^orders\/receipts\//);
    });
  });
});
