import type { CSSProperties } from "react";
import {
  User,
  ShieldCheck,
  Globe,
  Zap,
  RefreshCw,
  Edit,
  MapPin,
  Wheat,
  Phone,
  LogOut,
  PhoneCall,
  Activity,
  Info,
  ArrowRight,
  Check,
  X,
  ChevronRight,
} from "lucide-react";
import { UserButton } from "@clerk/clerk-react";
import { PageHeader, MetricCard } from "../components/CommonUI";
import { isClerkEnabled } from "../auth/authContext";
import type { FarmerProfile } from "../auth/types";
import { languageNames, type LanguageCode, useLanguage } from "../i18n";
import type { Page } from "../types";
import { formatLocationParts, toTitleCase } from "../utils/format";

export interface SettingsPageProps {
  farmer: FarmerProfile;
  onOpenAuthModal: () => void;
  onLogout: () => void;
  onNavigate?: (page: Page) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  aiOnline: boolean;
  apiOnline: boolean;
  speechOnline: boolean;
  t: ReturnType<typeof useLanguage>["t"];
}

const HERO_BADGE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  background: "rgba(255,255,255,0.15)",
  padding: "4px 10px",
  borderRadius: "8px",
  fontSize: "12px",
  color: "#ffffff",
};

export function SettingsPage({
  farmer,
  onOpenAuthModal,
  onLogout,
  onNavigate,
  language,
  setLanguage,
  aiOnline,
  apiOnline,
  speechOnline,
  t,
}: SettingsPageProps) {
  const isHindi = language === "hi";

  const overviewCards = [
    {
      variant: "emerald" as const,
      icon: <ShieldCheck size={20} />,
      label: isHindi ? "खाता सुरक्षा" : "ACCOUNT SECURITY",
      value: isHindi ? "पिन प्रमाणित" : "PIN Protected",
      subtext: isHindi ? "एन्क्रिप्टेड सुरक्षित लॉगिन" : "Encrypted Credential Security",
    },
    {
      variant: "mint" as const,
      icon: <Globe size={20} />,
      label: isHindi ? "प्राथमिक भाषा" : "LANGUAGE PREFERENCE",
      value: languageNames[language] || language,
      subtext: isHindi ? "बहुभाषी अनुवाद सक्रिय" : "Indic Language Engine",
    },
    {
      variant: "amber" as const,
      icon: <Zap size={20} />,
      label: isHindi ? "कृषि एआई स्थिति" : "AGRONOMY INTELLIGENCE",
      value: aiOnline ? (isHindi ? "लाइव कनेक्टेड" : "Live Active") : isHindi ? "ऑफलाइन सक्रिय" : "Offline Ready",
      subtext: isHindi ? "आईसीआर ज्ञान कोष प्रमाणित" : "ICAR Agronomy Verified",
    },
    {
      variant: "blue" as const,
      icon: <RefreshCw size={20} />,
      label: isHindi ? "डेटा सिंक स्थिति" : "DATA SYNCHRONIZATION",
      value: apiOnline ? (isHindi ? "क्लाउड सुरक्षित" : "Cloud Synced") : isHindi ? "स्थानीय सुरक्षित" : "Local Storage",
      subtext: isHindi ? "स्वचालित बैकअप एवं ऑफलाइन मोड" : "Automatic Cloud Backup",
    },
  ];

  const serviceStatuses = [
    { label: isHindi ? "क्लाउड डेटा सिंक" : "Cloud Sync", online: apiOnline },
    { label: isHindi ? "आईसीआर कृषि ज्ञान" : "ICAR Agronomy", online: aiOnline },
    { label: isHindi ? "एआई मॉडल इंजन" : "AI Engine", online: aiOnline },
    { label: isHindi ? "ध्वनि सहायक" : "Voice Gateway", online: speechOnline },
  ];

  return (
    <div className="ref-profile-page universal-page-layout">
      <PageHeader
        title={t.settings || "Profile & Settings"}
        subtitle={t.settingsSubtitle || "Farmer identity, system telemetry, and language preferences"}
        icon={<User size={22} />}
        eyebrow="FARMER PROFILE & CONFIGURATION"
      />

      <section className="farm-banner-modern">
        <div className="farm-banner-meta">
          <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: "1px", color: "#6ee7b7", textTransform: "uppercase" }}>
            {isHindi ? "किसान पहचान एवं विन्यास" : "FARMER IDENTITY & PREFERENCES"}
          </span>
          <h2>{farmer.name || (isHindi ? "किसान साथी" : "Farmer Profile")}</h2>
          <p style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <MapPin size={13} />
            <span>{formatLocationParts([farmer.village, farmer.state]) || (isHindi ? "भारत" : "India")}</span>
            <span>·</span>
            <Wheat size={13} />
            <span>
              {farmer.primaryCrop || (isHindi ? "फसल दर्ज नहीं" : "Mixed Crops")} ({farmer.landAreaAcres || 0} {t.acresUnit || "Acres"})
            </span>
          </p>
          <div style={{ marginTop: "12px", display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
            {isClerkEnabled && <UserButton />}
            <span style={HERO_BADGE_STYLE}>
              <Phone size={13} /> {farmer.phone || "Account Linked"}
            </span>
            <span style={HERO_BADGE_STYLE}>
              <ShieldCheck size={13} /> {isClerkEnabled ? "Clerk Secured" : isHindi ? "4-अंकीय सुरक्षित पिन" : "4-Digit PIN Secured"}
            </span>
            <span style={HERO_BADGE_STYLE}>
              <Globe size={13} /> {languageNames[language]}
            </span>
          </div>
        </div>

        <div className="farm-banner-stat-box">
          <small style={{ color: "#a7f3d0", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
            {isHindi ? "कुल भूमि स्वामित्व" : "Total Landholding"}
          </small>
          <div style={{ fontSize: "28px", fontWeight: 900, color: "#ffffff", marginTop: "4px" }}>
            {farmer.landAreaAcres || 0} <span style={{ fontSize: "16px", fontWeight: 600 }}>{t.acresUnit || "Acres"}</span>
          </div>
          <div style={{ fontSize: "11.5px", color: "#e2e8f0", marginTop: "2px" }}>
            {isHindi ? "प्रमाणित किसान खाता" : "Verified Farmer Account"}
          </div>
          <button
            type="button"
            className="btn-sm hero-banner-btn-white"
            style={{ marginTop: "12px", width: "100%", maxWidth: "100%", justifyContent: "center" }}
            onClick={onOpenAuthModal}
          >
            <Edit size={14} />
            <span>{t.editProfile || "Edit Profile"}</span>
          </button>
        </div>
      </section>

      <div className="universal-metric-grid">
        {overviewCards.map((c, idx) => (
          <MetricCard key={idx} variant={c.variant} icon={c.icon} label={c.label} value={c.value} subtext={c.subtext} />
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: "20px", alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <section className="ref-user-profile-card" style={{ width: "100%", boxSizing: "border-box" }}>
            <div className="ref-profile-avatar-box">
              <User size={28} style={{ color: "#059669" }} />
            </div>
            <div className="ref-profile-user-info">
              <h3>{farmer.name || (isHindi ? "किसान साथी" : "Farmer")}</h3>
              <p>
                {farmer.phone ? `${farmer.phone} · ` : ""}
                {formatLocationParts([farmer.village, farmer.state]) || (isHindi ? "भारत" : "India")}
              </p>
              <span className="ref-profile-farm-badge" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <Wheat size={12} /> {farmer.primaryCrop || (isHindi ? "फसल नहीं जोड़ी" : "No crop added")} · {farmer.landAreaAcres || 0}{" "}
                {t.acresUnit || "Acres"}
              </span>
            </div>
            <button
              type="button"
              className="ref-edit-profile-btn"
              onClick={onOpenAuthModal}
              title={t.editProfile || "Edit Profile"}
              style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
            >
              <Edit size={13} />
              <span>{t.editProfile || "Edit Profile"}</span>
            </button>
          </section>

          <div
            onClick={() => onNavigate?.("farm")}
            style={{
              background: "#ffffff",
              border: "1px solid var(--card-border)",
              borderRadius: "14px",
              padding: "16px 18px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              cursor: "pointer",
              boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
              transition: "transform 0.15s ease",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <Wheat size={22} style={{ color: "#059669" }} />
              <div>
                <strong style={{ fontSize: "14px", color: "var(--text-primary)", display: "block" }}>{t.myFarm || "My Farm"}</strong>
                <small style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                  {farmer.landAreaAcres} {t.acresUnit || "Acres"} · {toTitleCase(farmer.state) || "Active Holdings"}
                </small>
              </div>
            </div>
            <ArrowRight size={18} style={{ color: "var(--text-muted)" }} />
          </div>

          <button
            className="ref-logout-btn"
            onClick={onLogout}
            type="button"
            style={{
              background: "#fef2f2",
              color: "#dc2626",
              border: "1px solid #fecaca",
              borderRadius: "12px",
              padding: "12px 18px",
              fontWeight: 750,
              fontSize: "14px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            <LogOut size={16} />
            <span>{t.logoutConfirm || "Log Out"}</span>
          </button>
        </div>

        <section className="panel ref-settings-menu" style={{ width: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div className="ref-menu-item" style={{ padding: "14px 16px" }}>
            <div className="ref-menu-left">
              <span className="ref-menu-icon">
                <Globe size={18} style={{ color: "#059669" }} />
              </span>
              <div>
                <strong>
                  {t.language || "Language"} ({languageNames[language]})
                </strong>
                <small>English, हिन्दी, বাংলা, असमीया, भोजपुरी...</small>
              </div>
            </div>
            <select className="ref-lang-select" value={language} onChange={(e) => setLanguage(e.target.value as LanguageCode)}>
              {Object.entries(languageNames).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div
            className="ref-menu-item"
            onClick={() => {
              window.open("tel:18001801551");
            }}
            style={{ padding: "14px 16px" }}
          >
            <div className="ref-menu-left">
              <span className="ref-menu-icon">
                <PhoneCall size={18} style={{ color: "#0284c7" }} />
              </span>
              <div>
                <strong>Kisan Call Centre (ICAR Toll-Free)</strong>
                <small>1800-180-1551 (6:00 AM - 10:00 PM)</small>
              </div>
            </div>
            <ChevronRight size={16} className="ref-chevron" />
          </div>

          <div className="ref-menu-item" style={{ padding: "14px 16px", cursor: "default" }}>
            <div className="ref-menu-left">
              <span className="ref-menu-icon">
                <Activity size={18} style={{ color: "#d97706" }} />
              </span>
              <div>
                <strong>{isHindi ? "सिस्टम सेवाएं एवं कनेक्टिविटी" : "System Services & Connectivity"}</strong>
                <div style={{ display: "flex", gap: "8px", marginTop: "4px", flexWrap: "wrap" }}>
                  {serviceStatuses.map((svc, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: "11px",
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: svc.online ? "#dcfce7" : "#fee2e2",
                        color: svc.online ? "#15803d" : "#b91c1c",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        fontWeight: 600,
                      }}
                    >
                      {svc.label} {svc.online ? <Check size={11} /> : <X size={11} />}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="ref-menu-item" style={{ padding: "14px 16px", cursor: "default" }}>
            <div className="ref-menu-left">
              <span className="ref-menu-icon">
                <Info size={18} style={{ color: "#64748b" }} />
              </span>
              <div>
                <strong>{t.appName || "Farm AI"} Assistant</strong>
                <small>Version 4.0 · Production Grade AI Architecture</small>
              </div>
            </div>
            <ChevronRight size={16} className="ref-chevron" />
          </div>
        </section>
      </div>
    </div>
  );
}

export default SettingsPage;
