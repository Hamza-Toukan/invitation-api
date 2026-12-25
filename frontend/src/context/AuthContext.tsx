import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import type { UserProfile } from '../services/types';
import type { UpdateProfileDto } from '../services/api/auth.api';
import { authService } from '../services/authService';

interface OtpSendResult {
  success: boolean;
  message: string;
  expiresInSeconds: number;
}

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  sendOtp: (phone: string) => Promise<OtpSendResult>;
  verifyOtp: (phone: string, code: string) => Promise<UserProfile>;
  sendSignupOtp: (phone: string) => Promise<OtpSendResult>;
  verifySignupOtp: (phone: string, code: string) => Promise<UserProfile>;
  updateProfile: (dto: UpdateProfileDto) => Promise<UserProfile>;
  refreshMe: () => Promise<UserProfile | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => authService.getCurrentUser());

  const sendOtp = useCallback(async (phone: string) => {
    return authService.sendOtp(phone);
  }, []);

  const verifyOtp = useCallback(async (phone: string, code: string) => {
    const res = await authService.verifyOtp(phone, code);
    const verifiedUser: UserProfile = res?.user || {
      id: '',
      phoneNumber: phone,
      role: 'HOST',
    };
    setUser(verifiedUser);
    return verifiedUser;
  }, []);

  const sendSignupOtp = useCallback(async (phone: string) => {
    return authService.sendSignupOtp(phone);
  }, []);

  const verifySignupOtp = useCallback(async (phone: string, code: string) => {
    const res = await authService.verifySignupOtp(phone, code);
    const verifiedUser: UserProfile = res?.user || {
      id: '',
      phoneNumber: phone,
      role: 'HOST',
    };
    setUser(verifiedUser);
    return verifiedUser;
  }, []);

  const updateProfile = useCallback(async (dto: UpdateProfileDto) => {
    const updatedUser = await authService.updateProfile(dto);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const refreshMe = useCallback(async () => {
    const freshUser = await authService.refreshMe();
    if (freshUser) {
      setUser(freshUser);
    }
    return freshUser;
  }, []);

  const logout = useCallback(() => {
    authService.logout();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: !!user,
      isAdmin: user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN',
      isSuperAdmin: user?.role === 'SUPER_ADMIN',
      sendOtp,
      verifyOtp,
      sendSignupOtp,
      verifySignupOtp,
      updateProfile,
      refreshMe,
      logout,
    }),
    [user, sendOtp, verifyOtp, sendSignupOtp, verifySignupOtp, updateProfile, refreshMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
