import {
  apiClient,
  buildQuery,
  deleteCachedEntity,
  enqueueMutation,
  getAuthToken,
  HttpError,
  makeTempId,
  putCachedEntity,
  request,
  runWithOfflineFallback,
} from "./services/httpClient";
import type {
  AIFarmAlert,
  AIRequest,
  AIResponse,
  CommunityComment,
  CommunityPost,
  Crop,
  Farm,
  FertilizerPrescriptionResult,
  Field,
  MandiRate,
  ModelMode,
  SoilOcrResult,
  SoilTest,
  SprayDecisionResult,
  STTResponse,
  TTSResponse,
} from "./apiTypes";

export * from "./apiTypes";
export { apiClient, HttpError, enqueueMutation, putCachedEntity, deleteCachedEntity };

export const API_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "http://localhost:4000/api/v1";

const rawAiUrl = import.meta.env.VITE_AI_SERVICE_URL?.replace(/\/$/, "");
export const AI_URL = rawAiUrl
  ? rawAiUrl.endsWith("/assistant") || rawAiUrl.endsWith("/api/v1/assistant")
    ? rawAiUrl
    : rawAiUrl.endsWith("/api/v1")
      ? `${rawAiUrl}/assistant`
      : `${rawAiUrl}/api/v1/assistant`
  : `${API_URL}/assistant`;

export const SPEECH_URL =
  (import.meta.env.VITE_SPEECH_URL || import.meta.env.VITE_SPEECH_SERVICE_URL)?.replace(/\/$/, "") ||
  "http://localhost:4109";

type RequestOptions = { signal?: AbortSignal | null };

interface PathologyDifferential {
  id: string;
  crop: string;
  cropHi: string;
  disease: string;
  diseaseHi: string;
  scientificName?: string;
  pathogenType: "Fungal" | "Bacterial" | "Viral" | "Insect Pest" | "Healthy";
  severity: "High" | "Medium" | "Low";
  confidence: number;
}

interface DosageCalculation {
  chemicalName: string;
  totalChemical: string;
  totalWaterLiters: number;
  sprayTanks16L: number;
  statutoryWarning: string;
}

interface PathologyDiagnosis extends PathologyDifferential {
  favorableConditions?: string;
  phiDays?: number;
  reiHours?: number;
  differentials?: PathologyDifferential[];
  symptomsEn: string;
  symptomsHi: string;
  chemicalControlEn: string[];
  chemicalControlHi: string[];
  activeIngredient: string;
  dosagePerLitre: string;
  dosagePerAcre: string;
  waterPerAcreLiters: number;
  organicControlEn: string[];
  organicControlHi: string[];
  preventionEn: string;
  preventionHi: string;
  source: string;
  dosageCalculation: DosageCalculation;
}

function buildChatBody(payload: AIRequest) {
  const message = payload.text || (payload as { message?: string }).message || "";
  return {
    ...payload,
    message,
    text: message,
    preferredModel: payload.preferredModelMode,
    image: payload.imageBase64
      ? { data: payload.imageBase64, base64: payload.imageBase64, mimeType: payload.imageMimeType || "image/jpeg" }
      : undefined,
  };
}

export const api = {
  auth: {
    login: (phone: string, pin: string) =>
      request<{ userId: string; phone: string; token: string; profile?: any }>(API_URL, "/auth/login", {
        method: "POST",
        data: { phone, pin },
      }),
    register: (data: { phone: string; pin: string; [key: string]: any }) =>
      request<{ userId: string; phone: string; token: string; profile?: any }>(API_URL, "/auth/register", {
        method: "POST",
        data,
      }),
    clerkSync: (payload?: Record<string, unknown>) =>
      request<{ ok: boolean; userId: string; profile?: any; farms?: Farm[] }>(API_URL, "/auth/clerk-sync", {
        method: "POST",
        data: payload || {},
      }),
    googleStatus: () => request<{ configured: boolean }>(API_URL, "/auth/google/status"),
    me: () => request<{ ok: boolean; profile?: any }>(API_URL, "/auth/me"),
    updateProfile: (profile: any) =>
      request<{ ok: boolean; profile?: any }>(API_URL, "/auth/profile", { method: "PUT", data: profile }),
    session: () =>
      request<{ authenticated: boolean; userId: string; expiresAt: string }>(API_URL, "/auth/session"),
    logout: () => request<{ ok: boolean; message: string }>(API_URL, "/auth/logout", { method: "POST" }),
  },

  health: () =>
    request<{ ok: boolean; service: string; version: string; dependencies?: { database?: boolean } }>(
      API_URL,
      "/../../health",
    ),
  modules: () => request<{ modules: string[] }>(API_URL, "/modules"),

  weather: {
    get: (lat: number, lon: number, language = "en") =>
      request<{
        source: "openweather";
        updatedAt: string;
        timezoneOffset: number;
        location: { name?: string; country?: string; lat: number; lon: number };
        current: {
          temp: number;
          feelsLike: number;
          humidity: number;
          windSpeed: number;
          rainMm: number;
          weatherCode: number;
          condition: string;
        };
        hourly: Array<{ dt: number; temp: number; rainProb: number; weatherCode: number }>;
        daily: Array<{
          date: string;
          tempMax: number;
          tempMin: number;
          rainMm: number;
          rainProb: number;
          weatherCode: number;
          condition: string;
        }>;
      }>(API_URL, `/weather${buildQuery({ lat, lon, lang: language })}`),

    sprayWindow: (params?: {
      lat?: number;
      lon?: number;
      crop?: string;
      temp?: number;
      windSpeed?: number;
      humidity?: number;
      rainProb?: number;
    }) =>
      request<{ ok: boolean; decision: SprayDecisionResult }>(API_URL, "/weather/spray-window", {
        method: "POST",
        data: params || {},
      }),
  },

  farms: {
    list: (ownerId?: string) =>
      request<{ farms: Farm[] }>(API_URL, `/farms${buildQuery({ ownerId })}`),
    get: (id: string) => request<Farm>(API_URL, `/farms/${id}`),
    create: (
      farm: {
        name: string;
        ownerId: string;
        village?: string;
        district?: string;
        state?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
        totalAreaAcres?: number;
        soilType?: string;
        irrigationType?: string;
        primaryCrop?: string;
        cropVariety?: string;
      },
      options?: { skipOfflineQueue?: boolean },
    ): Promise<Farm & { defaultField?: Field; defaultCrop?: Crop }> =>
      runWithOfflineFallback(
        () => request(API_URL, "/farms", { method: "POST", data: farm }),
        async () => {
          const id = makeTempId("farm");
          await enqueueMutation("CREATE_FARM", farm, id, `${API_URL}/farms`);
          const optimistic: Farm = { ...farm, id, createdAt: new Date().toISOString() };
          await putCachedEntity("farms", optimistic);
          return optimistic;
        },
        options?.skipOfflineQueue,
      ),
    remove: (id: string, options?: { skipOfflineQueue?: boolean }): Promise<void> =>
      runWithOfflineFallback(
        () => request<void>(API_URL, `/farms/${id}`, { method: "DELETE" }),
        async () => {
          await enqueueMutation("DELETE_FARM", { id }, id, `${API_URL}/farms/${id}`);
          await deleteCachedEntity("farms", id);
        },
        options?.skipOfflineQueue,
      ),
  },

  fields: {
    list: (farmId?: string) =>
      request<{ fields: Field[] }>(API_URL, `/fields${buildQuery({ farmId })}`),
    create: (
      field: {
        farmId: string;
        name: string;
        areaAcres: number;
        soilType?: string;
        irrigationType?: string;
        latitude?: number;
        longitude?: number;
      },
      options?: { skipOfflineQueue?: boolean },
    ): Promise<Field> =>
      runWithOfflineFallback(
        () => request<Field>(API_URL, "/fields", { method: "POST", data: field }),
        async () => {
          const id = makeTempId("field");
          await enqueueMutation("CREATE_FIELD", field, id, `${API_URL}/fields`);
          const optimistic: Field = { ...field, id, createdAt: new Date().toISOString() };
          await putCachedEntity("fields", optimistic);
          return optimistic;
        },
        options?.skipOfflineQueue,
      ),
    remove: (id: string, options?: { skipOfflineQueue?: boolean }): Promise<void> =>
      runWithOfflineFallback(
        () => request<void>(API_URL, `/fields/${id}`, { method: "DELETE" }),
        async () => {
          await enqueueMutation("DELETE_FIELD", { id }, id, `${API_URL}/fields/${id}`);
          await deleteCachedEntity("fields", id);
        },
        options?.skipOfflineQueue,
      ),
    update: (id: string, field: Partial<Field>) =>
      request<Field>(API_URL, `/fields/${id}`, { method: "PATCH", data: field }),
    geojson: (farmId?: string) => request<any>(API_URL, `/fields/geojson${buildQuery({ farmId })}`),
  },

  crops: {
    list: (fieldId?: string) =>
      request<{ crops: Crop[] }>(API_URL, `/crops${buildQuery({ fieldId })}`),
    get: (id: string) => request<Crop>(API_URL, `/crops/${id}`),
    create: (
      crop: {
        fieldId?: string;
        farmId?: string;
        name: string;
        variety?: string;
        season?: string;
        stage?: string;
        plantingDate?: string;
        expectedHarvestDate?: string;
        status?: string;
      },
      options?: { skipOfflineQueue?: boolean },
    ): Promise<Crop> =>
      runWithOfflineFallback(
        () => request<Crop>(API_URL, "/crops", { method: "POST", data: crop }),
        async () => {
          const id = makeTempId("crop");
          await enqueueMutation("CREATE_CROP", crop, id, `${API_URL}/crops`);
          const optimistic: Crop = {
            ...crop,
            id,
            fieldId: crop.fieldId || crop.farmId || "",
            status: crop.status || "active",
            createdAt: new Date().toISOString(),
          };
          await putCachedEntity("crops", optimistic);
          return optimistic;
        },
        options?.skipOfflineQueue,
      ),
    update: (id: string, crop: Partial<Crop>) =>
      request<Crop>(API_URL, `/crops/${id}`, { method: "PATCH", data: crop }),
    remove: (id: string, options?: { skipOfflineQueue?: boolean }): Promise<void> =>
      runWithOfflineFallback(
        () => request<void>(API_URL, `/crops/${id}`, { method: "DELETE" }),
        async () => {
          await enqueueMutation("DELETE_CROP", { id }, id, `${API_URL}/crops/${id}`);
          await deleteCachedEntity("crops", id);
        },
        options?.skipOfflineQueue,
      ),
  },

  soil: {
    list: (params?: { fieldId?: string; farmId?: string }) =>
      request<{ tests: SoilTest[] }>(API_URL, `/soil-tests${buildQuery(params)}`),
    create: (
      test: {
        fieldId: string;
        ph?: number;
        n?: number;
        p?: number;
        k?: number;
        organicCarbon?: number;
        ec?: number;
        moisture?: number;
        source?: string;
        testedAt?: string;
      },
      options?: { skipOfflineQueue?: boolean },
    ): Promise<SoilTest> =>
      runWithOfflineFallback(
        () => request<SoilTest>(API_URL, "/soil-tests", { method: "POST", data: test }),
        async () => {
          const id = makeTempId("soil");
          await enqueueMutation("CREATE_SOIL_TEST", test, id, `${API_URL}/soil-tests`);
          const now = new Date().toISOString();
          const optimistic: SoilTest = { ...test, id, testedAt: test.testedAt || now, createdAt: now };
          await putCachedEntity("soilTests", optimistic);
          return optimistic;
        },
        options?.skipOfflineQueue,
      ),
    fertilizerPrescription: (params: {
      crop?: string;
      acreage?: number;
      soilTest?: { ph?: number; n?: number; p?: number; k?: number; organicCarbon?: number; ec?: number; moisture?: number };
    }) =>
      request<{ ok: boolean; prescription: FertilizerPrescriptionResult }>(
        API_URL,
        "/soil/fertilizer-prescription",
        { method: "POST", data: params },
      ),
    fertilizerCrops: () =>
      request<{
        ok: boolean;
        crops: Array<{ key: string; crop: string; nKgPerAcre: number; pKgPerAcre: number; kKgPerAcre: number; splits: string; citation: string }>;
      }>(API_URL, "/soil/fertilizer-crops"),
    ocr: (image: string, mimeType?: string) =>
      request<{ success: boolean; provider: string; data: SoilOcrResult }>(API_URL, "/soil/ocr", {
        method: "POST",
        data: { image, mimeType },
      }),
  },

  market: {
    list: (params?: { state?: string; district?: string; category?: string; q?: string }, options?: RequestOptions) =>
      request<{ ok: boolean; location: { state: string; district: string }; rates: MandiRate[] }>(
        API_URL,
        `/market${buildQuery(params)}`,
        options,
      ),
    locations: (options?: RequestOptions) =>
      request<{ ok: boolean; locations: { state: string; districts: string[] }[] }>(API_URL, "/market/locations", options),
    variationFactors: (options?: RequestOptions) =>
      request<{
        ok: boolean;
        factors: Array<{
          factor: string;
          hindiTitle: string;
          impact: string;
          hindiImpact: string;
          explanation: string;
          hindiExplanation: string;
          icon: string;
        }>;
      }>(API_URL, "/market/variation-factors", options),
    summary: (options?: RequestOptions) =>
      request<{
        ok: boolean;
        summary: {
          topGainers: MandiRate[];
          topLosers: MandiRate[];
          belowMspAlerts: MandiRate[];
          highArrivalMandis: MandiRate[];
          totalTrackedCommodities: number;
          lastUpdated: string;
        };
      }>(API_URL, "/market/summary", options),
    webhook: (rates: Partial<MandiRate>[]) =>
      request<{ ok: boolean; success: boolean; ingestedCount: number; timestamp: string }>(
        API_URL,
        "/market/webhook",
        { method: "POST", data: rates },
      ),
  },

  ai: {
    health: () => request<{ ok: boolean; service: string; model?: string; mode?: ModelMode }>(AI_URL, "/health"),
    chat: (payload: AIRequest) => request<AIResponse>(AI_URL, "/chat", { method: "POST", data: buildChatBody(payload) }),
    chatStream: async (payload: AIRequest, onToken: (token: string) => void, signal?: AbortSignal): Promise<AIResponse> => {
      const token = getAuthToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const response = await fetch(`${AI_URL}/chat/stream`, {
        method: "POST",
        headers,
        credentials: "include",
        signal,
        body: JSON.stringify(buildChatBody(payload)),
      });

      if (!response.ok) throw new Error(`Chat stream HTTP error: ${response.status}`);
      if (!response.body) throw new Error("Chat stream response body is null");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalResult: AIResponse | null = null;

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith("data: ")) return;
        const jsonStr = line.slice(6).trim();
        if (!jsonStr) return;
        try {
          const data = JSON.parse(jsonStr);
          if (data.type === "token" && typeof data.token === "string") onToken(data.token);
          else if (data.type === "done") finalResult = data as AIResponse;
        } catch {}
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        lines.forEach(handleLine);
      }

      if (buffer) handleLine(buffer);
      if (!finalResult) throw new Error("Chat stream ended without a final assistant response.");
      return finalResult;
    },
    notifications: (params?: { language?: string; farmId?: string; fieldId?: string }) =>
      request<{ ok: boolean; alerts: AIFarmAlert[] }>(AI_URL, `/notifications${buildQuery(params)}`),
    syncKnowledge: (params?: { crops?: string[]; state?: string; soil?: string; limit?: number }) =>
      request<{
        ok: boolean;
        farmerId: string;
        cropsSynced: string[];
        stateSynced?: string;
        count: number;
        chunks: Array<{ id: string; title: string; source: string; content: string; crop?: string; state?: string; tags?: string[] }>;
        timestamp: string;
      }>(
        AI_URL,
        `/sync-knowledge${buildQuery({
          crops: params?.crops?.length ? params.crops.join(",") : undefined,
          state: params?.state,
          soil: params?.soil,
          limit: params?.limit,
        })}`,
      ),
  },

  pathology: {
    catalog: () =>
      request<{
        ok: boolean;
        total: number;
        diseases: Array<{
          id: string;
          crop: string;
          cropHi: string;
          disease: string;
          diseaseHi: string;
          pathogenType: string;
          severity: string;
          activeIngredient: string;
          dosagePerAcre: string;
          source: string;
        }>;
      }>(API_URL, "/assistant/pathology/catalog"),
    diagnose: (payload: {
      query?: string;
      disease?: string;
      symptoms?: string;
      filename?: string;
      crop?: string;
      acreage?: number;
      imageBase64?: string;
      imageMimeType?: string;
      biomarkers?: { chlorophyllPct?: number; chlorosisPct?: number; necrosisPct?: number; rustPct?: number; powderyPct?: number; affectedAreaPct?: number };
      leafMorphology?: { aspectRatio?: number; isBroadleaf?: boolean; width?: number; height?: number };
    }) => request<{ ok: boolean; diagnosis: PathologyDiagnosis }>(API_URL, "/assistant/pathology/diagnose", { method: "POST", data: payload }),
    dosage: (diseaseId: string, acreage: number) =>
      request<{ ok: boolean; diseaseId: string; acreage: number; dosage: DosageCalculation }>(
        API_URL,
        "/assistant/pathology/dosage",
        { method: "POST", data: { diseaseId, acreage } },
      ),
  },

  speech: {
    health: () => request<{ ok: boolean; service?: string; stt?: boolean; tts?: boolean }>(SPEECH_URL, "/health"),
    stt: (audioBase64: string, mimeType: string, language: string, mode?: "online" | "offline") =>
      request<STTResponse>(SPEECH_URL, "/stt", { method: "POST", data: { audioBase64, mimeType, language, mode } }),
    tts: (text: string, language: string, mode?: "online" | "offline") =>
      request<TTSResponse>(SPEECH_URL, "/tts", { method: "POST", data: { text, language, mode } }),
  },

  community: {
    list: (params?: { category?: string; search?: string; tab?: string; farmerId?: string }) =>
      request<{ ok: boolean; count: number; posts: CommunityPost[] }>(API_URL, `/community/posts${buildQuery(params)}`),
    get: (id: string, farmerId?: string) =>
      request<{ ok: boolean; post: CommunityPost }>(API_URL, `/community/posts/${id}${buildQuery({ farmerId })}`),
    createPost: (data: {
      title: string;
      content: string;
      category: "pest" | "mandi" | "irrigation" | "general";
      crop?: string;
      imageUrl?: string;
      authorName?: string;
      authorVillage?: string;
      authorState?: string;
      authorAvatar?: string;
      language?: string;
      authorId?: string;
    }) => request<{ ok: boolean; message: string; post: CommunityPost }>(API_URL, "/community/posts", { method: "POST", data }),
    deletePost: (id: string, authorId?: string) =>
      request<{ ok: boolean; message: string }>(API_URL, `/community/posts/${id}${buildQuery({ authorId })}`, { method: "DELETE" }),
    addComment: (
      postId: string,
      data: { content: string; authorName?: string; authorAvatar?: string; authorId?: string; isAgronomist?: boolean },
    ) =>
      request<{ ok: boolean; message: string; comment: CommunityComment; commentsCount: number }>(
        API_URL,
        `/community/posts/${postId}/comments`,
        { method: "POST", data },
      ),
    deleteComment: (postId: string, commentId: string, authorId?: string) =>
      request<{ ok: boolean; message: string }>(
        API_URL,
        `/community/posts/${postId}/comments/${commentId}${buildQuery({ authorId })}`,
        { method: "DELETE" },
      ),
    toggleLike: (postId: string, farmerId?: string) =>
      request<{ ok: boolean; likes: number; isLiked: boolean }>(API_URL, `/community/posts/${postId}/like`, {
        method: "POST",
        data: { farmerId },
      }),
    requestAiAdvisory: (postId: string) =>
      request<{ ok: boolean; message: string; comment: CommunityComment; post: CommunityPost }>(
        API_URL,
        `/community/posts/${postId}/ai-advisory`,
        { method: "POST" },
      ),
  },
};

export const sendChat = (payload: AIRequest) => api.ai.chat(payload);
