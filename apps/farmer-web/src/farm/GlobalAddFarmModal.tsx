import React, { useState, type FormEvent } from "react";
import { Modal, Button, Input, Select } from "../components/CommonUI";
import { Plus } from "lucide-react";
import { api, type Farm } from "../api";
import FarmLocationPicker from "../components/FarmLocationPicker";
import type { FarmerProfile } from "../auth/types";
import { useLanguage } from "../i18n";
import { DISTRICT_COORDINATES } from "../constants/districtCoordinates";

export interface GlobalAddFarmModalProps {
  onClose: () => void;
  onSuccess: (farm: Farm) => Promise<void>;
  farmer: FarmerProfile;
  t: ReturnType<typeof useLanguage>["t"];
  language: string;
}

export function GlobalAddFarmModal({
  onClose,
  onSuccess,
  farmer,
  t,
  language,
}: GlobalAddFarmModalProps) {
  const isHindi = language === "hi";

  // Resolve sensible regional default coordinates based on the farmer's registered district/state
  const districtKey = (farmer?.district || "").trim().toLowerCase();
  const districtFallback = DISTRICT_COORDINATES[districtKey];
  const initialLat = farmer?.latitude || districtFallback?.lat;
  const initialLon = farmer?.longitude || districtFallback?.lon;

  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [village, setVillage] = useState(farmer?.village || "");
  const [district, setDistrict] = useState(farmer?.district || "");
  const [state, setState] = useState(farmer?.state || "");
  const [lat, setLat] = useState<number | undefined>(initialLat);
  const [lon, setLon] = useState<number | undefined>(initialLon);
  const [primaryCrop, setPrimaryCrop] = useState(farmer?.primaryCrop || "Wheat");
  const [soilType, setSoilType] = useState("Loam / Alluvial (दोमट मिट्टी)");
  const [irrigationType, setIrrigationType] = useState("Tube Well (नलकूप / बोरवेल)");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    setErrorMsg("");
    try {
      const created = await api.farms.create({
        name: name.trim(),
        ownerId: farmer?.id || "farmer-primary",
        totalAreaAcres: area ? Number(area) : undefined,
        village: village.trim() || undefined,
        district: district.trim() || undefined,
        state: state.trim() || undefined,
        latitude: lat,
        longitude: lon,
        primaryCrop: primaryCrop.trim() || undefined,
        soilType,
        irrigationType,
      });
      await onSuccess(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to register farm.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal title={isHindi ? "नया फार्म पंजीकृत करें" : "Register Farm Land"} onClose={onClose}>
      <form className="form-grid" onSubmit={handleSubmit}>
        {errorMsg && (
          <div style={{ padding: "8px 12px", background: "#fee2e2", color: "#dc2626", borderRadius: "8px", fontSize: "12px" }}>
            {errorMsg}
          </div>
        )}
        <Input
          label={`${t.name || "Farm Name"} *`}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isHindi ? "उदा. किसान आदर्श फार्म / मुख्य खेत" : "e.g. Green Valley Farm, Home Land"}
        />

        <Input
          label={`${t.area || "Total Area"} (${t.acresUnit || "Acres"}) *`}
          type="number"
          min="0.1"
          step="0.01"
          required
          value={area}
          onChange={(e) => setArea(e.target.value)}
          placeholder="5.0"
        />

        <Select
          label={isHindi ? "मुख्य फसल (Primary Crop) *" : "Primary Crop *"}
          value={primaryCrop}
          onChange={(e) => setPrimaryCrop(e.target.value)}
          options={[
            { value: "Wheat", label: "Wheat (गेहूं)" },
            { value: "Rice (Paddy)", label: "Rice / Paddy (धान / चावल)" },
            { value: "Mustard", label: "Mustard (सरसों)" },
            { value: "Sugarcane", label: "Sugarcane (गन्ना)" },
            { value: "Cotton", label: "Cotton (कपास)" },
            { value: "Potato", label: "Potato (आलू)" },
            { value: "Maize", label: "Maize (मक्का)" },
            { value: "Tomato", label: "Tomato (टमाटर)" },
            { value: "Soybean", label: "Soybean (सोयाबीन)" },
          ]}
        />

        <div className="form-two-col">
          <Select
            label={isHindi ? "मिट्टी का प्रकार" : "Soil Type"}
            value={soilType}
            onChange={(e) => setSoilType(e.target.value)}
            options={[
              { value: "Loam / Alluvial (दोमट मिट्टी)", label: "Loam / Alluvial (दोमट)" },
              { value: "Clay / Black Soil (काली / चिकनी मिट्टी)", label: "Clay / Black (काली मिट्टी)" },
              { value: "Sandy Loam (बलुई दोमट)", label: "Sandy Loam (बलुई दोमट)" },
              { value: "Red / Laterite (लाल मिट्टी)", label: "Red / Laterite (लाल मिट्टी)" },
            ]}
          />

          <Select
            label={isHindi ? "सिंचाई साधन" : "Irrigation"}
            value={irrigationType}
            onChange={(e) => setIrrigationType(e.target.value)}
            options={[
              { value: "Tube Well (नलकूप / बोरवेल)", label: "Tube Well (नलकूप / बोरवेल)" },
              { value: "Canal (नहरी सिंचाई)", label: "Canal (नहर)" },
              { value: "Drip / Sprinkler (टपक / फव्वारा)", label: "Drip / Sprinkler (ड्रिप)" },
              { value: "Rainfed (वर्षा आधारित)", label: "Rainfed (वर्षा आधारित)" },
            ]}
          />
        </div>

        {/* Farm Location Picker (GPS + Map/Satellite + Place Search) */}
        <div style={{ marginTop: "4px" }}>
          <label style={{ display: "block", marginBottom: "6px" }}>
            <span style={{ fontWeight: 650, fontSize: "13px", color: "#1e293b" }}>
              {isHindi ? "खेत का सटीक स्थान (Location Picker)" : "Farm Location Picker"}
            </span>
            <small style={{ color: "#64748b", fontSize: "11.5px", display: "block", marginTop: "1px" }}>
              {isHindi
                ? "जीपीएस से खोजें, मानचित्र/सैटेलाइट पर पिन लगाएं या जगह सर्च करें"
                : "Detect via GPS, drop pin on interactive map/satellite, or search place"}
            </small>
          </label>

          <FarmLocationPicker
            initialLat={lat || farmer?.latitude || 23.3441}
            initialLon={lon || farmer?.longitude || 85.3096}
            initialVillage={village}
            initialDistrict={district}
            initialState={state}
            language={language}
            onLocationChange={(loc) => {
              setLat(loc.latitude);
              setLon(loc.longitude);
              setVillage(loc.village);
              setDistrict(loc.district);
              setState(loc.state);
            }}
          />
        </div>

        <Button
          variant="primary"
          fullWidth
          type="submit"
          loading={isSubmitting}
          loadingText={isHindi ? "पंजीकृत किया जा रहा है..." : "Registering..."}
          icon={<Plus size={16} />}
          style={{ marginTop: "10px" }}
        >
          {isHindi ? "फार्म सुरक्षित करें (Register Farm)" : "Register Farm"}
        </Button>
      </form>
    </Modal>
  );
}

export default GlobalAddFarmModal;
