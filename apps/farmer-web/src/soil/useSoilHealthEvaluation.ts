import { useMemo } from "react";
import type { SoilTest, Field, Crop, Farm } from "../api";
import type { FarmerProfile } from "../auth/types";

export interface SoilHealthIndicators {
  latestTest: SoilTest | null;
  phVal: number;
  nVal: number;
  pVal: number;
  kVal: number;
  ocVal: number;
  score: number;
  nRating: string;
  pRating: string;
  kRating: string;
  phRating: string;
  ocRating: string;
  conditionSummary: string;
  currentFarm: Farm | undefined;
  acreage: number;
  activeCrop: Crop | undefined;
  activeCropName: string;
}

export function useSoilHealthEvaluation(
  tests: SoilTest[],
  fields: Field[],
  crops: Crop[],
  activeFarmId: string,
  farms: Farm[],
  farmer: FarmerProfile,
  isHindi: boolean
): SoilHealthIndicators {
  return useMemo(() => {
    const farmFields = activeFarmId ? fields.filter((f) => f.farmId === activeFarmId) : fields;
    const farmFieldIds = new Set(farmFields.map((f) => f.id));
    const farmTests = activeFarmId
      ? tests.filter((t) => t.farmId === activeFarmId || farmFieldIds.has(t.fieldId))
      : tests;
    const latestTest = farmTests.length > 0 ? farmTests[0] : null;

    const phVal = latestTest?.ph ?? 7.0;
    const nVal = latestTest?.n ?? 200;
    const pVal = latestTest?.p ?? 20;
    const kVal = latestTest?.k ?? 200;
    const ocVal = latestTest?.organicCarbon ?? 0.5;

    let score = 70;
    if (phVal >= 6.5 && phVal <= 7.5) score += 10;
    else if (phVal < 6.0 || phVal > 8.0) score -= 10;
    if (nVal >= 250) score += 6;
    else if (nVal < 200) score -= 6;
    if (pVal >= 15 && pVal <= 25) score += 6;
    if (kVal >= 150 && kVal <= 250) score += 6;
    score = Math.max(35, Math.min(96, score));

    const nRating =
      nVal < 200
        ? isHindi
          ? "कम (Low)"
          : "Low"
        : nVal <= 280
        ? isHindi
          ? "मध्यम (Medium)"
          : "Medium"
        : isHindi
        ? "उच्च (High)"
        : "High";

    const pRating =
      pVal < 15
        ? isHindi
          ? "कम (Low)"
          : "Low"
        : pVal <= 25
        ? isHindi
          ? "मध्यम (Medium)"
          : "Medium"
        : isHindi
        ? "उच्च (High)"
        : "High";

    const kRating =
      kVal < 140
        ? isHindi
          ? "कम (Low)"
          : "Low"
        : kVal <= 240
        ? isHindi
          ? "मध्यम (Medium)"
          : "Medium"
        : isHindi
        ? "उच्च (High)"
        : "High";

    const phRating =
      phVal < 6.5
        ? isHindi
          ? "अम्लीय (Acidic)"
          : "Acidic"
        : phVal <= 7.5
        ? isHindi
          ? "आदर्श (Ideal)"
          : "Ideal"
        : isHindi
        ? "क्षारीय (Alkaline)"
        : "Alkaline";

    const ocRating =
      ocVal < 0.5
        ? isHindi
          ? "कम (Low)"
          : "Low"
        : ocVal <= 0.75
        ? isHindi
          ? "मध्यम (Medium)"
          : "Medium"
        : isHindi
        ? "उच्च (High)"
        : "High";

    const conditionSummary = isHindi
      ? `मृदा स्वास्थ्य स्कोर ${score}/100 है। pH ${phVal} (${phRating}) व नाइट्रोजन ${nVal} kg/ha (${nRating}) दर्ज है।`
      : `Soil health score is ${score}/100. pH is ${phVal} (${phRating}) with available Nitrogen at ${nVal} kg/ha (${nRating}).`;

    const currentFarm = activeFarmId ? farms.find((f) => f.id === activeFarmId) : farms[0];
    const acreage = currentFarm?.totalAreaAcres || farmer.landAreaAcres || 1;
    const farmCrops = activeFarmId
      ? crops.filter((c) => c.farmId === activeFarmId || farmFieldIds.has(c.fieldId))
      : crops;
    const activeCrop = farmCrops[0];
    const activeCropName = activeCrop?.name
      ? `${activeCrop.name} (${activeCrop.stage || (isHindi ? "सक्रिय चरण" : "Active Stage")})`
      : farmer.primaryCrop
      ? `${farmer.primaryCrop}`
      : isHindi
      ? "फसल आधारित"
      : "Farm Crop";

    return {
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
      activeCrop,
      activeCropName,
    };
  }, [tests, fields, crops, activeFarmId, farms, farmer, isHindi]);
}
