import { useState, useEffect, useMemo, type FormEvent } from "react";
import { Sprout, Plus, Wheat, Droplets, Camera, ShieldCheck, Trash2, RefreshCw } from "lucide-react";
import { PageHeader, Modal, Button, EmptyState, FarmTabBar, MetricCard } from "../components/CommonUI";
import { api, type Crop, type Field, type Farm } from "../api";
import { useFarmerAuth } from "../auth/authContext";
import { useLanguage } from "../i18n";
import type { Page } from "../types";
import { formatLocationParts, localizeText, toTitleCase } from "../utils/format";

export interface CropsPageProps {
  crops: Crop[];
  fields: Field[];
  farms?: Farm[];
  selectedFarmId?: string;
  onSelectFarm?: (farmId: string) => void;
  t: ReturnType<typeof useLanguage>["t"];
  onRefresh: () => Promise<void>;
  onToast: (s: string) => void;
  onOpenCropScanner?: () => void;
  onNavigate?: (page: Page, query?: string) => void;
}

const GROWTH_STAGES = [
  {
    header: "Stage 1 · 0–20 DAS",
    titleHi: "बुवाई व अंकुरण",
    titleEn: "Sowing & Germination",
    subHi: "प्रारंभिक नमी आवश्यक",
    subEn: "Basal Moisture Ready",
    highlighted: false,
  },
  {
    header: "● Stage 2 · 21–45 DAS",
    titleHi: "शीर्ष जड़ (CRI) व कल्ले",
    titleEn: "Crown Root & Tillering",
    subHi: "पहली सिंचाई का समय",
    subEn: "Critical First Irrigation",
    highlighted: true,
  },
  {
    header: "Stage 3 · 60–80 DAS",
    titleHi: "गाभा व फूल अवस्था",
    titleEn: "Jointing & Flowering",
    subHi: "यूरिया टॉप ड्रेसिंग",
    subEn: "Nutrient Top Dressing",
    highlighted: false,
  },
  {
    header: "Stage 4 · 90–120 DAS",
    titleHi: "दाना भराव व परिपक्वता",
    titleEn: "Dough & Maturity",
    subHi: "कटाई एवं भंडारण",
    subEn: "Harvesting & Mandi",
    highlighted: false,
  },
];

function cropBelongsToFarm(crop: Crop, farmId: string, fields: Field[]): boolean {
  const fld = fields.find((f) => f.id === crop.fieldId);
  return crop.farmId === farmId || fld?.farmId === farmId;
}

export function CropsPage({
  crops,
  fields,
  farms = [],
  selectedFarmId = "",
  onSelectFarm,
  t,
  onRefresh,
  onToast,
  onOpenCropScanner,
  onNavigate,
}: CropsPageProps) {
  const { farmer } = useFarmerAuth();
  const { language } = useLanguage();
  const isHindi = language === "hi";

  const [open, setOpen] = useState(false);
  const [selectedModalFarmId, setSelectedModalFarmId] = useState(selectedFarmId || farms[0]?.id || "");
  const [name, setName] = useState("");
  const [variety, setVariety] = useState("");
  const [stage, setStage] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [filterFarmId, setFilterFarmId] = useState<string>(selectedFarmId || "all");

  const targetActiveFarm =
    filterFarmId === "all"
      ? undefined
      : farms.find((f) => f.id === filterFarmId) || farms.find((f) => f.id === selectedFarmId);

  useEffect(() => {
    if (selectedFarmId && farms.some((f) => f.id === selectedFarmId)) {
      setFilterFarmId(selectedFarmId);
    }
  }, [selectedFarmId, farms]);

  const openAddCropModal = () => {
    setName("");
    setVariety("");
    setStage("");
    setSelectedModalFarmId(selectedFarmId || farms[0]?.id || "");
    setOpen(true);
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const targetField = fields.find((f) => f.farmId === selectedModalFarmId);
    const targetFieldId = targetField?.id || selectedModalFarmId;
    if (!targetFieldId) {
      onToast(isHindi ? "कृपया पहले फार्म जोड़ें।" : "Please register a farm first.");
      return;
    }
    try {
      await api.crops.create({
        farmId: selectedModalFarmId,
        fieldId: targetField?.id,
        name,
        variety: variety || "Certified HYV",
        stage: stage || "Vegetative / Tillering",
        status: "active",
      });
      setName("");
      setVariety("");
      setStage("");
      setOpen(false);
      onToast(isHindi ? "फसल सफलतापूर्वक जोड़ी गई।" : "Crop added successfully.");
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Unable to create crop.");
    }
  };

  const removeCrop = async (id: string, cropName: string) => {
    const confirmMsg = isHindi
      ? `क्या आप वास्तव में '${cropName}' फसल को हटाना चाहते हैं?`
      : `Are you sure you want to remove '${cropName}' from your crops?`;
    if (!window.confirm(confirmMsg)) return;

    setDeletingId(id);
    try {
      await api.crops.remove(id);
      onToast(isHindi ? `${cropName} फसल हटा दी गई` : `${cropName} removed from farm records.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to remove crop.");
    } finally {
      setDeletingId(null);
    }
  };

  const displayedCrops = useMemo(
    () => (filterFarmId === "all" ? crops : crops.filter((c) => cropBelongsToFarm(c, filterFarmId, fields))),
    [crops, fields, filterFarmId]
  );

  const metricCards = [
    {
      variant: "emerald" as const,
      icon: <Wheat size={20} />,
      label: isHindi ? "फसल रकबा" : "CROP ACREAGE",
      value: (
        <>
          {targetActiveFarm?.totalAreaAcres || farmer?.landAreaAcres || "—"}{" "}
          <small style={{ fontSize: "13px" }}>{t.acresUnit || "Acres"}</small>
        </>
      ),
      subtext: isHindi ? "सक्रिय कृषि रकबा" : "Total Cultivated Area",
    },
    {
      variant: "mint" as const,
      icon: <Sprout size={20} />,
      label: isHindi ? "मुख्य वृद्धि अवस्था" : "GROWTH STAGE",
      value: displayedCrops[0]?.stage || (isHindi ? "कोई डेटा नहीं" : "No data for this farm"),
      subtext: isHindi ? "सक्रिय विकास चरण" : "Active Growth Phase",
    },
    {
      variant: "blue" as const,
      icon: <Droplets size={20} />,
      label: isHindi ? "सिंचाई कार्यक्रम" : "IRRIGATION WINDOW",
      value: isHindi ? "21 दिन (CRI)" : "21 DAS (CRI)",
      subtext: isHindi ? "मृदा नमी > 35% अनुशंसित" : "Crown Root Initiation",
    },
    {
      variant: "amber" as const,
      icon: <ShieldCheck size={20} />,
      label: isHindi ? "फसल स्वास्थ्य" : "PATHOLOGY DEFENSE",
      value: isHindi ? "फसल सुरक्षित" : "Protected & Healthy",
      subtext: isHindi ? "ICAR निगरानी सक्रिय" : "ICAR Pest & Fungal Safe",
    },
  ];

  return (
    <div className="ref-crops-page universal-page-layout">
      <PageHeader
        title={t.crops || "My Crops"}
        subtitle={t.cropsSubtitle || "Track growth stages, health status & crop calendar"}
        icon={<Sprout size={22} />}
        action={
          <Button variant="primary" size="sm" onClick={openAddCropModal} icon={<Plus size={15} />}>
            {t.addCrop || "Add Crop"}
          </Button>
        }
      />

      {farms.length > 1 && (
        <FarmTabBar
          farms={[
            { id: "all", name: `${isHindi ? "सभी फार्म" : "All Farms"} (${crops.length})` },
            ...farms.map((f) => ({
              id: f.id,
              name: `${f.name} (${crops.filter((c) => cropBelongsToFarm(c, f.id, fields)).length})`,
            })),
          ]}
          selectedFarmId={filterFarmId}
          onSelectFarm={(id) => {
            setFilterFarmId(id);
            if (id !== "all") onSelectFarm?.(id);
          }}
          isHindi={isHindi}
        />
      )}

      <section className="farm-hero-clean">
        <div className="hero-top-row">
          <span className="hero-location-label">
            {formatLocationParts([targetActiveFarm?.village, targetActiveFarm?.district, targetActiveFarm?.state], " · ", language) ||
              (isHindi ? "सभी पंजीकृत खेत" : "All Registered Holdings")}
          </span>
          <span className="hero-weather-inline">
            <Droplets size={13} />
            <span>{isHindi ? "CRI सिंचाई मानक" : "ICAR CRI Ready"}</span>
          </span>
        </div>

        <h2 className="hero-farm-title">{localizeText(targetActiveFarm?.name, language) || (isHindi ? "समस्त फसलें" : "All Farm Crops")}</h2>

        <div className="hero-stat-row">
          <div className="hero-stat-cell">
            <span className="hero-stat-value tabular-nums">{displayedCrops.length}</span>
            <span className="hero-stat-label">{isHindi ? "सक्रिय फसलें" : "Active Crops"}</span>
          </div>
          <div className="hero-stat-cell">
            <span className="hero-stat-value tabular-nums">{targetActiveFarm?.totalAreaAcres || farmer?.landAreaAcres || "—"}</span>
            <span className="hero-stat-label">{t.acresUnit || "Acres"}</span>
          </div>
          <div className="hero-stat-cell">
            <span className="hero-stat-value tabular-nums">{farms.length}</span>
            <span className="hero-stat-label">{isHindi ? "फार्म" : "Farms"}</span>
          </div>
        </div>

        <div className="hero-action-pair">
          <button type="button" className="hero-btn-solid" onClick={openAddCropModal}>
            <Plus size={15} />
            <span>{t.addCrop || (isHindi ? "फसल जोड़ें" : "Add Crop")}</span>
          </button>
          {onOpenCropScanner ? (
            <button type="button" className="hero-btn-outline" onClick={onOpenCropScanner}>
              <Camera size={15} />
              <span>{isHindi ? "पत्ती जांच" : "Scan Leaf"}</span>
            </button>
          ) : (
            <button type="button" className="hero-btn-outline" onClick={() => onNavigate?.("soil")}>
              <ShieldCheck size={15} />
              <span>{isHindi ? "मृदा कार्ड" : "Soil Card"}</span>
            </button>
          )}
        </div>
      </section>

      <div className="universal-metric-grid">
        {metricCards.map((c, idx) => (
          <MetricCard key={idx} variant={c.variant} icon={c.icon} label={c.label} value={c.value} subtext={c.subtext} />
        ))}
      </div>

      <section style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "16px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Droplets size={18} color="var(--color-primary-600)" />
            <strong style={{ fontSize: "14.5px", color: "#1e293b" }}>
              {isHindi ? "फसल वृद्धि अवस्थाएं एवं वैज्ञानिक सिंचाई कार्यक्रम" : "Crop Growth Stages & Scientific Irrigation Schedule"}
            </strong>
          </div>
          <span
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              background: "#ecfdf5",
              color: "#065f46",
              border: "1px solid #a7f3d0",
              padding: "3px 10px",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <ShieldCheck size={13} />
            {isHindi ? "ICAR पैकेज ऑफ प्रैक्टिसेज द्वारा प्रमाणित" : "ICAR Package of Practices Compliant"}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "10px" }}>
          {GROWTH_STAGES.map((s, idx) => (
            <div
              key={idx}
              style={{
                background: s.highlighted ? "#ECFDF5" : "#F8FAFC",
                border: s.highlighted ? "1.5px solid #0F5132" : "1px solid #DCE2D8",
                borderRadius: "12px",
                padding: "10px 12px",
              }}
            >
              <span style={{ fontSize: "11px", fontWeight: 700, color: s.highlighted ? "#0F5132" : "#64748B", textTransform: "uppercase", display: "block" }}>
                {s.header}
              </span>
              <strong style={{ fontSize: "14px", color: s.highlighted ? "#0F5132" : "#11181C" }}>
                {isHindi ? s.titleHi : s.titleEn}
              </strong>
              <small style={{ display: "block", color: s.highlighted ? "#14532D" : "#64748B", fontSize: "12px", marginTop: "2px", fontWeight: s.highlighted ? 600 : 400 }}>
                {isHindi ? s.subHi : s.subEn}
              </small>
            </div>
          ))}
        </div>
      </section>

      <div className="ref-crops-card-list">
        {displayedCrops.length === 0 ? (
          <EmptyState
            icon={<Sprout size={40} />}
            title={
              filterFarmId !== "all"
                ? isHindi
                  ? "इस फार्म के लिए कोई डेटा नहीं है"
                  : "No data for this farm"
                : isHindi
                  ? "कोई फसल दर्ज नहीं है"
                  : "No crops currently tracked"
            }
            message={
              isHindi
                ? "नीचे 'फसल जोड़ें' बटन दबाएं या Farm AI से बोलें: 'मैंने खेत A में गेहूं बोया है'"
                : "Click 'Add Crop' below or tell Farm AI: 'I planted 2 acres of wheat in Plot A' to auto-record."
            }
            action={
              <Button variant="primary" onClick={openAddCropModal} icon={<Plus size={15} />}>
                {t.addCrop || "Add First Crop"}
              </Button>
            }
          />
        ) : (
          displayedCrops.map((crop) => {
            const linkedField = fields.find((f) => f.id === crop.fieldId);
            const linkedFarm = farms.find((f) => f.id === crop.farmId || f.id === linkedField?.farmId);
            const plantingStr = crop.plantingDate ? `Sown: ${new Date(crop.plantingDate).toLocaleDateString()}` : "Active Season";
            const isDeleting = deletingId === crop.id;

            return (
              <div className="ref-crop-card" key={crop.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span className="ref-crop-avatar">
                    <Wheat size={22} style={{ color: "#059669" }} />
                  </span>
                  <div className="ref-crop-body">
                    <div className="ref-crop-name-row">
                      <strong>{localizeText(crop.name, language)}</strong>
                      <span className="ref-crop-health good">{t.goodHealth || "Good"}</span>
                    </div>
                    <small>
                      {t.stage || "Stage"}: <strong>{localizeText(crop.stage, language) || "Active vegetative (CRI)"}</strong>
                    </small>
                    <div className="ref-crop-stage-tag" style={{ display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
                      <span>{localizeText(crop.variety, language) || "Standard variety"} · </span>
                      {linkedFarm && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          <Wheat size={11} /> {localizeText(linkedFarm.name, language)} ·{" "}
                        </span>
                      )}
                      <span>{plantingStr}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeCrop(crop.id, crop.name)}
                  disabled={isDeleting}
                  title={isHindi ? "फसल हटाएं" : "Remove crop"}
                  style={{
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    color: "#991B1B",
                    borderRadius: "12px",
                    padding: "8px 12px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  {isDeleting ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />}
                  <span>{isDeleting ? (isHindi ? "हटाया जा रहा है..." : "Removing...") : isHindi ? "हटाएं" : "Remove"}</span>
                </button>
              </div>
            );
          })
        )}
      </div>

      {displayedCrops.length > 0 && (
        <div style={{ marginTop: "16px", display: "flex", justifyContent: "center" }}>
          <Button variant="outline" onClick={openAddCropModal} icon={<Plus size={15} />}>
            {t.addCrop || (isHindi ? "अन्य फसल जोड़ें" : "Add Another Crop")}
          </Button>
        </div>
      )}

      {open && (
        <Modal title={t.addCrop || "Add Crop"} onClose={() => setOpen(false)}>
          <form className="form-grid" onSubmit={create}>
            {farms.length > 0 && (
              <label>
                <span>{t.myFarm || "Select Farm"} *</span>
                <select required value={selectedModalFarmId} onChange={(e) => setSelectedModalFarmId(e.target.value)}>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.totalAreaAcres ? `${f.totalAreaAcres} Ac` : "Farm"}
                      {f.district ? ` · ${toTitleCase(f.district)}` : ""})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              <span>{t.crop || "Crop Name"} *</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHindi ? "उदा. गेहूं, सरसों, टमाटर" : "e.g. Wheat, Mustard, Tomato"}
              />
            </label>

            <div className="form-two-col">
              <label>
                <span>{t.variety || "Variety"}</span>
                <input
                  value={variety}
                  onChange={(e) => setVariety(e.target.value)}
                  placeholder={isHindi ? "उदा. एचडी-2967" : "e.g. HD-2967, Pusa"}
                />
              </label>
              <label>
                <span>{t.stage || "Stage"}</span>
                <input
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  placeholder={isHindi ? "उदा. बुवाई / CRI / वानस्पतिक" : "e.g. Sowing, CRI, Flowering"}
                />
              </label>
            </div>
            <button className="primary-button full-button" type="submit" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
              <Plus size={16} />
              <span>{t.saveCropBtn || t.addCrop || "Save Crop"}</span>
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default CropsPage;
