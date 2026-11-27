import type { LanguageCode } from '../i18n';

export interface FarmerProfile {
  id: string;
  name: string;
  phone: string;
  village: string;
  district: string;
  state: string;
  landAreaAcres: number;
  primaryCrop: string;
  preferredLanguage: LanguageCode;
  avatarIcon: string;
  soilType?: string;
  irrigationSource?: string;
  latitude?: number;
  longitude?: number;
  isDemo?: boolean;
}

export interface AuthContextType {
  farmer: FarmerProfile;
  isAuthenticated: boolean;
  login: (phone: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  register: (data: { phone: string; pin: string; [key: string]: any }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  updateProfile: (updates: Partial<FarmerProfile>) => Promise<void>;
}
