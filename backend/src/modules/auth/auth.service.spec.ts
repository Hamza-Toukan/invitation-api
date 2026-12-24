import { ConflictException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OtpPurpose, UserRole } from '@prisma/client';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('AuthService', () => {
  let authService: AuthService;
  let mockPrismaService: {
    user: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let mockOtpService: {
    sendOtp: jest.Mock;
    verifyOtp: jest.Mock;
  };
  let mockJwtService: {
    sign: jest.Mock;
  };

  const rawPhone = '0791234567';
  const normalizedPhone = '+962791234567';

  beforeEach(() => {
    mockPrismaService = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    mockOtpService = {
      sendOtp: jest.fn(),
      verifyOtp: jest.fn(),
    };
    mockJwtService = {
      sign: jest.fn().mockImplementation((payload) => `mock_token_for_${payload.sub}`),
    };

    authService = new AuthService(
      mockPrismaService as unknown as PrismaService,
      mockOtpService as unknown as OtpService,
      mockJwtService as unknown as JwtService,
    );
  });

  describe('requesting a code', () => {
    it('should normalize Jordanian phone number and delegate to OtpService', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'existing-user' });
      mockOtpService.sendOtp.mockResolvedValue({
        success: true,
        message: 'OTP sent successfully',
        expiresInSeconds: 300,
      });

      const result = await authService.sendLoginOtp({ phoneNumber: rawPhone });

      expect(mockOtpService.sendOtp).toHaveBeenCalledWith(normalizedPhone, OtpPurpose.LOGIN);
      expect(result.success).toBe(true);
    });

    it('should request a signup code for a new number', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      await authService.sendSignupOtp({ phoneNumber: rawPhone });
      expect(mockOtpService.sendOtp).toHaveBeenCalledWith(normalizedPhone, OtpPurpose.SIGNUP);
    });

    it('should reject login for a new number before sending or consuming a code', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      await expect(authService.sendLoginOtp({ phoneNumber: rawPhone })).rejects.toThrow(NotFoundException);
      await expect(authService.verifyLoginOtp({ phoneNumber: rawPhone, code: '123456' }))
        .rejects.toThrow(NotFoundException);
      expect(mockOtpService.sendOtp).not.toHaveBeenCalled();
      expect(mockOtpService.verifyOtp).not.toHaveBeenCalled();
      expect(mockPrismaService.user.create).not.toHaveBeenCalled();
    });

    it('should reject signup for a registered number before sending or consuming a code', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({ id: 'existing-user' });
      await expect(authService.sendSignupOtp({ phoneNumber: rawPhone })).rejects.toThrow(ConflictException);
      await expect(authService.verifySignupOtp({ phoneNumber: rawPhone, code: '123456' }))
        .rejects.toThrow(ConflictException);
      expect(mockOtpService.sendOtp).not.toHaveBeenCalled();
      expect(mockOtpService.verifyOtp).not.toHaveBeenCalled();
      expect(mockPrismaService.user.create).not.toHaveBeenCalled();
    });
  });

  describe('verifying a code', () => {
    const code = '123456';

    it('should create a new User with HOST role if user does not exist, and issue tokens', async () => {
      mockOtpService.verifyOtp.mockResolvedValue(true);
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      mockPrismaService.user.create.mockResolvedValue({
        id: 'new-user-uuid',
        phone_number: normalizedPhone,
        email: null,
        name: null,
        role: UserRole.HOST,
      });

      const response = await authService.verifySignupOtp({
        phoneNumber: rawPhone,
        code,
      });

      expect(mockOtpService.verifyOtp).toHaveBeenCalledWith(normalizedPhone, code, OtpPurpose.SIGNUP);
      expect(mockPrismaService.user.create).toHaveBeenCalledWith({
        data: {
          phone_number: normalizedPhone,
          role: UserRole.HOST,
        },
      });
      expect(response.accessToken).toBe('mock_token_for_new-user-uuid');
      expect(response.refreshToken).toBe('mock_token_for_new-user-uuid');
      expect(response.user.role).toBe(UserRole.HOST);
      expect(response.user.phoneNumber).toBe(normalizedPhone);
    });

    it('should upgrade existing user with HOST role to ADMIN if logging in with admin phone', async () => {
      const adminRawPhone = '0799999999';
      const adminNormalizedPhone = '+962799999999';

      mockOtpService.verifyOtp.mockResolvedValue(true);
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'existing-admin-uuid',
        phone_number: adminNormalizedPhone,
        email: null,
        name: null,
        role: UserRole.HOST,
      });
      mockPrismaService.user.update.mockResolvedValue({
        id: 'existing-admin-uuid',
        phone_number: adminNormalizedPhone,
        email: null,
        name: null,
        role: UserRole.ADMIN,
      });

      const environment = jest.replaceProperty(process, 'env', {
        ...process.env,
        ADMIN_PHONE_NUMBERS: adminNormalizedPhone,
      });
      let response;
      try {
        response = await authService.verifyLoginOtp({ phoneNumber: adminRawPhone, code });
      } finally {
        environment.restore();
      }

      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'existing-admin-uuid' },
        data: { role: UserRole.ADMIN },
      });
      expect(response.user.role).toBe(UserRole.ADMIN);
    });

    it('should authenticate existing user without creating a new user record', async () => {
      mockOtpService.verifyOtp.mockResolvedValue(true);
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'existing-user-uuid',
        phone_number: normalizedPhone,
        email: 'host@example.com',
        name: 'Existing Host',
        role: UserRole.HOST,
      });

      const response = await authService.verifyLoginOtp({
        phoneNumber: rawPhone,
        code,
      });

      expect(mockPrismaService.user.create).not.toHaveBeenCalled();
      expect(mockOtpService.verifyOtp).toHaveBeenCalledWith(normalizedPhone, code, OtpPurpose.LOGIN);
      expect(response.user.id).toBe('existing-user-uuid');
      expect(response.user.name).toBe('Existing Host');
    });
  });

  describe('getProfile', () => {
    it('should return user profile if user exists', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-id-1',
        phone_number: normalizedPhone,
        email: 'user@example.com',
        name: 'Ahmad',
        role: UserRole.HOST,
      });

      const profile = await authService.getProfile('user-id-1');

      expect(profile.id).toBe('user-id-1');
      expect(profile.phoneNumber).toBe(normalizedPhone);
    });

    it('should throw NotFoundException if user is not found', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(authService.getProfile('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
