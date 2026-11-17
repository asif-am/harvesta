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
  testedAt?: string;
  source?: string;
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