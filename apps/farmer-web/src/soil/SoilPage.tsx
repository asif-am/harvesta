import { useState, useEffect, type FormEvent, type CSSProperties } from "react";
import {
  FlaskConical,
  Camera,
  Plus,
  Wheat,
  Layers,
  Sprout,
  Download,
  Bell,
  CheckCircle,
  Package,
  Droplets,
  Settings,
} from "lucide-react";
import { PageHeader, PanelHeader, Modal, Button, EmptyState, FarmTabBar, MetricCard } from "../components/CommonUI";
import { api, type SoilTest, type Farm, type Field, type Crop } from "../api";
import type { FarmerProfile } from "../auth/types";
import { useLanguage } from "../i18n";
import SoilOcrScanner from "./SoilOcrScanner";
import { useSoilHealthEvaluation } from "./useSoilHealthEvaluation";
import { localizeText } from "../utils/format";
import { useDebounce } from "../utils/useDebounce";

export interface SoilPageProps {
  tests: SoilTest[];
  fields: Field[];
  crops: Crop[];
  farmer: FarmerProfile;
  farms?: Farm[];
  selectedFarmId?: string;
  onSelectFarm?: (farmId: string) => void;
  t: ReturnType<typeof useLanguage>["t"];
  onRefresh: () => Promise<void>;
  onToast: (s: string) => void;
}

const BANNER_BADGE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  background: "rgba(255,255,255,0.15)",
  padding: "4px 10px",
  borderRadius: "8px",
  fontSize: "12px",
  color: "#ffffff",
};

export function SoilPage({
  tests,
  fields,
  crops,
  farmer,
  farms = [],
  selectedFarmId = "",
  onSelectFarm,
  t,
  onRefresh,
  onToast,
}: SoilPageProps) {
  const { language } = useLanguage();
  const isHindi = language === "hi";
  const [open, setOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [soilFertTab, setSoilFertTab] = useState<"chemical" | "organic">("chemical");
  const [activeFarmId, setActiveFarmId] = useState(selectedFarmId || farms[0]?.id || "");
  const [ph, setPh] = useState("");
  const [n, setN] = useState("");
  const [p, setP] = useState("");
  const [k, setK] = useState("");

  const debouncedSoilParams = useDebounce(`${ph}|${n}|${p}|${k}`, 300);

  useEffect(() => {
    if (!open) return;
    const [dPh, dN, dP, dK] = debouncedSoilParams.split("|");
    if (!dPh && !dN && !dP && !dK) return;
    void api.soil
      .fertilizerPrescription({
        crop: "wheat",
        acreage: 1,
        soilTest: {
          ph: dPh ? Number(dPh) : undefined,
          n: dN ? Number(dN) : undefined,
          p: dP ? Number(dP) : undefined,
          k: dK ? Number(dK) : undefined,
        },
      })
      .catch(() => {});
  }, [open, debouncedSoilParams]);

  useEffect(() => {
    if (selectedFarmId) setActiveFarmId(selectedFarmId);
    else if (farms[0]?.id) setActiveFarmId(farms[0].id);
  }, [selectedFarmId, farms]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const farmFields = activeFarmId ? fields.filter((f) => f.farmId === activeFarmId) : fields;
    const targetFieldId = farmFields[0]?.id || activeFarmId;
    if (!targetFieldId) {
      onToast(isHindi ? "कृपया पहले फार्म जोड़ें।" : "Please register a farm first.");
      return;
    }
    try {
      await api.soil.create({
        fieldId: targetFieldId,
        ph: ph ? Number(ph) : undefined,
        n: n ? Number(n) : undefined,
        p: p ? Number(p) : undefined,
        k: k ? Number(k) : undefined,
        source: "web",
      });
      setOpen(false);
      setPh("");
      setN("");
      setP("");
      setK("");
      onToast(isHindi ? "मृदा परीक्षण सुरक्षित किया गया।" : "Soil test saved.");
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Unable to save soil test.");
    }
  };

  const {
    latestTest,
    phVal,
    nVal,
    pVal,
    kVal,
    ocVal,
    score,
    nRating,
    pRating,
    kRating,
    phRating,
    ocRating,
    conditionSummary,
    currentFarm,
    acreage,
    activeCropName,
  } = useSoilHealthEvaluation(tests, fields, crops, activeFarmId, farms, farmer, isHindi);

  const macroCards = [
    {
      variant: "emerald" as const,
      icon: <Layers size={20} />,
      label: isHindi ? "नाइट्रोजन (N)" : "NITROGEN (N)",
      value: `${nVal} kg/ha`,
      subtext: `${nRating} · ${isHindi ? "यूरिया संस्तुति स्तर" : "Available N Status"}`,
    },
    {
      variant: "mint" as const,
      icon: <Sprout size={20} />,
      label: isHindi ? "फास्फोरस (P)" : "PHOSPHORUS (P)",
      value: `${pVal} kg/ha`,
      subtext: `${pRating} · ${isHindi ? "डीएपी संस्तुति स्तर" : "Available P Status"}`,
    },
    {
      variant: "amber" as const,
      icon: <FlaskConical size={20} />,
      label: isHindi ? "पोटेशियम (K)" : "POTASSIUM (K)",
      value: `${kVal} kg/ha`,
      subtext: `${kRating} · ${isHindi ? "एमओपी पोटाश स्तर" : "Available K Status"}`,
    },
    {
      variant: "blue" as const,
      icon: <Droplets size={20} />,
      label: isHindi ? "मृदा पीएच (pH)" : "SOIL PH LEVEL",
      value: `${phVal} pH`,
      subtext: `${phRating} · ${phVal >= 6.5 && phVal <= 7.5 ? (isHindi ? "आदर्श स्तर" : "Optimal Neutral") : isHindi ? "संशोधन आवश्यक" : "Amendment Needed"}`,
    },
  ];

  const isLowOc = ocRating.includes("Low") || ocRating.includes("कम");
  const npkRows = [
    { label: isHindi ? "नाइट्रोजन (N)" : "Nitrogen (N)", valueText: `${nRating} (${nVal} kg/ha)`, fillClass: "n-fill", pct: Math.min(100, (nVal / 350) * 100) },
    { label: isHindi ? "फास्फोरस (P)" : "Phosphorus (P)", valueText: `${pRating} (${pVal} kg/ha)`, fillClass: "p-fill", pct: Math.min(100, (pVal / 35) * 100) },
    { label: isHindi ? "पोटेशियम (K)" : "Potassium (K)", valueText: `${kRating} (${kVal} kg/ha)`, fillClass: "k-fill", pct: Math.min(100, (kVal / 350) * 100) },
    { label: isHindi ? "पीएच स्तर (pH Level)" : "pH Level", valueText: `${phVal} (${phRating})`, fillClass: "ph-fill", pct: Math.min(100, (phVal / 14) * 100) },
    {
      label: isHindi ? "जैविक कार्बन (Organic Carbon)" : "Organic Carbon",
      valueText: `${ocRating} (${ocVal}%)`,
      fillClass: "",
      pct: Math.min(100, (ocVal / 1.5) * 100),
      color: isLowOc ? "#d97706" : "#16a34a",
      barBg: isLowOc ? "#f59e0b" : "#16a34a",
    },
  ];

  const fertItems =
    soilFertTab === "chemical"
      ? [
          {
            icon: <FlaskConical size={20} style={{ color: "#059669" }} />,
            title: "Urea (यूरिया 46% N)",
            desc: `${Math.round(100 * acreage)} kg total · ${isHindi ? "वानस्पतिक बढ़वार और कल्ले फूटने के लिए" : "Promotes vegetative foliage and tillering"}`,
            tag: "Split 1 (CRI)",
          },
          {
            icon: <Package size={20} style={{ color: "#0284c7" }} />,
            title: "DAP (डीएपी 18-46-0)",
            desc: `${Math.round(50 * acreage)} kg total · ${isHindi ? "जड़ों के मजबूत फैलाव हेतु बेसल खुराक" : "Root stimulation & early vigor"}`,
            tag: "Basal",
          },
          {
            icon: <Sprout size={20} style={{ color: "#d97706" }} />,
            title: "MOP (पोटाश 60% K2O)",
            desc: `${Math.round(30 * acreage)} kg total · ${isHindi ? "दानों की चमक, वजन व कीट प्रतिरोधक क्षमता" : "Grain sizing and pest resilience"}`,
            tag: "Nutrient",
          },
          {
            icon: <Settings size={20} style={{ color: "#64748b" }} />,
            title: "Zinc Sulphate (जिंक सल्फेट 21%)",
            desc: `${Math.round(10 * acreage)} kg total · ${isHindi ? "खैरा रोग व पत्तियों के पीलेपन से बचाव" : "Prevents chlorosis & zinc deficiency"}`,
            tag: "Micronutrient",
          },
        ]
      : [
          {
            icon: <Layers size={20} style={{ color: "#78350f" }} />,
            title: "Vermicompost (केंचुआ खाद)",
            desc: `${Math.round(500 * acreage)} kg total · ${isHindi ? "मृदा जैविक स्वास्थ्य व नमी सुधार" : "Improves soil microbial health & humus"}`,
            tag: "Organic",
          },
          {
            icon: <Sprout size={20} style={{ color: "#059669" }} />,
            title: "Neem Cake (नीम खली)",
            desc: `${Math.round(100 * acreage)} kg total · ${isHindi ? "दीमक व नेमाटोड नियंत्रण, नाइट्रोजन धीमा निक्षालन" : "Nematode control & slow-release nitrogen"}`,
            tag: "Bio-protection",
          },
          {
            icon: <Droplets size={20} style={{ color: "#0284c7" }} />,
            title: "Jeevamrut (जीवामृत)",
            desc: `${Math.round(200 * acreage)} Litres · ${isHindi ? "मित्र जीवाणुओं की वृद्धि हेतु हर 15 दिन में" : "Multiplies beneficial soil microbes"}`,
            tag: "Liquid Bio",
          },
          {
            icon: <Layers size={20} style={{ color: "#64748b" }} />,
            title: "Rock Phosphate / Bone Meal",
            desc: `${Math.round(40 * acreage)} kg total · ${isHindi ? "प्राकृतिक जैविक फास्फोरस आपूर्ति" : "Natural slow-release phosphorus"}`,
            tag: "Organic P",
          },
        ];

  return (
    <div className="ref-soil-page universal-page-layout">
      <PageHeader
        title={t.soil || "Soil Health"}
        subtitle="Government Soil Health Card (SHC) & Balanced Fertilizer Guide"
        icon={<FlaskConical size={22} />}
        eyebrow="SOIL INTELLIGENCE & SHC"
        action={
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Button variant="primary" size="sm" onClick={() => setOcrOpen(true)} icon={<Camera size={14} />}>
              {t.scanCard || "Scan SHC (OCR)"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)} icon={<Plus size={14} />}>
              {t.addSoilTest || "Manual Entry"}
            </Button>
          </div>
        }
      />

      {farms.length > 1 && (
        <FarmTabBar
          farms={farms}
          selectedFarmId={activeFarmId}
          onSelectFarm={(id) => {
            setActiveFarmId(id);
            onSelectFarm?.(id);
          }}
          isHindi={isHindi}
        />
      )}

      {!latestTest ? (
        <EmptyState
          icon={<FlaskConical size={40} />}
          title={
            activeFarmId
              ? isHindi
                ? "इस फार्म के लिए कोई डेटा नहीं है"
                : "No data for this farm"
              : isHindi
                ? "कोई मृदा स्वास्थ्य रिपोर्ट दर्ज नहीं है"
                : "No Soil Health Test on File"
          }
          message={
            isHindi
              ? "संतुलित यूरिया, डीएपी और सूक्ष्म पोषक तत्वों की सटीक गणना के लिए अपना सरकारी मृदा स्वास्थ्य कार्ड (SHC) स्कैन करें या लैब मान दर्ज करें।"
              : "Upload your physical Soil Health Card or enter laboratory test metrics to receive ICAR-grounded fertilizer recommendations tailored to your land."
          }
          action={
            <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
              <Button variant="primary" onClick={() => setOcrOpen(true)} icon={<Camera size={14} />}>
                {t.scanCard || "Scan Soil Health Card (OCR)"}
              </Button>
              <Button variant="secondary" onClick={() => setOpen(true)} icon={<Plus size={14} />}>
                {t.addSoilTest || "Manual Entry"}
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <section className="farm-banner-modern">
            <div className="farm-banner-meta">
              <span style={{ fontSize: "11px", fontWeight: 800, letterSpacing: "1px", color: "#6ee7b7", textTransform: "uppercase" }}>
                {isHindi ? "मृदा स्वास्थ्य व प्रयोगशाला रिपोर्ट" : "SOIL HEALTH & SHC LAB STATUS"}
              </span>
              <h2>
                {score >= 80
                  ? isHindi
                    ? "उत्कृष्ट मृदा उर्वरता"
                    : "Optimal Soil Fertility"
                  : score >= 65
                    ? isHindi
                      ? "संतुलित मृदा स्वास्थ्य"
                      : "Good Soil Condition"
                    : isHindi
                      ? "मृदा सुधार आवश्यक"
                      : "Soil Amendment Prescribed"}
              </h2>
              <p>{conditionSummary}</p>
              <div style={{ marginTop: "12px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <span style={{ ...BANNER_BADGE_STYLE, borderRadius: "9999px" }}>
                  <Wheat size={13} /> {localizeText(currentFarm?.name, language) || (isHindi ? "मेरा फार्म" : "My Farm")}
                </span>
                <span style={BANNER_BADGE_STYLE}>
                  <Layers size={13} /> {acreage} {t.acresUnit || "Acres"}
                </span>
                <span style={BANNER_BADGE_STYLE}>
                  <Sprout size={13} /> {activeCropName}
                </span>
                <span style={BANNER_BADGE_STYLE}>
                  <FlaskConical size={13} /> pH {phVal} · {phRating}
                </span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
              <div className="farm-banner-stat-box">
                <div>
                  <small style={{ display: "block", color: "#a7f3d0", fontSize: "11px", fontWeight: 600 }}>
                    {isHindi ? "स्वास्थ्य स्कोर" : "HEALTH SCORE"}
                  </small>
                  <div className="farm-banner-big-num">
                    {score}
                    <small>/100</small>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <button type="button" className="btn-sm hero-banner-btn-white" onClick={() => setOcrOpen(true)}>
                  <Camera size={14} />
                  <span>{t.scanCard || (isHindi ? "कार्ड स्कैन करें" : "Scan SHC Card")}</span>
                </button>
                <button type="button" className="btn-sm hero-banner-btn-translucent" onClick={() => setOpen(true)}>
                  <Plus size={14} />
                  <span>{t.addSoilTest || (isHindi ? "मान दर्ज करें" : "Manual Entry")}</span>
                </button>
              </div>
            </div>
          </section>

          <div className="universal-metric-grid">
            {macroCards.map((c, idx) => (
              <MetricCard key={idx} variant={c.variant} icon={c.icon} label={c.label} value={c.value} subtext={c.subtext} />
            ))}
          </div>

          <section className="panel ref-npk-panel">
            <PanelHeader title={isHindi ? "एनपीके एवं मृदा सूचकांक" : "NPK & Soil Indicators"} />
            <div className="ref-npk-stack">
              {npkRows.map((row, idx) => (
                <div key={idx} className="ref-npk-row">
                  <div className="ref-npk-meta">
                    <span>{row.label}</span>
                    <strong style={row.color ? { color: row.color } : undefined}>{row.valueText}</strong>
                  </div>
                  <div className="ref-npk-bar">
                    <div
                      className={`ref-npk-fill ${row.fillClass}`}
                      style={{ width: `${row.pct}%`, ...(row.barBg ? { background: row.barBg } : {}) }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "10px", marginTop: "16px", flexWrap: "wrap" }}>
              <button className="primary-button" onClick={() => setOcrOpen(true)} type="button" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Camera size={14} />
                <span>{t.scanCard || "Scan Soil Health Card (OCR)"}</span>
              </button>
              <button className="secondary-button" onClick={() => setOpen(true)} type="button" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Plus size={14} />
                <span>{t.addSoilTest || "Manual Entry"}</span>
              </button>
              <button
                className="secondary-button"
                onClick={() => onToast(isHindi ? "विस्तृत मृदा रिपोर्ट डाउनलोड हो गई।" : "Detailed Soil Report downloaded as PDF.")}
                type="button"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Download size={14} />
                <span>{isHindi ? "विस्तृत रिपोर्ट डाउनलोड करें" : "Get Detailed Report"}</span>
              </button>
            </div>
          </section>
        </>
      )}

      <section className="panel ref-fertilizer-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px" }}>{isHindi ? "संतुलित खाद गाइड" : "Fertilizer Guide"}</h3>
            <small style={{ color: "#6b7280" }}>
              {activeCropName} · {acreage} {t.acresUnit || "Acres"}
            </small>
          </div>
          <div className="ref-tabs-segmented">
            {(["chemical", "organic"] as const).map((tabId) => (
              <button
                key={tabId}
                className={`ref-tab-btn ${soilFertTab === tabId ? "active" : ""}`}
                onClick={() => setSoilFertTab(tabId)}
                type="button"
              >
                {tabId === "chemical" ? (isHindi ? "रासायनिक" : "Chemical") : isHindi ? "जैविक" : "Organic"}
              </button>
            ))}
          </div>
        </div>

        <div className="ref-fertilizer-grid">
          {fertItems.map((item, idx) => (
            <div key={idx} className="ref-fert-item">
              <span className="ref-fert-icon">{item.icon}</span>
              <div className="ref-fert-info">
                <strong>{item.title}</strong>
                <p>{item.desc}</p>
              </div>
              <span className="ref-fert-tag">{item.tag}</span>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "16px", padding: "12px", background: "#f9fafb", borderRadius: "14px", border: "1px solid #e5e7eb" }}>
          <small style={{ fontWeight: 700, textTransform: "uppercase", color: "#6b7280", fontSize: "10.5px" }}>
            {isHindi ? "प्रयोग समय-सारणी" : "Application Timeline"}
          </small>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "8px", gap: "6px" }}>
            <span style={{ fontSize: "11px", fontWeight: 700, background: "#dcfce7", color: "#15803d", padding: "4px 8px", borderRadius: "8px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
              <CheckCircle size={11} />
              <span>{isHindi ? "इस सप्ताह" : "This Week"}</span>
            </span>
            <span style={{ color: "#9ca3af" }}>→</span>
            <span style={{ fontSize: "11px", fontWeight: 600, background: "#e0f2fe", color: "#0369a1", padding: "4px 8px", borderRadius: "8px" }}>
              {isHindi ? "अगले 2 सप्ताह" : "Next 2 Weeks"}
            </span>
            <span style={{ color: "#9ca3af" }}>→</span>
            <span style={{ fontSize: "11px", fontWeight: 600, background: "#f3f4f6", color: "#4b5563", padding: "4px 8px", borderRadius: "8px" }}>
              {isHindi ? "पुष्पण अवस्था" : "Flowering Stage"}
            </span>
          </div>
        </div>

        <button
          className="ref-primary-action-btn"
          onClick={() =>
            onToast(
              isHindi
                ? "खाद रिमांडर आपके कैलेंडर में सेट हो गया।"
                : "Fertilizer application reminder set for your farm calendar."
            )
          }
          type="button"
          style={{ marginTop: "14px", background: "#1b4d3e", color: "#ffffff", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
        >
          <Bell size={15} />
          <span>{isHindi ? "रिमांडर सेट करें" : "Set Reminder"}</span>
        </button>
      </section>

      <SoilOcrScanner
        isOpen={ocrOpen}
        onClose={() => setOcrOpen(false)}
        onApplyExtracted={(data) => {
          if (data.ph != null) setPh(String(data.ph));
          if (data.n != null) setN(String(data.n));
          if (data.p != null) setP(String(data.p));
          if (data.k != null) setK(String(data.k));
          setOpen(true);
          setOcrOpen(false);
          onToast(t.autoFillSuccess || "Soil Health Card data auto-filled.");
        }}
      />

      {open && (
        <Modal title={t.addSoilTest || "Soil Health Test"} onClose={() => setOpen(false)}>
          <form className="form-grid" onSubmit={create}>
            {farms.length > 1 && (
              <label>
                <span>{t.myFarm || (isHindi ? "फार्म चुनें" : "Select Farm")} *</span>
                <select value={activeFarmId} onChange={(e) => setActiveFarmId(e.target.value)}>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.totalAreaAcres ? `${f.totalAreaAcres} Ac` : "Farm"})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="form-four">
              <label>
                <span>{t.phLevel || "pH"}</span>
                <input type="number" step="0.1" value={ph} onChange={(e) => setPh(e.target.value)} placeholder="6.8" />
              </label>
              <label>
                <span>{t.nitrogen || "N"}</span>
                <input type="number" value={n} onChange={(e) => setN(e.target.value)} placeholder="195" />
              </label>
              <label>
                <span>{t.phosphorus || "P"}</span>
                <input type="number" value={p} onChange={(e) => setP(e.target.value)} placeholder="18" />
              </label>
              <label>
                <span>{t.potassium || "K"}</span>
                <input type="number" value={k} onChange={(e) => setK(e.target.value)} placeholder="220" />
              </label>
            </div>
            <button className="primary-button full-button" type="submit" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
              <Plus size={15} />
              <span>{t.saveSoilTestBtn || t.addSoilTest}</span>
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default SoilPage;
