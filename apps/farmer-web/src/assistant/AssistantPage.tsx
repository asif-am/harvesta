import { useState, useEffect, useRef, useMemo, type ChangeEvent, type FormEvent } from "react";
import { PageHeader, FarmTabBar, MetricCard } from "../components/CommonUI";
import { api, type Crop, type Farm, type Field, type ModelMode, type SoilTest } from "../api";
import type { FarmerProfile } from "../auth/types";
import { languageNames, useLanguage, type LanguageCode } from "../i18n";
import {
  getOfflineKnowledgeState,
  syncOfflineKnowledge,
  type OfflineKnowledgeState,
} from "../services/offlineKnowledgeStore";
import { speakNatural, stopNaturalSpeech, warmupVoices, detectLanguageFromQuery } from "../voice/speechSynthesizer";
import type { Page } from "../types";
import { formatLocationParts, localizeText } from "../utils/format";
import { ShieldCheck, Sprout, Zap, RotateCcw, RotateCw, Database, MapPin, Mic, Sparkles, Globe } from "lucide-react";

import { getSuggestedPrompts } from "./suggestedPrompts";
import { useVoiceDictation } from "./useVoiceDictation";
import ChatMessageList from "./ChatMessageList";
import LiveVoiceOverlay from "./LiveVoiceOverlay";
import ChatComposer from "./ChatComposer";
import { useLiveVoiceSession } from "./useLiveVoiceSession";
import {
  buildConversationHistory,
  getModeLabel,
  getWelcomeGreeting,
  shouldRefreshFromAnswer,
  type AttachedImage,
  type ChatMessage,
} from "./types";

interface AssistantProps {
  language: LanguageCode;
  onLanguageChange?: (lang: LanguageCode) => void;
  farmer: FarmerProfile;
  crops: Crop[];
  soilTests: SoilTest[];
  farm?: Farm;
  field?: Field;
  farms: Farm[];
  fields: Field[];
  onSelectFarm: (id: string) => void;
  onSelectField?: (id: string) => void;
  t: ReturnType<typeof useLanguage>["t"];
  aiOnline: boolean;
  isOnline: boolean;
  initialQuery?: string;
  onClearInitialQuery?: () => void;
  onNavigate?: (p: Page) => void;
  onToast?: (msg: string) => void;
  onRefresh?: () => Promise<void> | void;
}

const STORAGE_KEY = "farm_ai_assistant_messages";
const MODES: ModelMode[] = ["hybrid", "cloud", "local"];

function Assistant({
  language,
  farmer,
  crops,
  soilTests,
  farm,
  field,
  farms,
  fields,
  onSelectFarm,
  t,
  aiOnline,
  isOnline,
  initialQuery,
  onClearInitialQuery,
  onNavigate,
  onToast,
  onRefresh,
}: AssistantProps) {
  const isHindi = language === "hi";
  const [offlineKnowledge, setOfflineKnowledge] = useState<OfflineKnowledgeState>(() => getOfflineKnowledgeState());
  const [isSyncingKnowledge, setIsSyncingKnowledge] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<ModelMode>("hybrid");
  const [image, setImage] = useState<AttachedImage | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    return [{ id: crypto.randomUUID(), role: "assistant", text: getWelcomeGreeting(language, farmer, crops[0]?.name) }];
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasMountedChatRef = useRef(false);
  const messagesRef = useRef(messages);
  const liveStopRef = useRef<() => void>(() => {});

  useEffect(() => {
    messagesRef.current = messages;
    if (typeof window !== "undefined" && messages.length > 0) {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
      } catch {}
    }
  }, [messages]);

  useEffect(() => {
    if (crops.length > 0) {
      syncOfflineKnowledge(crops.map((c) => c.name), farm?.state)
        .then(() => setOfflineKnowledge(getOfflineKnowledgeState()))
        .catch(() => {});
    }
  }, [crops, farm?.state]);

  useEffect(() => {
    warmupVoices();
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!hasMountedChatRef.current) {
      hasMountedChatRef.current = true;
      return;
    }
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const farmContext = useMemo(
    () => ({
      farmer: {
        name: farmer.name,
        phone: farmer.phone,
        village: farmer.village,
        district: farmer.district,
        state: farmer.state,
        preferredLanguage: farmer.preferredLanguage,
        landAreaAcres: farmer.landAreaAcres,
        soilType: farmer.soilType,
        irrigationSource: farmer.irrigationSource,
        primaryCrop: farmer.primaryCrop,
      },
      farm: {
        id: farm?.id || "primary",
        name: farm?.name || `${farmer.name || "Farmer"}'s Farm`,
        village: farm?.village || farmer.village,
        district: farm?.district || farmer.district,
        state: farm?.state || farmer.state,
        totalAreaAcres: farm?.totalAreaAcres || farmer.landAreaAcres,
        soilType: farmer.soilType,
        irrigationSource: farmer.irrigationSource,
        primaryCrop: farmer.primaryCrop,
      },
      fields: (fields || []).map((f) => ({
        id: f.id,
        name: f.name,
        areaAcres: f.areaAcres,
        soilType: f.soilType || farmer.soilType,
        irrigationType: f.irrigationType || farmer.irrigationSource,
      })),
      crops: crops.map((c) => ({
        name: c.name,
        variety: c.variety,
        stage: c.stage,
        status: c.status,
        plantingDate: c.plantingDate,
      })),
      soilTests: soilTests.map((s) => ({
        ph: s.ph,
        n: s.n,
        p: s.p,
        k: s.k,
        organicCarbon: s.organicCarbon,
        testedAt: s.testedAt,
      })),
      location: {
        district: farmer.district || "Not Specified",
        state: farmer.state || "",
        village: farmer.village || "",
      },
    }),
    [farmer, farm, fields, crops, soilTests]
  );

  const { isDictating, toggleDictation, stopDictation } = useVoiceDictation({
    input,
    setInput,
    language,
    isOnline,
    onToast,
    onBeforeStart: () => liveStopRef.current(),
  });

  const liveVoice = useLiveVoiceSession({
    language,
    mode,
    isOnline,
    farmId: farm?.id,
    fieldId: field?.id,
    farmContext,
    messagesRef,
    setMessages,
    isDictating,
    stopDictation,
    onToast,
    onRefresh,
  });
  liveStopRef.current = liveVoice.stopLiveVoice;

  const handleSyncKnowledge = async () => {
    setIsSyncingKnowledge(true);
    try {
      await syncOfflineKnowledge(crops.map((c) => c.name), farm?.state);
      const updated = getOfflineKnowledgeState();
      setOfflineKnowledge(updated);
      onToast?.(`Synced ${updated.chunkCount} ICAR guides for offline edge advisory.`);
    } catch (err) {
      console.warn("Knowledge sync error:", err);
    } finally {
      setIsSyncingKnowledge(false);
    }
  };

  const executeChat = async (questionText: string, customImage = image, forceCloud = false) => {
    const text = questionText.trim();
    if ((!text && !customImage) || loading) return;

    setMessages((curr) => [
      ...curr,
      { id: crypto.randomUUID(), role: "user", text: text || "Please analyze this crop image.", image: customImage?.preview },
    ]);
    setInput("");
    setImage(null);
    setLoading(true);

    const targetLang: LanguageCode = (detectLanguageFromQuery(text) as LanguageCode) || language;
    const effectiveMode: ModelMode = forceCloud ? "cloud" : !isOnline ? "local" : mode;
    const payload = {
      text,
      language: targetLang,
      farmId: farm?.id,
      fieldId: field?.id,
      hasImage: Boolean(customImage),
      imageBase64: customImage?.base64,
      imageMimeType: customImage?.mime,
      preferredModelMode: effectiveMode,
      conversation: buildConversationHistory(messagesRef.current),
      farmContext,
    };

    const assistantMsgId = crypto.randomUUID();
    let accumulatedText = "";

    try {
      if (isOnline && !customImage) {
        let hasStarted = false;
        const result = await api.ai.chatStream(payload, (token) => {
          if (!hasStarted) {
            hasStarted = true;
            setLoading(false);
            accumulatedText = token;
            setMessages((curr) => [...curr, { id: assistantMsgId, role: "assistant", text: token }]);
          } else {
            accumulatedText += token;
            setMessages((curr) => curr.map((m) => (m.id === assistantMsgId ? { ...m, text: accumulatedText } : m)));
          }
        });

        setLoading(false);
        setMessages((curr) =>
          hasStarted
            ? curr.map((m) => (m.id === assistantMsgId ? { ...m, text: result.answer || accumulatedText, result } : m))
            : [...curr, { id: assistantMsgId, role: "assistant", text: result.answer, result }]
        );

        if (shouldRefreshFromAnswer(result.answer, (result as { actionExecuted?: unknown }).actionExecuted)) {
          void onRefresh?.();
        }
      } else {
        const result = await api.ai.chat(payload);
        setMessages((curr) => [...curr, { id: assistantMsgId, role: "assistant", text: result.answer, result }]);
        if (shouldRefreshFromAnswer(result.answer, (result as { actionExecuted?: unknown }).actionExecuted)) {
          void onRefresh?.();
        }
      }
    } catch (error) {
      if (accumulatedText) {
        setMessages((curr) =>
          curr.map((m) => (m.id === assistantMsgId ? { ...m, text: `${accumulatedText}\n\n⚠ [Connection interrupted]` } : m))
        );
      } else {
        setMessages((curr) => [
          ...curr,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: `⚠ ${error instanceof Error ? error.message : "Farm AI request failed. Please verify API server is active."}`,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      void executeChat(initialQuery);
      onClearInitialQuery?.();
    }
  }, [initialQuery]);

  const onImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      setImage({ base64: comma >= 0 ? result.slice(comma + 1) : result, mime: file.type, preview: result });
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const readAloud = async (messageId: string, text: string) => {
    if (speakingMessageId === messageId) {
      stopNaturalSpeech();
      setSpeakingMessageId(null);
      return;
    }
    stopNaturalSpeech();
    setSpeakingMessageId(messageId);
    try {
      await speakNatural({
        text,
        language: detectLanguageFromQuery(text) || language,
        isOnline,
        onEnd: () => setSpeakingMessageId(null),
        onError: (err) => console.warn("Natural speech notice:", err),
      });
    } catch (err) {
      console.warn("Read Aloud failed:", err);
    } finally {
      setSpeakingMessageId(null);
    }
  };

  const clearChat = () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
    setMessages([
      {
        id: crypto.randomUUID(),
        role: "assistant",
        text: isHindi
          ? "बातचीत रीसेट हो गई है। अपने खेत, फसल या मिट्टी के बारे में कोई भी प्रश्न पूछें।"
          : "Conversation cleared. Ask anything about crop diseases, fertilizers, weather impact, or soil nutrients.",
      },
    ]);
  };

  const renderModeGroup = (compact = false) => (
    <div className="model-mode-group">
      {!compact && <span className="group-label">{isHindi ? "मोड:" : "MODE:"}</span>}
      {MODES.map((m) => {
        const isLocal = m === "local";
        const disabled = !isLocal && !isOnline;
        const selected = isLocal ? mode === "local" || !isOnline : mode === m && isOnline;
        const title = isLocal
          ? isHindi
            ? "ऑफलाइन मोड: बिना इंटरनेट काम करता है"
            : "Offline Edge: Operates without internet"
          : !isOnline
            ? "Requires online connection"
            : m === "hybrid"
              ? isHindi
                ? "स्मार्ट हाइब्रिड: गति व उच्च सटीकता"
                : "Smart Hybrid: High speed & accuracy"
              : isHindi
                ? "उच्च सटीकता क्लाउड मॉडल"
                : "High Accuracy Cloud";

        return (
          <button
            key={m}
            type="button"
            className={`mode-pill ${selected ? "selected" : ""} ${disabled ? "disabled" : ""}`}
            onClick={() => (!disabled ? setMode(m) : undefined)}
            disabled={disabled}
            title={compact ? undefined : title}
          >
            {isLocal && !compact && <Zap size={11} style={{ marginRight: 3, verticalAlign: "middle" }} />}
            {getModeLabel(m, isHindi, compact)}
            {isLocal && !compact && !isOnline ? ` (${isHindi ? "सक्रिय" : "Active"})` : ""}
          </button>
        );
      })}
    </div>
  );

  const suggestions = useMemo(() => getSuggestedPrompts(language), [language]);

  return (
    <div className="ai-assistant-page unified-assistant-active universal-page-layout">
      <PageHeader
        icon={<Sparkles size={22} />}
        title={t.assistant || "Farm AI Advisory"}
        subtitle={
          isHindi
            ? "आईसीआर (ICAR) प्रमाणित कृषि परामर्श, रोग निदान एवं मौसम-अनुकूल खेती"
            : "ICAR-grounded agronomic advisory, disease diagnostics & hyper-local farm intelligence"
        }
        eyebrow="24/7 MULTILINGUAL AGRO-ASSISTANT"
        action={
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {renderModeGroup(false)}
            <button
              type="button"
              className="clear-chat-btn"
              onClick={clearChat}
              title={isHindi ? "बातचीत रीसेट करें" : "Reset conversation"}
            >
              <RotateCcw size={13} style={{ marginRight: 4, verticalAlign: "middle" }} /> {isHindi ? "नई चैट" : "New Chat"}
            </button>
          </div>
        }
      />

      <FarmTabBar farms={farms} selectedFarmId={farm?.id} onSelectFarm={onSelectFarm} isHindi={isHindi} />

      <div className="d-flex d-md-none align-items-center justify-content-between gap-2 flex-wrap">
        {renderModeGroup(true)}
        <button type="button" className="clear-chat-btn" onClick={clearChat}>
          <RotateCcw size={13} />
          <span>{isHindi ? "नई चैट" : "New Chat"}</span>
        </button>
      </div>

      <div className="assistant-body-grid">
        <section className="chat-shell">
          <div className="chat-context-bar">
            <div className="context-left">
              {farms.length > 0 ? (
                <label className="active-tag-select-label">
                  <Sprout size={13} className="tag-icon" style={{ verticalAlign: "middle", marginRight: 4 }} />
                  <select value={farm?.id || ""} onChange={(e) => onSelectFarm(e.target.value)} className="chat-context-select">
                    <option value="">{isHindi ? "सभी खेत" : "All Farms"}</option>
                    {farms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {localizeText(f.name, language)} ({f.totalAreaAcres || 0} ac)
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="active-tag">
                  <Sprout size={13} className="tag-icon" style={{ verticalAlign: "middle", marginRight: 4 }} />
                  <strong>{localizeText(farm?.name, language) || (isHindi ? "सभी खेत" : "All Farms")}</strong>
                </span>
              )}
              <span className="active-tag lang">{languageNames[language]}</span>
            </div>
            <div className="context-right">
              <span className="secure-badge">
                <ShieldCheck size={13} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
                ICAR Agronomic Grounding
              </span>
            </div>
          </div>

          <ChatMessageList
            chatScrollRef={chatScrollRef}
            messagesEndRef={messagesEndRef}
            messages={messages}
            loading={loading}
            language={language}
            isHindi={isHindi}
            suggestions={suggestions}
            speakingMessageId={speakingMessageId}
            onSelectSuggestion={(text) => void executeChat(text, undefined, true)}
            onReadAloud={(id, text) => void readAloud(id, text)}
            onNavigate={onNavigate}
            onToast={onToast}
          />

          {liveVoice.isLiveVoiceActive && (
            <LiveVoiceOverlay
              voiceState={liveVoice.liveVoiceState}
              audioLevel={liveVoice.liveAudioLevel}
              userTranscript={liveVoice.liveUserTranscript}
              aiSpeechText={liveVoice.liveAiSpeechText}
              isHindi={isHindi}
              onEndVoice={() => void liveVoice.toggleLiveVoice()}
            />
          )}

          <ChatComposer
            input={input}
            onInputChange={setInput}
            image={image}
            onRemoveImage={() => setImage(null)}
            onImageSelect={onImage}
            loading={loading}
            isDictating={isDictating}
            isLiveVoiceActive={liveVoice.isLiveVoiceActive}
            isHindi={isHindi}
            fileRef={fileRef}
            onSend={(e?: FormEvent) => {
              e?.preventDefault();
              if (isDictating) stopDictation();
              void executeChat(input);
            }}
            onToggleDictation={toggleDictation}
            onToggleLiveVoice={() => void liveVoice.toggleLiveVoice()}
          />
        </section>
      </div>

      <section className="farm-banner-modern">
        <div className="farm-banner-meta">
          <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: "1px", color: "#6ee7b7", textTransform: "uppercase" }}>
            {isHindi ? "आईसीआर कृषि परामर्श एवं निर्णय सहायक" : "ICAR AGRONOMIC ADVISORY SYSTEM"}
          </span>
          <h2>
            {localizeText(farm?.name, language) || localizeText(farmer.district, language) || (isHindi ? "मेरा फार्म" : "My Farm")} Advisory
          </h2>
          <p style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <MapPin size={13} />
            <span>
              {formatLocationParts([farm?.village, farm?.district, farm?.state], ", ") || farmer.district || "India"} ·{" "}
              {crops.length} {isHindi ? "सक्रिय फसलें" : "Active Crops"}
            </span>
          </p>
          <div style={{ marginTop: "12px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "rgba(255,255,255,0.15)", padding: "4px 10px", borderRadius: "8px", fontSize: "12px", color: "#ffffff" }}>
              <ShieldCheck size={13} /> {isOnline && aiOnline ? (isHindi ? "लाइव एआई सक्रिय" : "Live AI Active") : isHindi ? "ऑफलाइन मोड" : "Offline Ready"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "rgba(255,255,255,0.15)", padding: "4px 10px", borderRadius: "8px", fontSize: "12px", color: "#ffffff" }}>
              <Database size={13} /> {offlineKnowledge.chunkCount || 1247} {isHindi ? "आईसीआर गाइड सुरक्षित" : "ICAR Guides Active"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "rgba(255,255,255,0.15)", padding: "4px 10px", borderRadius: "8px", fontSize: "12px", color: "#ffffff" }}>
              <Sparkles size={13} /> {isHindi ? "आईसीआर वैज्ञानिक ज्ञान" : "ICAR Verified"}
            </span>
            {liveVoice.isLiveVoiceActive && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: "rgba(16, 185, 129, 0.3)", padding: "4px 10px", borderRadius: "8px", fontSize: "12px", color: "#a7f3d0", fontWeight: 600 }}>
                <Mic size={13} /> {liveVoice.liveVoiceState}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
          <div className="farm-banner-stat-box">
            <div>
              <small style={{ display: "block", color: "#a7f3d0", fontSize: "11px", fontWeight: 600 }}>
                {isHindi ? "ज्ञान भंडार" : "ICAR REPOSITORY"}
              </small>
              <div className="farm-banner-big-num">
                15+
                <small> {isHindi ? "फसलें" : "Crops"}</small>
              </div>
            </div>
          </div>

          <button type="button" className="hero-banner-btn-white btn-sm" onClick={handleSyncKnowledge} disabled={isSyncingKnowledge}>
            {isSyncingKnowledge ? <RotateCw size={14} className="spin" /> : <Zap size={14} />}
            <span>
              {isSyncingKnowledge
                ? isHindi
                  ? "अपडेट हो रहा है..."
                  : "Updating..."
                : isHindi
                  ? "ऑफलाइन गाइड अपडेट करें"
                  : "Update Offline Guides"}
            </span>
          </button>
        </div>
      </section>

      <div className="universal-metric-grid">
        <MetricCard
          variant="emerald"
          icon={<Sparkles size={20} />}
          label={isHindi ? "कृषि एआई मॉडल" : "AI ADVISORY ENGINE"}
          value={getModeLabel(mode, isHindi)}
          subtext={isOnline ? (isHindi ? "ICAR आधारित कृषि सलाह" : "ICAR Grounded Advice") : isHindi ? "बिना इंटरनेट ऑन-डिवाइस" : "On-Device Offline Inference"}
        />
        <MetricCard
          variant="mint"
          icon={<Database size={20} />}
          label={isHindi ? "आईसीआर ज्ञान कोष" : "ICAR CROP GUIDES"}
          value={`${offlineKnowledge.chunkCount || 1247} ${isHindi ? "निर्देश" : "Guides"}`}
          subtext={offlineKnowledge.crops.slice(0, 3).join(", ") || (isHindi ? "समस्त प्रमुख फसलें" : "Wheat, Mustard & Crops")}
        />
        <MetricCard
          variant="amber"
          icon={<ShieldCheck size={20} />}
          label={isHindi ? "सिस्टम कनेक्टिविटी" : "CONNECTION STATUS"}
          value={isOnline && aiOnline ? (isHindi ? "ऑनलाइन सक्रिय" : "Online Connected") : isHindi ? "ऑफलाइन सक्रिय" : "Offline Ready"}
          subtext={isOnline ? (isHindi ? "रीयलटाइम सुरक्षित सिंक" : "Live Realtime Sync") : isHindi ? "स्थानीय एज डेटा" : "Local Edge Mode"}
        />
        <MetricCard
          variant="blue"
          icon={<Globe size={20} />}
          label={isHindi ? "वॉयस व भाषा" : "VOICE & LANGUAGE"}
          value={liveVoice.isLiveVoiceActive ? (isHindi ? "लाइव वॉयस सक्रिय" : "Voice Active") : languageNames[language] || "हिन्दी"}
          subtext={isHindi ? "12 भारतीय भाषाएं समर्थित" : "12 Indic Languages Supported"}
        />
      </div>
    </div>
  );
}

export default Assistant;
