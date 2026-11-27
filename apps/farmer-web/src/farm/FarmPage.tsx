import { useState, type FormEvent } from "react";
import { Tractor, Wheat, Plus, MapPin, Globe, Sprout, Layers, Map, Trash2, Droplets, FlaskConical } from "lucide-react";
import { PageHeader, Modal, Button, EmptyState, FarmTabBar, MetricCard } from "../components/CommonUI";
import FarmMapModal from "../components/FarmMapModal";
import FarmLocationPicker from "../components/FarmLocationPicker";
import { api, type Farm, type Field, type Crop } from "../api";
import { useFarmerAuth } from "../auth/authContext";
import { useLanguage } from "../i18n";
import type { Page } from "../types";
import { DISTRICT_COORDINATES } from "../constants/districtCoordinates";
import { formatLocationParts, localizeText } from "../utils/format";

export interface FarmPageProps {
  farm?: Farm;
  farms: Farm[];
  fields: Field[];
  crops: Crop[];
  selectedFarmId: string;
  onSelectFarm: (farmId: string) => void;
  t: ReturnType<typeof useLanguage>["t"];
  onRefresh: () => Promise<void>;
  onToast: (s: string) => void;
  onNavigate: (page: Page, query?: string) => void;
}

const PRIMARY_CROP_OPTIONS = [
  { value: "Wheat", label: "Wheat (गेहूं)" },
  { value: "Rice (Paddy)", label: "Rice / Paddy (धान / चावल)" },
  { value: "Mustard", label: "Mustard (सरसों)" },
  { value: "Sugarcane", label: "Sugarcane (गन्ना)" },
  { value: "Cotton", label: "Cotton (कपास)" },
  { value: "Potato", label: "Potato (आलू)" },
  { value: "Maize", label: "Maize (मक्का)" },
  { value: "Tomato", label: "Tomato (टमाटर)" },
  { value: "Soybean", label: "Soybean (सोयाबीन)" },
];

const SOIL_TYPE_OPTIONS = [
  { value: "Loam / Alluvial (दोमट मिट्टी)", label: "Loam / Alluvial (दोमट)" },
  { value: "Clay / Black Soil (काली / चिकनी मिट्टी)", label: "Clay / Black (काली मिट्टी)" },
  { value: "Sandy Loam (बलुई दोमट)", label: "Sandy Loam (बलुई दोमट)" },
  { value: "Red / Laterite (लाल मिट्टी)", label: "Red / Laterite (लाल मिट्टी)" },
];

const IRRIGATION_OPTIONS = [
  { value: "Tube Well (नलकूप / बोरवेल)", label: "Tube Well (नलकूप / बोरवेल)" },
  { value: "Canal (नहरी सिंचाई)", label: "Canal (नहर)" },
  { value: "Drip / Sprinkler (टपक / फव्वारा)", label: "Drip / Sprinkler (ड्रिप)" },
  { value: "Rainfed (वर्षा आधारित)", label: "Rainfed (वर्षा आधारित)" },
];

export function FarmPage({
  farm,
  farms,
  fields,
  crops,
  onSelectFarm,
  t,
  onRefresh,
  onToast,
  onNavigate,
}: FarmPageProps) {
  const { farmer } = useFarmerAuth();
  const { language } = useLanguage();
  const isHindi = language === "hi";

  const [addFarmOpen, setAddFarmOpen] = useState(false);
  const [deleteConfirmFarm, setDeleteConfirmFarm] = useState<Farm | null>(null);
  const [viewingMapFarm, setViewingMapFarm] = useState<Farm | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const districtFallback = DISTRICT_COORDINATES[(farmer?.district || "").trim().toLowerCase()];

  const [farmName, setFarmName] = useState("");
  const [farmArea, setFarmArea] = useState("");
  const [farmVillage, setFarmVillage] = useState(farmer.village || "");
  const [farmDistrict, setFarmDistrict] = useState(farmer.district || "");
  const [farmState, setFarmState] = useState(farmer.state || "");
  const [farmLat, setFarmLat] = useState<number | undefined>(farmer?.latitude || districtFallback?.lat);
  const [farmLon, setFarmLon] = useState<number | undefined>(farmer?.longitude || districtFallback?.lon);
  const [farmPrimaryCrop, setFarmPrimaryCrop] = useState(farmer.primaryCrop || "Wheat");
  const [farmSoilType, setFarmSoilType] = useState(SOIL_TYPE_OPTIONS[0].value);
  const [farmIrrigationType, setFarmIrrigationType] = useState(IRRIGATION_OPTIONS[0].value);

  const openAddFarmModal = () => {
    setFarmName("");
    setFarmArea(farmer.landAreaAcres ? String(farmer.landAreaAcres) : "");
    setFarmVillage(farmer.village || "");
    setFarmDistrict(farmer.district || "");
    setFarmState(farmer.state || "");
    setFarmLat(farmer.latitude || districtFallback?.lat);
    setFarmLon(farmer.longitude || districtFallback?.lon);
    setFarmPrimaryCrop(farmer.primaryCrop || "Wheat");
    setFarmSoilType(SOIL_TYPE_OPTIONS[0].value);
    setFarmIrrigationType(IRRIGATION_OPTIONS[0].value);
    setAddFarmOpen(true);
  };

  const selectAndPersistFarm = (farmId: string) => {
    onSelectFarm(farmId);
    localStorage.setItem("selected_farm_id", farmId);
  };

  const createFarm = async (e: FormEvent) => {
    e.preventDefault();
    if (!farmName.trim()) return;
    try {
      const created = await api.farms.create({
        name: farmName.trim(),
        ownerId: farmer?.id || "farmer-primary",
        totalAreaAcres: farmArea ? Number(farmArea) : undefined,
        village: farmVillage.trim() || undefined,
        district: farmDistrict.trim() || undefined,
        state: farmState.trim() || undefined,
        latitude: farmLat,
        longitude: farmLon,
        primaryCrop: farmPrimaryCrop.trim() || undefined,
        soilType: farmSoilType,
        irrigationType: farmIrrigationType,
      });
      setFarmName("");
      setFarmArea("");
      setAddFarmOpen(false);
      onToast(isHindi ? "फार्म व मुख्य भूखंड सफलतापूर्वक पंजीकृत किया गया!" : "Farm & primary parcel registered successfully!");
      if (created?.id) selectAndPersistFarm(created.id);
      await onRefresh();
      if (created?.id) selectAndPersistFarm(created.id);
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Unable to create farm.");
    }
  };

  const handleDeleteFarm = async () => {
    if (!deleteConfirmFarm) return;
    setIsDeleting(true);
    try {
      await api.farms.remove(deleteConfirmFarm.id);
      onToast(isHindi ? `फार्म '${deleteConfirmFarm.name}' हटा दिया गया` : `Farm '${deleteConfirmFarm.name}' deleted.`);
      setDeleteConfirmFarm(null);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Failed to delete farm.");
    } finally {
      setIsDeleting(false);
    }
  };

  const currentFarmFields = farm ? fields.filter((f) => f.farmId === farm.id) : [];
  const currentFarmCrops = farm
    ? crops.filter((c) => c.farmId === farm.id || currentFarmFields.some((f) => f.id === c.fieldId))
    : [];
  const soilShort = localizeText(currentFarmFields[0]?.soilType, language)?.split(" (")[0].trim() || (isHindi ? "दोमट" : "Loam");
  const irrigationShort =
    localizeText(currentFarmFields[0]?.irrigationType, language)?.split(" (")[0].trim() || (isHindi ? "नलकूप" : "Tube Well");

  const farmMetrics = farm
    ? [
        {
          variant: "emerald" as const,
          icon: <Layers size={20} />,
          label: isHindi ? "कुल रकबा" : "TOTAL HOLDING",
          value: (
            <>
              {farm.totalAreaAcres ?? "—"} <small style={{ fontSize: "13px" }}>{isHindi ? "एकड़" : "Acres"}</small>
            </>
          ),
          subtext: isHindi ? "पंजीकृत कृषि भूमि" : "Registered Farm Area",
        },
        {
          variant: "mint" as const,
          icon: <Sprout size={20} />,
          label: isHindi ? "सक्रिय फसलें" : "ACTIVE CROPS",
          value: `${currentFarmCrops.length} ${isHindi ? "फसलें" : "Crops"}`,
          subtext: isHindi ? "वर्तमान फसल चक्र" : "Planted This Season",
          onClick: () => onNavigate("crops"),
        },
        {
          variant: "amber" as const,
          icon: <FlaskConical size={20} />,
          label: isHindi ? "मृदा प्रकार" : "SOIL TEXTURE",
          value: soilShort,
          subtext: localizeText(currentFarmFields[0]?.soilType, language) || (isHindi ? "जलोढ़ दोमट मिट्टी" : "Alluvial Loam"),
          onClick: () => onNavigate("soil"),
        },
        {
          variant: "blue" as const,
          icon: <Globe size={20} />,
          label: isHindi ? "सिंचाई साधन" : "IRRIGATION SOURCE",
          value: irrigationShort,
          subtext:
            farm.latitude && farm.longitude
              ? `${farm.latitude.toFixed(2)}° N, ${farm.longitude.toFixed(2)}° E`
              : isHindi
                ? "नलकूप / बोरवेल"
                : "Tube Well / Canal",
        },
      ]
    : [];

  return (
    <div className="universal-page-layout">
      <PageHeader
        title={t.myFarm || "My Farm"}
        subtitle={t.farmSubtitle || "Manage farm locations, soil health & crop assignments"}
        icon={<Tractor size={22} />}
        action={
          <Button variant="primary" size="sm" onClick={openAddFarmModal} icon={<Plus size={15} />}>
            {t.addFarm || (isHindi ? "नया फार्म जोड़ें" : "Add Farm")}
          </Button>
        }
      />

      <div className="d-flex d-md-none justify-content-between align-items-center" style={{ gap: "10px" }}>
        <span style={{ fontSize: "13.5px", fontWeight: 600, color: "#435049" }}>
          {farms.length} {isHindi ? "पंजीकृत खेत" : farms.length === 1 ? "Registered Farm" : "Registered Farms"}
        </span>
        <Button variant="primary" size="sm" onClick={openAddFarmModal} icon={<Plus size={15} />}>
          {t.addFarm || (isHindi ? "नया फार्म" : "Add Farm")}
        </Button>
      </div>

      <FarmTabBar farms={farms} selectedFarmId={farm?.id} onSelectFarm={onSelectFarm} onAddFarm={openAddFarmModal} isHindi={isHindi} />

      {!farm && farms.length === 0 ? (
        <EmptyState
          icon={<Tractor size={40} />}
          title={isHindi ? "अभी तक कोई फार्म पंजीकृत नहीं है" : "No Farm Registered Yet"}
          message={
            isHindi
              ? "अपनी कृषि भूमि को पंजीकृत करें ताकि भूखंड वार मृदा परीक्षण, सिंचाई कार्यक्रम और व्यक्तिगत AI फसल सलाह प्राप्त हो सके।"
              : "Register your agricultural land to unlock plot-by-plot soil testing, smart irrigation schedules, and stage-specific crop guidance."
          }
          action={
            <Button variant="primary" onClick={openAddFarmModal} icon={<Plus size={15} />}>
              {isHindi ? "पहला फार्म जोड़ें (Register First Farm)" : "Register Your First Farm →"}
            </Button>
          }
        />
      ) : farm ? (
        <>
          <section className="farm-hero-clean">
            <div className="hero-top-row">
              <span className="hero-location-label">
                {formatLocationParts([farm.village, farm.district, farm.state], " · ", language) ||
                  (isHindi ? "स्थान दर्ज नहीं" : "Location not set")}
              </span>
              {farm.latitude && farm.longitude && (
                <span className="hero-weather-inline tabular-nums">
                  <Globe size={13} />
                  <span>
                    {farm.latitude.toFixed(2)}° N, {farm.longitude.toFixed(2)}° E
                  </span>
                </span>
              )}
            </div>

            <h2 className="hero-farm-title">{localizeText(farm.name, language)}</h2>

            <div className="hero-stat-row">
              <div className="hero-stat-cell">
                <span className="hero-stat-value tabular-nums">{farm.totalAreaAcres ?? "—"}</span>
                <span className="hero-stat-label">{t.acresUnit || (isHindi ? "एकड़" : "Acres")}</span>
              </div>
              <div className="hero-stat-cell">
                <span className="hero-stat-value tabular-nums">{currentFarmCrops.length}</span>
                <span className="hero-stat-label">{isHindi ? "सक्रिय फसलें" : "Active Crops"}</span>
              </div>
              <div className="hero-stat-cell">
                <span className="hero-stat-value" style={{ fontSize: "16px", lineHeight: 1.35 }}>
                  {soilShort}
                </span>
                <span className="hero-stat-label">{isHindi ? "मिट्टी प्रकार" : "Soil Type"}</span>
              </div>
            </div>

            <div className="hero-action-pair">
              <button type="button" className="hero-btn-solid" onClick={() => setViewingMapFarm(farm)}>
                <Map size={15} />
                <span>{isHindi ? "खेत नक्शा" : "View Map"}</span>
              </button>
              <button type="button" className="hero-btn-outline" onClick={() => onNavigate("crops")}>
                <Plus size={15} />
                <span>{isHindi ? "फसल जोड़ें" : "Plant Crop"}</span>
              </button>
            </div>
          </section>

          <div className="universal-metric-grid">
            {farmMetrics.map((m, idx) => (
              <MetricCard key={idx} variant={m.variant} icon={m.icon} label={m.label} value={m.value} subtext={m.subtext} onClick={m.onClick} />
            ))}
          </div>

          <section className="panel">
            <div className="card-header-row" style={{ marginBottom: 0, flexWrap: "wrap", gap: "10px" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", color: "#11181C", display: "flex", alignItems: "center", gap: "8px" }}>
                  <Wheat size={18} color="#0F5132" />
                  <span>{isHindi ? "खेत का विवरण एवं फसलें" : "Farm Land & Active Crops"}</span>
                </h3>
                <p style={{ margin: "2px 0 0", color: "#64748B", fontSize: "14px" }}>
                  {isHindi ? "रकबा, मृदा प्रकार व वर्तमान में उगाई गई फसलें" : "Planted crops and land configuration"}
                </p>
              </div>

              <button
                type="button"
                className="btn-sm btn-danger"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                onClick={() => setDeleteConfirmFarm(farm)}
              >
                <Trash2 size={14} />
                <span>{isHindi ? "फार्म हटाएं" : "Delete Farm"}</span>
              </button>
            </div>

            <div style={{ borderTop: "1px solid #EEF2ED", paddingTop: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <strong style={{ fontSize: "14.5px", color: "#11181C", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Sprout size={16} color="#0F5132" />
                  <span>
                    {isHindi ? "इस फार्म में बोई गई फसलें" : "Crops Planted on this Farm"} ({currentFarmCrops.length})
                  </span>
                </strong>
              </div>

              {currentFarmCrops.length === 0 ? (
                <div style={{ padding: "20px 16px", textAlign: "center", background: "#F8FAFC", borderRadius: "12px", border: "1px dashed #CBD5E1" }}>
                  <strong style={{ fontSize: "14.5px", color: "#11181C", display: "block" }}>
                    {isHindi ? "इस फार्म में अभी कोई फसल दर्ज नहीं है" : "No active crops recorded on this farm"}
                  </strong>
                  <p style={{ fontSize: "14px", color: "#435049", margin: "4px auto 14px", maxWidth: "380px" }}>
                    {isHindi
                      ? "अपनी बोई गई फसल (जैसे गेहूं, सरसों) जोड़ें ताकि अवस्था-वार सिंचाई व खाद सलाह मिल सके।"
                      : "Record your crop to receive stage-based irrigation and nutrient advisories."}
                  </p>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => onNavigate("crops")}
                    style={{ background: "#0F5132", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  >
                    <Plus size={15} />
                    <span>{isHindi ? "फसल जोड़ें" : "Add Crop Now"}</span>
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {currentFarmCrops.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => onNavigate("crops")}
                      style={{
                        borderBottom: "1px solid #EEF2ED",
                        padding: "12px 2px",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: "14.5px", color: "#11181C", display: "flex", alignItems: "center", gap: "6px" }}>
                          <Wheat size={15} color="#0F5132" />
                          <span>{localizeText(c.name, language)}</span>
                          {c.variety ? (
                            <span style={{ fontWeight: 500, color: "#64748B", fontSize: "13px" }}>({localizeText(c.variety, language)})</span>
                          ) : null}
                        </strong>
                        <small style={{ color: "#64748B", fontSize: "13px", display: "block", marginTop: "2px" }}>
                          {c.plantingDate
                            ? `${isHindi ? "बुवाई" : "Sown"}: ${new Date(c.plantingDate).toLocaleDateString()}`
                            : isHindi
                              ? "सक्रिय मौसम"
                              : "Active Season"}
                        </small>
                      </div>
                      <span
                        style={{
                          fontSize: "12px",
                          padding: "4px 10px",
                          borderRadius: "9999px",
                          background: "#DCFCE7",
                          color: "#15803D",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {c.stage || "Active"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      ) : null}

      {addFarmOpen && (
        <Modal title={isHindi ? "नया फार्म पंजीकृत करें" : "Register New Farm"} onClose={() => setAddFarmOpen(false)}>
          <form className="form-grid" onSubmit={createFarm}>
            <label>
              <span>{t.name || "Farm Name"} *</span>
              <input
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder={isHindi ? "उदा. किसान आदर्श फार्म / मुख्य खेत" : "e.g. Green Valley Farm, Home Land"}
              />
            </label>

            <label>
              <span>
                {t.area || "Total Area"} ({t.acresUnit || "Acres"}) *
              </span>
              <input type="number" min="0.1" step="0.01" required value={farmArea} onChange={(e) => setFarmArea(e.target.value)} placeholder="5.0" />
            </label>

            <label>
              <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                <Wheat size={14} />
                <span>{isHindi ? "मुख्य फसल (Primary Crop) *" : "Primary Crop *"}</span>
              </span>
              <select
                value={farmPrimaryCrop}
                onChange={(e) => setFarmPrimaryCrop(e.target.value)}
                style={{ padding: "8px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "#ffffff", fontWeight: 600 }}
              >
                {PRIMARY_CROP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="form-two-col">
              <label>
                <span style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "4px" }}>
                  <Layers size={13} />
                  <span>{isHindi ? "मिट्टी का प्रकार" : "Soil Type"}</span>
                </span>
                <select
                  value={farmSoilType}
                  onChange={(e) => setFarmSoilType(e.target.value)}
                  style={{ padding: "6px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#ffffff", fontSize: "12px" }}
                >
                  {SOIL_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "4px" }}>
                  <Droplets size={13} />
                  <span>{isHindi ? "सिंचाई साधन" : "Irrigation"}</span>
                </span>
                <select
                  value={farmIrrigationType}
                  onChange={(e) => setFarmIrrigationType(e.target.value)}
                  style={{ padding: "6px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#ffffff", fontSize: "12px" }}
                >
                  {IRRIGATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ marginTop: "4px" }}>
              <label style={{ display: "block", marginBottom: "6px" }}>
                <span style={{ fontWeight: 650, fontSize: "13px", color: "#1e293b", display: "flex", alignItems: "center", gap: "5px" }}>
                  <MapPin size={14} />
                  <span>{isHindi ? "खेत का सटीक स्थान (Location Picker)" : "Farm Location Picker"}</span>
                </span>
                <small style={{ color: "#64748b", fontSize: "11.5px", display: "block", marginTop: "1px" }}>
                  {isHindi
                    ? "जीपीएस से खोजें, मानचित्र/सैटेलाइट पर पिन लगाएं या जगह सर्च करें"
                    : "Detect via GPS, drop pin on interactive map/satellite, or search place"}
                </small>
              </label>

              <FarmLocationPicker
                initialLat={farmLat || farmer?.latitude || 23.3441}
                initialLon={farmLon || farmer?.longitude || 85.3096}
                initialVillage={farmVillage}
                initialDistrict={farmDistrict}
                initialState={farmState}
                language={language}
                onLocationChange={(loc) => {
                  setFarmLat(loc.latitude);
                  setFarmLon(loc.longitude);
                  setFarmVillage(loc.village);
                  setFarmDistrict(loc.district);
                  setFarmState(loc.state);
                }}
              />
            </div>

            <Button variant="primary" fullWidth type="submit" icon={<Plus size={15} />} style={{ marginTop: "10px" }}>
              {isHindi ? "फार्म सुरक्षित करें (Save Farm)" : "Save Farm Land"}
            </Button>
          </form>
        </Modal>
      )}

      {deleteConfirmFarm && (
        <Modal title={isHindi ? "फार्म हटाएं?" : "Delete Farm?"} onClose={() => setDeleteConfirmFarm(null)}>
          <div style={{ padding: "8px 0" }}>
            <p style={{ color: "#334155", fontSize: "14px", lineHeight: "1.5", margin: "0 0 16px" }}>
              {isHindi
                ? `क्या आप निश्चित रूप से '${deleteConfirmFarm.name}' को हटाना चाहते हैं? इसके अंतर्गत आने वाले सभी फसल रिकॉर्ड भी हटा दिए जाएंगे।`
                : `Are you sure you want to delete '${deleteConfirmFarm.name}'? All crop records linked to this farm will be permanently deleted.`}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <Button variant="outline" size="sm" onClick={() => setDeleteConfirmFarm(null)} disabled={isDeleting}>
                {isHindi ? "रद्द करें" : "Cancel"}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={handleDeleteFarm}
                loading={isDeleting}
                loadingText={isHindi ? "हटाया जा रहा है..." : "Deleting..."}
                icon={<Trash2 size={14} />}
              >
                {isHindi ? "हाँ, फार्म हटाएं" : "Delete Farm"}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {viewingMapFarm && (
        <FarmMapModal farm={viewingMapFarm} onClose={() => setViewingMapFarm(null)} language={language} onRefresh={onRefresh} />
      )}
    </div>
  );
}

export default FarmPage;
