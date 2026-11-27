import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { api, type AIFarmAlert, type Crop, type Farm, type Field, type SoilTest } from "../api";
import { useFarmerAuth } from "../auth/authContext";
import { useLanguage } from "../i18n";
import { syncOfflineKnowledge } from "../services/offlineKnowledgeStore";
import {
  cacheEntities,
  drainMutationQueue,
  getCachedEntities,
  getSyncStatus,
  setNetworkOnline,
  subscribeSyncStatus,
  type EntityType,
  type SyncStatus,
} from "../services/offlineSyncEngine";

function loadAlertIdSet(storageKey: string): Set<string> {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? new Set(JSON.parse(saved)) : new Set();
  } catch {
    return new Set();
  }
}

function saveAlertIdSet(storageKey: string, ids: Set<string>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...ids]));
  } catch {}
}

async function resolveWithCache<T extends { id: string }>(
  result: PromiseSettledResult<T[]>,
  storeName: EntityType,
): Promise<T[]> {
  if (result.status === "fulfilled") {
    void cacheEntities(storeName, result.value);
    return result.value;
  }
  try {
    return (await getCachedEntities<T>(storeName)) || [];
  } catch {
    return [];
  }
}

function pickSelectedId<T extends { id: string }>(
  current: string,
  items: T[],
  storageKey: string,
  savedId: string | null,
): string {
  if (items.length === 0) return "";
  if (current && items.some((item) => item.id === current)) {
    try { localStorage.setItem(storageKey, current); } catch {}
    return current;
  }
  if (savedId && items.some((item) => item.id === savedId)) {
    return savedId;
  }
  const firstId = items[0]?.id || "";
  if (firstId) {
    try { localStorage.setItem(storageKey, firstId); } catch {}
  }
  return firstId;
}

export interface FarmDataContextValue {
  farms: Farm[];
  fields: Field[];
  crops: Crop[];
  soilTests: SoilTest[];
  selectedFarmId: string;
  selectedFieldId: string;
  selectedFarm: Farm | undefined;
  selectedField: Field | undefined;
  apiOnline: boolean;
  aiOnline: boolean;
  speechOnline: boolean;
  isOnline: boolean;
  loading: boolean;
  lastSyncedAt: number;
  syncStatus: SyncStatus;
  aiAlerts: AIFarmAlert[];
  activeAlerts: AIFarmAlert[];
  readAlertIds: Set<string>;
  unreadAlertCount: number;
  loadData: () => Promise<void>;
  handleSelectFarm: (farmId: string) => void;
  handleSelectField: (fieldId: string) => void;
  registerCreatedFarm: (newFarm?: Farm | null) => Promise<void>;
  markAlertAsRead: (id: string) => void;
  dismissAlert: (id: string) => void;
  clearAllAlerts: () => void;
}

const FarmDataContext = createContext<FarmDataContextValue | null>(null);

export function FarmDataProvider({ children }: { children: ReactNode }) {
  const { language } = useLanguage();
  const { farmer, isAuthenticated } = useFarmerAuth();

  const [farms, setFarms] = useState<Farm[]>([]);
  const [fields, setFields] = useState<Field[]>([]);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [soilTests, setSoilTests] = useState<SoilTest[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState("");
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const [apiOnline, setApiOnline] = useState(false);
  const [aiOnline, setAiOnline] = useState(false);
  const [speechOnline, setSpeechOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(() => Date.now());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => getSyncStatus());
  const [aiAlerts, setAiAlerts] = useState<AIFarmAlert[]>([]);
  const [readAlertIds, setReadAlertIds] = useState<Set<string>>(() => loadAlertIdSet("farm_ai_read_alerts"));
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<string>>(() =>
    loadAlertIdSet("farm_ai_dismissed_alerts"),
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  const handleSelectFarm = useCallback(
    (farmId: string) => {
      setSelectedFarmId(farmId);
      try { localStorage.setItem("selected_farm_id", farmId); } catch {}
      const matchingField = fields.find((f) => f.farmId === farmId);
      if (matchingField) {
        setSelectedFieldId(matchingField.id);
        try { localStorage.setItem("selected_field_id", matchingField.id); } catch {}
      }
    },
    [fields],
  );

  const handleSelectField = useCallback((fieldId: string) => {
    setSelectedFieldId(fieldId);
    try { localStorage.setItem("selected_field_id", fieldId); } catch {}
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const savedFarmId = typeof window !== "undefined" ? localStorage.getItem("selected_farm_id") : null;
    const savedFieldId = typeof window !== "undefined" ? localStorage.getItem("selected_field_id") : null;

    const [
      farmRes,
      fieldRes,
      cropRes,
      soilRes,
      apiHealth,
      aiHealth,
      speechHealth,
      notificationsRes,
    ] = await Promise.allSettled([
      api.farms.list(farmer?.id),
      api.fields.list(),
      api.crops.list(),
      api.soil.list(),
      api.health(),
      api.ai.health(),
      api.speech.health(),
      api.ai.notifications({
        language,
        farmId: selectedFarmId || savedFarmId || undefined,
        fieldId: selectedFieldId || savedFieldId || undefined,
      }),
    ]);

    const resolvedFarms = await resolveWithCache(
      farmRes.status === "fulfilled" ? { status: "fulfilled", value: farmRes.value.farms || [] } : farmRes,
      "farms",
    );
    setFarms(resolvedFarms);
    setSelectedFarmId((curr) => pickSelectedId(curr, resolvedFarms, "selected_farm_id", savedFarmId));

    const resolvedFields = await resolveWithCache(
      fieldRes.status === "fulfilled" ? { status: "fulfilled", value: fieldRes.value.fields || [] } : fieldRes,
      "fields",
    );
    setFields(resolvedFields);
    setSelectedFieldId((curr) => pickSelectedId(curr, resolvedFields, "selected_field_id", savedFieldId));

    const resolvedCrops = await resolveWithCache(
      cropRes.status === "fulfilled" ? { status: "fulfilled", value: cropRes.value.crops || [] } : cropRes,
      "crops",
    );
    setCrops(resolvedCrops);
    if (cropRes.status === "fulfilled" && resolvedCrops.length > 0) {
      syncOfflineKnowledge(resolvedCrops.map((c) => c.name)).catch(() => {});
    }

    const resolvedSoil = await resolveWithCache(
      soilRes.status === "fulfilled" ? { status: "fulfilled", value: soilRes.value.tests || [] } : soilRes,
      "soilTests",
    );
    setSoilTests(resolvedSoil);

    setApiOnline(apiHealth.status === "fulfilled");
    setAiOnline(aiHealth.status === "fulfilled");
    setSpeechOnline(speechHealth.status === "fulfilled");

    if (notificationsRes.status === "fulfilled" && notificationsRes.value?.alerts?.length > 0) {
      setAiAlerts(notificationsRes.value.alerts);
    }

    setLoading(false);
    setLastSyncedAt(Date.now());
  }, [farmer?.id, language, selectedFarmId, selectedFieldId]);

  const loadDataRef = useRef(loadData);
  loadDataRef.current = loadData;

  useEffect(() => subscribeSyncStatus(setSyncStatus), []);

  useEffect(() => {
    const checkConnectivity = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        return;
      }
      try {
        await api.health();
        setIsOnline(true);
      } catch {
        setIsOnline(false);
      }
    };

    const handleOnline = async () => {
      setIsOnline(true);
      setNetworkOnline(true);
      toast(language === "hi" ? "नेटवर्क सक्रिय: डेटा सिंक हो रहा है..." : "Network active: Syncing offline data...");
      try {
        const drainRes = await drainMutationQueue(api);
        if (drainRes.syncedCount > 0) {
          toast.success(
            language === "hi"
              ? `${drainRes.syncedCount} ऑफलाइन बदलाव सर्वर से सिंक किए गए!`
              : `${drainRes.syncedCount} offline changes synced with server!`,
          );
        }
      } catch (err) {
        console.warn("[OfflineSync] Error draining mutation queue on reconnection:", err);
      }
      void loadDataRef.current();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setNetworkOnline(false);
      toast(language === "hi" ? "ऑफलाइन मोड सक्रिय: लोकल कैश डेटा उपयोग में है" : "Offline mode active: Using local cached data");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    void checkConnectivity();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [language]);

  // Re-run loadData() on login / account switch, and reset all state on logout
  useEffect(() => {
    if (isAuthenticated && farmer?.id) {
      void loadDataRef.current();
    } else {
      setFarms([]);
      setFields([]);
      setCrops([]);
      setSoilTests([]);
      setSelectedFarmId("");
      setSelectedFieldId("");
      setAiAlerts([]);
      setReadAlertIds(new Set());
      setDismissedAlertIds(new Set());
      setLoading(false);
    }
  }, [isAuthenticated, farmer?.id]);

  useEffect(() => {
    if (!isAuthenticated || !farmer?.id) return;
    let active = true;
    api.ai
      .notifications({
        language,
        farmId: selectedFarmId || undefined,
        fieldId: selectedFieldId || undefined,
      })
      .then((res) => {
        if (active && res?.alerts?.length > 0) {
          setAiAlerts(res.alerts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, farmer?.id, language, selectedFarmId, selectedFieldId]);

  const registerCreatedFarm = useCallback(
    async (newFarm?: Farm | null) => {
      toast.success(language === "hi" ? "फार्म पंजीकृत किया गया" : "Farm registered");
      if (newFarm?.id) {
        setFarms((prev) => [newFarm, ...prev.filter((f) => f.id !== newFarm.id)]);
        handleSelectFarm(newFarm.id);
      }
      await loadDataRef.current();
      if (newFarm?.id) {
        handleSelectFarm(newFarm.id);
      }
    },
    [language, handleSelectFarm],
  );

  const markAlertAsRead = useCallback((id: string) => {
    setReadAlertIds((prev) => {
      const next = new Set(prev).add(id);
      saveAlertIdSet("farm_ai_read_alerts", next);
      return next;
    });
  }, []);

  const dismissAlert = useCallback(
    (id: string) => {
      setDismissedAlertIds((prev) => {
        const next = new Set(prev).add(id);
        saveAlertIdSet("farm_ai_dismissed_alerts", next);
        return next;
      });
      toast(language === "hi" ? "अलर्ट हटा दिया गया" : "Alert dismissed");
    },
    [language],
  );

  const clearAllAlerts = useCallback(() => {
    setDismissedAlertIds((prev) => {
      const next = new Set(prev);
      aiAlerts.forEach((a) => next.add(a.id));
      saveAlertIdSet("farm_ai_dismissed_alerts", next);
      return next;
    });
    toast(language === "hi" ? "सभी अलर्ट हटा दिए गए" : "All alerts cleared");
  }, [aiAlerts, language]);

  const selectedFarm = useMemo(
    () => farms.find((farm) => farm.id === selectedFarmId) || farms[0],
    [farms, selectedFarmId],
  );

  const selectedField = useMemo(
    () =>
      fields.find((field) => field.id === selectedFieldId && (!selectedFarm || field.farmId === selectedFarm.id)) ||
      fields.find((field) => field.farmId === selectedFarm?.id),
    [fields, selectedFieldId, selectedFarm],
  );

  const activeAlerts = useMemo(
    () => aiAlerts.filter((a) => !dismissedAlertIds.has(a.id)),
    [aiAlerts, dismissedAlertIds],
  );

  const unreadAlertCount = useMemo(
    () => activeAlerts.filter((a) => !readAlertIds.has(a.id)).length,
    [activeAlerts, readAlertIds],
  );

  const value: FarmDataContextValue = {
    farms,
    fields,
    crops,
    soilTests,
    selectedFarmId,
    selectedFieldId,
    selectedFarm,
    selectedField,
    apiOnline,
    aiOnline,
    speechOnline,
    isOnline,
    loading,
    lastSyncedAt,
    syncStatus,
    aiAlerts,
    activeAlerts,
    readAlertIds,
    unreadAlertCount,
    loadData,
    handleSelectFarm,
    handleSelectField,
    registerCreatedFarm,
    markAlertAsRead,
    dismissAlert,
    clearAllAlerts,
  };

  return <FarmDataContext.Provider value={value}>{children}</FarmDataContext.Provider>;
}

export function useFarmData(): FarmDataContextValue {
  const ctx = useContext(FarmDataContext);
  if (!ctx) {
    throw new Error("useFarmData must be used inside a <FarmDataProvider>");
  }
  return ctx;
}
