export type Season = 'kharif' | 'rabi' | 'zaid' | 'other';

export type CropStage =
  | 'planned'
  | 'seedling'
  | 'vegetative'
  | 'flowering'
  | 'fruiting'
  | 'maturity'
  | 'harvested';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type Farm = {
  id: string;
  name: string;
  ownerId: string;
  village?: string;
  district?: string;
  state?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  totalAreaAcres?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type Field = {
  id: string;
  farmId: string;
  name: string;
  areaAcres?: number;
  soilType?: string;
  irrigationType?: string;
  latitude?: number;
  longitude?: number;
  polygon?: [number, number][];
  perimeterMeters?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type Crop = {
  id: string;
  farmId?: string;
  fieldId: string;
  name: string;
  variety?: string;
  season?: Season | string;
  stage?: CropStage | string;
  plantingDate?: string;
  expectedHarvestDate?: string;
  status?: 'active' | 'harvested' | 'failed' | 'planned' | 'growing' | 'completed' | string;
  fieldName?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type SoilTest = {
  id: string;
  farmId?: string;
  fieldId: string;
  ph?: number;
  n?: number;
  p?: number;
  k?: number;
  organicCarbon?: number;
  ec?: number;
  moisture?: number;
  npkUnit?: string;
  notes?: string;
  testedAt?: string;
  source?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type Alert = {
  id: string;
  farmId?: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  category?: string;
  createdAt: string;
  readAt?: string;
};

export type FarmContext = {
  farm?: Farm;
  fields: Field[];
  crops: Crop[];
  latestSoilTests: SoilTest[];
  alerts: Alert[];
};

export type AssistantRequest = {
  farmId?: string;
  message: string;
  language?: string;
  latitude?: number;
  longitude?: number;
  context?: Record<string, unknown>;
};

export type AssistantResponse = {
  answer: string;
  language: string;
  sources: Array<{
    title: string;
    type: string;
    reference?: string;
  }>;
  actions?: Array<{
    type: string;
    label: string;
  }>;
  safety?: {
    disclaimer?: string;
    requiresExpert?: boolean;
  };
};

export type CommunityCategory = 'all' | 'pest' | 'mandi' | 'irrigation' | 'general';

export interface CommunityComment {
  id: string;
  postId?: string;
  authorId?: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
  isAgronomist?: boolean;
}

export interface CommunityPost {
  id: string;
  authorId?: string;
  authorName: string;
  authorVillage?: string;
  authorState?: string;
  authorAvatar?: string;
  category: 'pest' | 'mandi' | 'irrigation' | 'general';
  title: string;
  content: string;
  crop?: string;
  imageUrl?: string;
  createdAt: string;
  likes: number;
  likedBy?: string[];
  comments: CommunityComment[];
  isVerified?: boolean;
  language?: string;
  isLiked?: boolean;
}

export interface UserProfile {
  id: string;
  phone: string;
  pin?: string;
  name?: string;
  village?: string;
  district?: string;
  state?: string;
  landAreaAcres?: number;
  primaryCrop?: string;
  soilType?: string;
  irrigationSource?: string;
  preferredLanguage?: string;
  avatarIcon?: string;
  isDemo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type FarmerProfile = UserProfile;
