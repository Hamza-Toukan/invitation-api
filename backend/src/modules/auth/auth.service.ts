import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OtpPurpose, Prisma, User, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OtpService } from './otp.service';
import { SendOtpDto, VerifyOtpDto } from './dto';
import {
  SendOtpResponseDto,
  VerifyOtpResponseDto,
  UserProfileDto,
} from './dto/auth-response.dto';
import { normalizePhoneNumber } from './utils/phone.util';
import { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpService: OtpService,
    private readonly jwtService: JwtService,
  ) {}

  async sendLoginOtp(dto: SendOtpDto): Promise<SendOtpResponseDto> {
    const phoneNumber = normalizePhoneNumber(dto.phoneNumber);
    await this.findLoginUser(phoneNumber);
    return this.otpService.sendOtp(phoneNumber, OtpPurpose.LOGIN);
  }

  async sendSignupOtp(dto: SendOtpDto): Promise<SendOtpResponseDto> {
    const phoneNumber = normalizePhoneNumber(dto.phoneNumber);
    await this.requireNewPhone(phoneNumber);
    return this.otpService.sendOtp(phoneNumber, OtpPurpose.SIGNUP);
  }

  async verifySignupOtp(dto: VerifyOtpDto): Promise<VerifyOtpResponseDto> {
    const phoneNumber = normalizePhoneNumber(dto.phoneNumber);
    await this.requireNewPhone(phoneNumber);
    await this.otpService.verifyOtp(phoneNumber, dto.code, OtpPurpose.SIGNUP);

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: { phone_number: phoneNumber, role: UserRole.HOST },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This phone number is already registered. Please log in.');
      }
      throw error;
    }
    return this.issueTokens(user);
  }

  async verifyLoginOtp(dto: VerifyOtpDto): Promise<VerifyOtpResponseDto> {
    const phoneNumber = normalizePhoneNumber(dto.phoneNumber);
    let user = await this.findLoginUser(phoneNumber);
    await this.otpService.verifyOtp(phoneNumber, dto.code, OtpPurpose.LOGIN);

    const adminPhones = (
      process.env.ADMIN_PHONE_NUMBERS ?? ''
    )
      .split(',')
      .map((p) => normalizePhoneNumber(p.trim()))
      .filter(Boolean);

    if (user.role === UserRole.HOST && adminPhones.includes(phoneNumber)) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          role: UserRole.ADMIN,
        },
      });
    }
    return this.issueTokens(user);
  }

  private async findLoginUser(phoneNumber: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { phone_number: phoneNumber } });
    if (!user) {
      throw new NotFoundException('This phone number is not registered. Please sign up.');
    }
    return user;
  }

  private async requireNewPhone(phoneNumber: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { phone_number: phoneNumber },
      select: { id: true },
    });
    if (user) {
      throw new ConflictException('This phone number is already registered. Please log in.');
    }
  }

  private issueTokens(user: User): VerifyOtpResponseDto {
    const payload: JwtPayload = {
      sub: user.id,
      phoneNumber: user.phone_number,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret:
        process.env.JWT_SECRET ??
        'super-secret-jwt-key-for-invitation-platform',
      expiresIn: (process.env.JWT_EXPIRES_IN ?? '1d') as any,
    });

    const refreshToken = this.jwtService.sign(
      { sub: user.id, tokenType: 'refresh' },
      {
        secret:
          process.env.JWT_REFRESH_SECRET ??
          'super-secret-refresh-key-for-invitation-platform',
        expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN ?? '7d') as any,
      },
    );

    const userProfile: UserProfileDto = {
      id: user.id,
      phoneNumber: user.phone_number,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    return {
      accessToken,
      refreshToken,
      user: userProfile,
    };
  }

  /**
   * Retrieves profile of currently authenticated user.
   */
  async getProfile(userId: string): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone_number: true,
        email: true,
        name: true,
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    return {
      id: user.id,
      phoneNumber: user.phone_number,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }

  /**
   * Updates profile information (name, email) for the authenticated user.
   */
  async updateProfile(userId: string, dto: { name?: string; email?: string }): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.email !== undefined && { email: dto.email.trim().toLowerCase() }),
      },
      select: {
        id: true,
        phone_number: true,
        email: true,
        name: true,
        role: true,
      },
    });

    return {
      id: updated.id,
      phoneNumber: updated.phone_number,
      email: updated.email,
      name: updated.name,
      role: updated.role,
    };
  }
}

