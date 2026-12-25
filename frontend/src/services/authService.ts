import { authApi, type UpdateProfileDto } from './api/auth.api';
import { saveStoredAuth } from './api/client';
import type { AuthTokens, UserProfile } from './types';

const PRIMARY_STORAGE_KEY = 'mira.auth';
const LEGACY_STORAGE_KEY = 'invite-studio.auth';

export function getStoredAuth(): AuthTokens | null {
  try {
    const raw =
      localStorage.getItem(PRIMARY_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;

    // Handle both direct and nested data structures safely
    const payload = parsed?.data?.data || parsed?.data || parsed;
    if (payload?.accessToken) {
      return {
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken || '',
        user: payload.user || null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export const authService = {
  /**
   * Send login verification code via real backend authApi
   */
  async sendOtp(
    phoneNumber: string,
  ): Promise<{ success: boolean; message: string; expiresInSeconds: number }> {
    return authApi.sendOtp(phoneNumber);
  },

  /**
   * Verify login verification code via real backend authApi
   * Tokens are guaranteed to be stored before returning
   */
  async verifyOtp(phoneNumber: string, code: string): Promise<AuthTokens> {
    return authApi.verifyOtp(phoneNumber, code);
  },

  /**
   * Send signup verification code via real backend authApi
   */
  async sendSignupOtp(
    phoneNumber: string,
  ): Promise<{ success: boolean; message: string; expiresInSeconds: number }> {
    return authApi.sendSignupOtp(phoneNumber);
  },

  /**
   * Verify signup verification code via real backend authApi
   * Tokens are guaranteed to be stored before returning
   */
  async verifySignupOtp(phoneNumber: string, code: string): Promise<AuthTokens> {
    return authApi.verifySignupOtp(phoneNumber, code);
  },

  /**
   * Update authenticated user's profile and keep stored session in sync
   */
  async updateProfile(dto: UpdateProfileDto): Promise<UserProfile> {
    const updatedUser = await authApi.updateProfile(dto);
    const stored = getStoredAuth();
    if (stored) {
      saveStoredAuth({ ...stored, user: updatedUser });
    }
    return updatedUser;
  },

  /**
   * Re-fetch the current authenticated user from GET /auth/me and sync stored session
   */
  async refreshMe(): Promise<UserProfile | null> {
    const stored = getStoredAuth();
    if (!stored?.accessToken) return null;
    const freshUser = await authApi.getMe();
    saveStoredAuth({ ...stored, user: freshUser });
    return freshUser;
  },

  getCurrentUser(): UserProfile | null {
    const auth = getStoredAuth();
    return auth?.user || null;
  },

  getAccessToken(): string | null {
    const auth = getStoredAuth();
    return auth?.accessToken || null;
  },

  logout(): void {
    authApi.logout();
  },
};
