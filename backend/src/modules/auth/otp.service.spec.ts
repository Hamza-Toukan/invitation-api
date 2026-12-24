import { OtpPurpose } from '@prisma/client';
import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { OtpService } from './otp.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('OtpService', () => {
  let service: OtpService;
  let mockPrismaService: {
    otpVerification: {
      findFirst: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
      updateManyAndReturn: jest.Mock;
      delete: jest.Mock;
    };
  };

  const testPhone = '+962791234567';
  const originalDevLog = process.env.OTP_DEV_LOG_CODE;
  beforeAll(() => { process.env.OTP_DEV_LOG_CODE = 'true'; });
  afterAll(() => {
    if (originalDevLog === undefined) delete process.env.OTP_DEV_LOG_CODE;
    else process.env.OTP_DEV_LOG_CODE = originalDevLog;
  });

  beforeEach(() => {
    mockPrismaService = {
      otpVerification: {
        findFirst: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        updateManyAndReturn: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new OtpService(
      mockPrismaService as unknown as PrismaService,
    );
  });

  describe('sendOtp', () => {
    it('fails closed when no delivery method is configured', async () => {
      delete process.env.OTP_DEV_LOG_CODE;
      const previousUrl = process.env.OTP_DELIVERY_URL;
      delete process.env.OTP_DELIVERY_URL;
      try {
        await expect(service.sendOtp(testPhone, OtpPurpose.SIGNUP)).rejects.toThrow('OTP delivery provider is not configured');
        expect(mockPrismaService.otpVerification.create).not.toHaveBeenCalled();
      } finally {
        process.env.OTP_DEV_LOG_CODE = 'true';
        if (previousUrl !== undefined) process.env.OTP_DELIVERY_URL = previousUrl;
      }
    });

    it('deletes the code and reports failure when the delivery provider fails', async () => {
      const previousUrl = process.env.OTP_DELIVERY_URL;
      process.env.OTP_DELIVERY_URL = 'https://provider.example/send';
      mockPrismaService.otpVerification.findFirst.mockResolvedValue(null);
      mockPrismaService.otpVerification.create.mockResolvedValue({ id: 'otp-failed' });
      mockPrismaService.otpVerification.delete.mockResolvedValue({ id: 'otp-failed' });
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 503 } as Response);
      try {
        await expect(service.sendOtp(testPhone, OtpPurpose.SIGNUP)).rejects.toThrow('OTP delivery failed');
        expect(mockPrismaService.otpVerification.delete).toHaveBeenCalledWith({ where: { id: 'otp-failed' } });
      } finally {
        fetchSpy.mockRestore();
        if (previousUrl === undefined) delete process.env.OTP_DELIVERY_URL;
        else process.env.OTP_DELIVERY_URL = previousUrl;
      }
    });

    it('should generate, hash, and store a 6-digit OTP code successfully', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue(null);
      mockPrismaService.otpVerification.create.mockResolvedValue({
        id: 'otp-id-1',
        phone_number: testPhone,
        code_hash: 'somehash',
        expires_at: new Date(Date.now() + 300000),
      });

      const result = await service.sendOtp(testPhone, OtpPurpose.SIGNUP);

      expect(result.success).toBe(true);
      expect(result.expiresInSeconds).toBe(300);
      expect(mockPrismaService.otpVerification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          phone_number: testPhone,
          purpose: OtpPurpose.SIGNUP,
          code_hash: expect.any(String),
          expires_at: expect.any(Date),
          attempts: 0,
          is_verified: false,
        }),
      });
    });

    it('should throw 429 Too Many Requests if requested within cooldown period', async () => {
      const recentDate = new Date(Date.now() - 20000); // 20s ago (less than 60s cooldown)
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'recent-otp-id',
        phone_number: testPhone,
        createdAt: recentDate,
        is_verified: false,
      });

      await expect(service.sendOtp(testPhone, OtpPurpose.SIGNUP)).rejects.toThrow(HttpException);

      try {
        await service.sendOtp(testPhone, OtpPurpose.SIGNUP);
      } catch (err: any) {
        expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      }
    });

    it('should allow sending new OTP if previous one was sent after cooldown window', async () => {
      const oldDate = new Date(Date.now() - 70000); // 70s ago (exceeds 60s cooldown)
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'old-otp-id',
        phone_number: testPhone,
        createdAt: oldDate,
        is_verified: false,
      });
      mockPrismaService.otpVerification.create.mockResolvedValue({
        id: 'new-otp-id',
      });

      const result = await service.sendOtp(testPhone, OtpPurpose.SIGNUP);
      expect(result.success).toBe(true);
      expect(mockPrismaService.otpVerification.create).toHaveBeenCalled();
    });
  });

  describe('verifyOtp', () => {
    const secret = process.env.OTP_SECRET ?? 'invitation-otp-secret-key';
    const validCode = '654321';
    const validHash = crypto
      .createHmac('sha256', secret)
      .update(validCode)
      .digest('hex');

    it('rejects a signup code on the login endpoint without consuming it', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'signup-otp-id',
        purpose: OtpPurpose.SIGNUP,
        code_hash: validHash,
        expires_at: new Date(Date.now() + 100000),
        attempts: 0,
      });

      await expect(service.verifyOtp(testPhone, validCode, OtpPurpose.LOGIN))
        .rejects.toThrow('No active verification code for this action');
      expect(mockPrismaService.otpVerification.updateMany).not.toHaveBeenCalled();
      expect(mockPrismaService.otpVerification.updateManyAndReturn).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if no unverified OTP record exists', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue(null);

      await expect(service.verifyOtp(testPhone, '123456', OtpPurpose.LOGIN)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if OTP code has expired', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'expired-otp-id',
        phone_number: testPhone,
        code_hash: validHash,
        purpose: OtpPurpose.LOGIN,
        expires_at: new Date(Date.now() - 10000), // expired 10s ago
        attempts: 0,
      });

      await expect(service.verifyOtp(testPhone, validCode, OtpPurpose.LOGIN)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if maximum attempts exceeded', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'max-attempts-otp-id',
        phone_number: testPhone,
        code_hash: validHash,
        purpose: OtpPurpose.LOGIN,
        expires_at: new Date(Date.now() + 100000),
        attempts: 5,
      });

      await expect(service.verifyOtp(testPhone, validCode, OtpPurpose.LOGIN)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should increment attempts and throw BadRequestException on wrong code', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'otp-id-fail',
        phone_number: testPhone,
        code_hash: validHash,
        purpose: OtpPurpose.LOGIN,
        expires_at: new Date(Date.now() + 100000),
        attempts: 1,
      });
      mockPrismaService.otpVerification.updateManyAndReturn.mockResolvedValue([{
        attempts: 2,
      }]);

      await expect(service.verifyOtp(testPhone, '000000', OtpPurpose.LOGIN)).rejects.toThrow(
        'Invalid verification code. 3 attempts remaining.',
      );
      expect(mockPrismaService.otpVerification.updateManyAndReturn).toHaveBeenCalledWith({
        where: expect.objectContaining({ id: 'otp-id-fail', is_verified: false }),
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
    });

    it('should mark OTP as verified and return true when code is correct', async () => {
      mockPrismaService.otpVerification.findFirst.mockResolvedValue({
        id: 'valid-otp-id',
        phone_number: testPhone,
        code_hash: validHash,
        purpose: OtpPurpose.LOGIN,
        expires_at: new Date(Date.now() + 100000),
        attempts: 0,
      });
      mockPrismaService.otpVerification.updateMany.mockResolvedValue({ count: 1 });

      const isVerified = await service.verifyOtp(testPhone, validCode, OtpPurpose.LOGIN);

      expect(isVerified).toBe(true);
      expect(mockPrismaService.otpVerification.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({ id: 'valid-otp-id', is_verified: false }),
        data: { is_verified: true },
      });

      mockPrismaService.otpVerification.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.verifyOtp(testPhone, validCode, OtpPurpose.LOGIN))
        .rejects.toThrow('Verification code is no longer active');
    });
  });
});
