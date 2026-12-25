import { apiClient, saveStoredAuth, clearStoredAuth, unwrapData } from './client';
import type { AuthTokens, UserProfile } from '../types';

export interface SendOtpResult {
  success: boolean;
  message: string;
  expiresInSeconds: number;
}

export interface VerifyOtpDto {
  phoneNumber?: string;
  phone?: string;
  code?: string;
  otp?: string;
}

export interface UpdateProfileDto {
  name?: string;
  email?: string;
}

function normalizePhone(phoneNumber: string): string {
  return (phoneNumber || '').trim().replace(/[\s-]/g, '');
}

function toUserProfile(raw: any, fallbackPhone = ''): UserProfile {
  return {
    id: raw?.id || '',
    phoneNumber: raw?.phoneNumber || fallbackPhone,
    email: raw?.email ?? null,
    name: raw?.name ?? null,
    role: raw?.role || 'HOST',
  };
}

function toAuthTokens(raw: any, fallbackPhone: string): AuthTokens {
  const payload = unwrapData<any>(unwrapData<any>(raw));
  const { accessToken, refreshToken, user } = payload || {};
  const tokens: AuthTokens = {
    accessToken: accessToken || '',
    refreshToken: refreshToken || '',
    user: toUserProfile(user, fallbackPhone),
  };
  saveStoredAuth(tokens);
  return tokens;
}

export const authApi = {
  /**
   * Send 6-digit login verification code to a registered phone number
   */
  async sendOtp(phoneNumber: string): Promise<SendOtpResult> {
    const cleanPhone = normalizePhone(phoneNumber);
    const res = await apiClient.post<any>('/auth/otp/send', {
      phoneNumber: cleanPhone,
    });

    const payload = unwrapData<any>(unwrapData<any>(res));
    return {
      success: payload?.success ?? true,
      message: payload?.message ?? 'OTP sent successfully',
      expiresInSeconds: payload?.expiresInSeconds ?? 300,
    };
  },

  /**
   * Verify login OTP and receive JWT access & refresh tokens
   */
  async verifyOtp(
    phoneOrDto: string | VerifyOtpDto,
    maybeCode?: string,
  ): Promise<AuthTokens> {
    let cleanPhone = '';
    let cleanCode = '';

    if (typeof phoneOrDto === 'string') {
      cleanPhone = normalizePhone(phoneOrDto);
      cleanCode = (maybeCode || '').trim();
    } else if (phoneOrDto && typeof phoneOrDto === 'object') {
      cleanPhone = normalizePhone(phoneOrDto.phoneNumber || phoneOrDto.phone || '');
      cleanCode = (phoneOrDto.code || phoneOrDto.otp || maybeCode || '').trim();
    }

    const res = await apiClient.post<any>('/auth/otp/verify', {
      phoneNumber: cleanPhone,
      code: cleanCode,
    });

    return toAuthTokens(res, cleanPhone);
  },

  /**
   * Send 6-digit signup verification code to a new phone number
   */
  async sendSignupOtp(phoneNumber: string): Promise<SendOtpResult> {
    const cleanPhone = normalizePhone(phoneNumber);
    const res = await apiClient.post<any>('/auth/signup/otp/send', {
      phoneNumber: cleanPhone,
    });

    const payload = unwrapData<any>(unwrapData<any>(res));
    return {
      success: payload?.success ?? true,
      message: payload?.message ?? 'Signup OTP sent successfully',
      expiresInSeconds: payload?.expiresInSeconds ?? 300,
    };
  },

  /**
   * Verify signup OTP, create HOST account, and persist JWT session immediately
   */
  async verifySignupOtp(phoneNumber: string, code: string): Promise<AuthTokens> {
    const cleanPhone = normalizePhone(phoneNumber);
    const cleanCode = (code || '').trim();

    const res = await apiClient.post<any>('/auth/signup/otp/verify', {
      phoneNumber: cleanPhone,
      code: cleanCode,
    });

    return toAuthTokens(res, cleanPhone);
  },

  /**
   * Update authenticated user's optional profile fields (name, email)
   */
  async updateProfile(dto: UpdateProfileDto): Promise<UserProfile> {
    const body: UpdateProfileDto = {};
    if (dto.name !== undefined && dto.name.trim()) {
      body.name = dto.name.trim();
    }
    if (dto.email !== undefined && dto.email.trim()) {
      body.email = dto.email.trim();
    }

    const res = await apiClient.patch<any>('/auth/profile', body);
    const payload = unwrapData<any>(unwrapData<any>(res));
    return toUserProfile(payload);
  },

  /**
   * Fetch currently authenticated user profile using stored JWT
   */
  async getMe(): Promise<UserProfile> {
    const res = await apiClient.get<any>('/auth/me');
    const payload = unwrapData<any>(unwrapData<any>(res));
    return toUserProfile(payload);
  },

  /**
   * Clear authentication tokens from localStorage
   */
  logout(): void {
    clearStoredAuth();
  },
};
