import type { FertilizerPrescriptionResult, SoilTest } from "../api";

export interface CropOption {
  key: string;
  nameEn: string;
  nameHi: string;
  icon: string;
  aliases: string[];
}

export const DEFAULT_CROPS: CropOption[] = [
  { key: "wheat", nameEn: "Wheat", nameHi: "गेहूं", icon: "wheat", aliases: ["wheat", "गेहूं"] },
  { key: "rice", nameEn: "Rice (Paddy)", nameHi: "धान / चावल", icon: "sprout", aliases: ["rice", "paddy", "धान"] },
  { key: "sugarcane", nameEn: "Sugarcane", nameHi: "गन्ना", icon: "wheat", aliases: ["sugar", "गन्ना"] },
  { key: "mustard", nameEn: "Mustard", nameHi: "सरसों", icon: "sprout", aliases: ["mustard", "सरसों"] },
  { key: "cotton", nameEn: "Cotton", nameHi: "कपास", icon: "cloud", aliases: ["cotton", "कपास"] },
  { key: "potato", nameEn: "Potato", nameHi: "आलू", icon: "layers", aliases: ["potato", "आलू"] },
  { key: "maize", nameEn: "Maize", nameHi: "मक्का", icon: "wheat", aliases: ["maize", "मक्का"] },
];

export function detectCropKey(rawName?: string): string {
  const raw = (rawName || "wheat").toLowerCase();
  return DEFAULT_CROPS.find((c) => c.aliases.some((alias) => raw.includes(alias)))?.key || "wheat";
}

export function buildDefaultSchedule(
  metrics: ReturnType<typeof computeCommercialBagMetrics>,
  isHindi: boolean
) {
  const { totalDapKg, totalDapBags, totalMopKg, totalMopBags, totalUreaKg, totalZincKg } = metrics;
  const splitUrea = (ratio: number) => {
    const kg = Math.round(totalUreaKg * ratio);
    return `Urea: ${kg} kg (${Math.ceil(kg / 45)} Bags)`;
  };
  return [
    {
      stage: isHindi ? "बुवाई / बेसल अवस्था (Basal Dressing)" : "Basal Dressing (At Sowing)",
      daysAfterSowing: "0 DAS",
      fertilizers: [
        `DAP: ${totalDapKg} kg (${totalDapBags} Bags)`,
        `MOP: ${totalMopKg} kg (${totalMopBags} Bags)`,
        splitUrea(0.33),
        ...(totalZincKg > 0 ? [`Zinc Sulphate: ${totalZincKg} kg`] : []),
      ],
      instructionsEn: "Band place all DAP, all MOP, and 1/3rd Urea 4-5 cm below seed depth during final tillage/sowing.",
      instructionsHi: "बुवाई के समय समस्त डीएपी, समस्त पोटाश तथा 1/3 यूरिया बीज से 4-5 सेमी नीचे कतारों में डालें।",
    },
    {
      stage: isHindi ? "प्रथम टॉप ड्रेसिंग (कल्ले / CRI अवस्था)" : "First Top Dressing (Tillering / CRI)",
      daysAfterSowing: "21 - 25 DAS",
      fertilizers: [splitUrea(0.33)],
      instructionsEn: "Broad-cast 1/3rd Urea immediately before first irrigation or in moist soil in the evening.",
      instructionsHi: "पहली सिंचाई से ठीक पहले या शाम के समय नम खेत में 1/3 यूरिया का छिड़काव करें।",
    },
    {
      stage: isHindi ? "द्वितीय टॉप ड्रेसिंग (बाली / फूल अवस्था)" : "Second Top Dressing (Jointing / Panicle)",
      daysAfterSowing: "40 - 45 DAS",
      fertilizers: [splitUrea(0.34)],
      instructionsEn: "Broadcast final 1/3rd Urea at maximum tillering/boot stage before second irrigation.",
      instructionsHi: "कल्ले फूटने की अंतिम अवस्था पर दूसरी सिंचाई से पूर्व बची हुई 1/3 यूरिया का छिड़काव करें।",
    },
  ];
}

export interface DoseItem {
  name: string;
  bagSummary?: string;
  dose: string;
  farmTotal: string;
  icon: string;
  purpose: string;
  timing: string;
}

export interface ScheduleItem {
  stage: string;
  daysAfterSowing: string;
  fertilizers: string[];
  instructions: string;
  icon: string;
}

export function computeCommercialBagMetrics(
  prescription: FertilizerPrescriptionResult | null,
  latestSoil: SoilTest | undefined,
  acreage: number,
  selectedCrop: string
) {
  const isLowNitrogen = (latestSoil?.n != null && latestSoil.n < 280) || prescription?.soilAdjustments.nitrogenStatus === "low";
  const isAlkalineSoil = (latestSoil?.ph != null && latestSoil.ph > 7.5) || (prescription?.commercialBags.zincSulphate != null);
  const safeAcres = Math.max(0.1, acreage);

  const ureaPerAcre = isLowNitrogen ? 115 : 100;
  const totalUreaKg = prescription?.commercialBags.urea.totalKg ?? Math.round(ureaPerAcre * safeAcres);
  const totalUreaBags = prescription?.commercialBags.urea.totalBags ?? Math.ceil(totalUreaKg / 45);

  const dapPerAcre = 50;
  const totalDapKg = prescription?.commercialBags.dap.totalKg ?? Math.round(dapPerAcre * safeAcres);
  const totalDapBags = prescription?.commercialBags.dap.totalBags ?? Math.ceil(totalDapKg / 50);

  const mopPerAcre = 30;
  const totalMopKg = prescription?.commercialBags.mop.totalKg ?? Math.round(mopPerAcre * safeAcres);
  const totalMopBags = prescription?.commercialBags.mop.totalBags ?? Math.ceil(totalMopKg / 50);

  const totalZincKg = prescription?.commercialBags.zincSulphate?.totalKg ?? (isAlkalineSoil ? Math.round(10 * safeAcres) : 0);
  const totalSulfurKg = prescription?.commercialBags.sulfurOrGypsum?.totalKg ?? (selectedCrop === "mustard" ? Math.round(10 * safeAcres) : 0);

  return {
    isLowNitrogen,
    isAlkalineSoil,
    safeAcres,
    ureaPerAcre,
    totalUreaKg,
    totalUreaBags,
    dapPerAcre,
    totalDapKg,
    totalDapBags,
    mopPerAcre,
    totalMopKg,
    totalMopBags,
    totalZincKg,
    totalSulfurKg,
  };
}

export function buildChemicalDoses(
  metrics: ReturnType<typeof computeCommercialBagMetrics>,
  prescription: FertilizerPrescriptionResult | null,
  isHindi: boolean,
  acresUnit: string
): DoseItem[] {
  const {
    isLowNitrogen,
    isAlkalineSoil,
    safeAcres,
    ureaPerAcre,
    totalUreaKg,
    totalUreaBags,
    dapPerAcre,
    totalDapKg,
    totalDapBags,
    mopPerAcre,
    totalMopKg,
    totalMopBags,
    totalZincKg,
    totalSulfurKg,
  } = metrics;

  return [
    {
      name: isHindi ? "यूरिया (46% N) — नीम कोटेड" : "Urea (46% N) — Neem Coated",
      bagSummary: `${totalUreaBags} ${isHindi ? "बोरी (45 किग्रा)" : "Bags (45kg)"}`,
      dose: `${prescription?.commercialBags.urea.perAcreKg ?? ureaPerAcre} kg / ${acresUnit || "Acre"}`,
      farmTotal: `${totalUreaKg} kg (${totalUreaBags} ${isHindi ? "बोरी" : "Bags"})`,
      icon: "flask",
      purpose: isLowNitrogen
        ? (isHindi
            ? "मृदा परीक्षण में नाइट्रोजन न्यून (<280 किग्रा/हेक्टेयर): वानस्पतिक बढ़वार हेतु यूरिया +25% समायोजित।"
            : "Soil test reports low N (<280 kg/ha): +25% calibrated nitrogen boost for vigorous tillering.")
        : (isHindi
            ? "वानस्पतिक पत्ती बढ़वार, क्लोरोफिल निर्माण और कल्ले फूटने के लिए आवश्यक।"
            : "Promotes vigorous vegetative foliage, chlorophyll formation and tillering."),
      timing: isHindi
        ? "3 भागों में प्रयोग करें: 33% बेसल, 33% 21-25 दिन पर, 34% 45 दिन पर"
        : "Split into 3 doses: Basal (33%), 21 DAS (33%), 45 DAS (34%)",
    },
    {
      name: isHindi ? "डीएपी (18-46-0) — डाई अमोनियम फास्फेट" : "DAP (18-46-0) — Di-Ammonium Phosphate",
      bagSummary: `${totalDapBags} ${isHindi ? "बोरी (50 किग्रा)" : "Bags (50kg)"}`,
      dose: `${prescription?.commercialBags.dap.perAcreKg ?? dapPerAcre} kg / ${acresUnit || "Acre"}`,
      farmTotal: `${totalDapKg} kg (${totalDapBags} ${isHindi ? "बोरी" : "Bags"})`,
      icon: "target",
      purpose: isHindi
        ? "मजबूत जड़ फैलाव, प्राथमिक फास्फोरस आपूर्ति एवं प्रारंभिक वानस्पतिक पोषण हेतु।"
        : "Crucial for deep root establishment, phosphorus uptake & vigorous early growth.",
      timing: isHindi ? "बुवाई / रोपाई के समय पूरी 100% खुराक बेसल ड्रेसिंग के रूप में दें" : "Apply 100% full dose at sowing / transplanting as basal dressing",
    },
    {
      name: isHindi ? "एमओपी (म्यूरेट ऑफ पोटाश 60% K₂O)" : "MOP (Muriate of Potash 60% K₂O)",
      bagSummary: `${totalMopBags} ${isHindi ? "बोरी (50 किग्रा)" : "Bags (50kg)"}`,
      dose: `${prescription?.commercialBags.mop.perAcreKg ?? mopPerAcre} kg / ${acresUnit || "Acre"}`,
      farmTotal: `${totalMopKg} kg (${totalMopBags} ${isHindi ? "बोरी" : "Bags"})`,
      icon: "layers",
      purpose: isHindi
        ? "दाने का वजन, चमक, सूखा व पाला प्रतिरोध एवं गिरन-रोधी (लॉजिंग) क्षमता बढ़ाता है।"
        : "Enhances grain weight, test weight, disease resistance & lodging tolerance.",
      timing: isHindi ? "बुवाई के समय 100% बेसल या 50% बुवाई + 50% फूल आने पर" : "Apply 100% at sowing (or split 50% basal + 50% boot stage)",
    },
    ...(totalZincKg > 0
      ? [
          {
            name: isHindi ? "जिंक सल्फेट (21%)" : "Zinc Sulphate (21%)",
            bagSummary: `${totalZincKg} kg`,
            dose: `${Math.round(totalZincKg / safeAcres)} kg / ${acresUnit || "Acre"}`,
            farmTotal: `${totalZincKg} kg ${isHindi ? "कुल" : "Total"}`,
            icon: "shield",
            purpose: isAlkalineSoil
              ? (isHindi
                  ? "मृदा का pH क्षारीय (>7.5): जिंक की उपलब्धता बाधित होती है। खैरा रोग रोकथाम हेतु अनिवार्य।"
                  : "Soil pH is alkaline (>7.5): Zinc uptake is restricted; prevents Khaira disease and chlorosis.")
              : (isHindi ? "पत्तियों के पीलेपन व सूक्ष्म पोषक तत्व कमी को दूर करता है।" : "Corrects chlorosis and little leaf deficiency."),
            timing: isHindi ? "बुवाई से पूर्व अंतिम जुताई में 100% बेसल प्रयोग" : "Basal soil application once per season before sowing",
          },
        ]
      : []),
    ...(totalSulfurKg > 0
      ? [
          {
            name: isHindi ? "कृषि सल्फर (90% बेंटोनाइट)" : "Agricultural Sulfur (90% Bentonite)",
            bagSummary: `${totalSulfurKg} kg`,
            dose: `${Math.round(totalSulfurKg / safeAcres)} kg / ${acresUnit || "Acre"}`,
            farmTotal: `${totalSulfurKg} kg ${isHindi ? "कुल" : "Total"}`,
            icon: "sun",
            purpose: isHindi
              ? "सरसों व तिलहनी फसलों में तेल प्रतिशत बढ़ाता है एवं सफेद रतुआ से सुरक्षा प्रदान करता है।"
              : "Increases seed oil percentage in oilseeds and builds defense against white rust.",
            timing: isHindi ? "बुवाई के समय कतारों में डालें" : "Apply in furrows during final land preparation",
          },
        ]
      : []),
  ];
}

export function buildOrganicDoses(safeAcres: number, isHindi: boolean, acresUnit: string): DoseItem[] {
  return [
    {
      name: isHindi ? "वर्मीकम्पोस्ट (केंचुआ खाद)" : "Vermicompost (केंचुआ खाद)",
      dose: `500 kg / ${acresUnit || "Acre"}`,
      farmTotal: `${(500 * safeAcres).toLocaleString()} kg (~${((500 * safeAcres) / 1000).toFixed(1)} MT)`,
      icon: "sprout",
      purpose: isHindi
        ? "समृद्ध ह्यूमिक तत्व; भूमि की जलधारण क्षमता और सूक्ष्मजीवी जैव विविधता बढ़ाता है।"
        : "Rich humic content; boosts soil moisture retention and beneficial microbiome.",
      timing: isHindi ? "खेत की पहली जुताई के समय समान रूप से मिलाएं" : "Incorporate into soil during primary land preparation",
    },
    {
      name: isHindi ? "नीम खली (Neem Cake)" : "Neem Cake (नीम खली)",
      dose: `100 kg / ${acresUnit || "Acre"}`,
      farmTotal: `${Math.round(100 * safeAcres)} kg`,
      icon: "leaf",
      purpose: isHindi
        ? "प्राकृतिक सूत्रकृमि (नेमाटोड) व दीमक रोधक, यूरिया के नाइट्रोजन लीचिंग को धीमा करता है।"
        : "Natural nematode repellent, slows nitrogen leaching & protects root zone.",
      timing: isHindi ? "बुवाई से 7 दिन पूर्व खेत में बिखेरें" : "Apply in furrows 7 days before planting",
    },
    {
      name: isHindi ? "जीवामृत (Jeevamrut)" : "Jeevamrut (जीवामृत)",
      dose: `200 L / ${acresUnit || "Acre"}`,
      farmTotal: `${Math.round(200 * safeAcres)} Litres`,
      icon: "droplets",
      purpose: isHindi
        ? "देसी गाय के गोबर-गोमूत्र से तैयार देशी सूक्ष्मजीव कल्चर जो फास्फोरस को घुलनशील बनाता है।"
        : "Multiplies native mycorrhiza & rhizobacteria, solubilizing locked phosphorus.",
      timing: isHindi ? "प्रत्येक 15-20 दिन पर सिंचाई जल के साथ प्रवाहित करें" : "Apply with irrigation water every 15-20 days",
    },
    {
      name: isHindi ? "रॉक फास्फेट / जैव फास्फेट (PROM)" : "Rock Phosphate / PROM",
      dose: `40 kg / ${acresUnit || "Acre"}`,
      farmTotal: `${Math.round(40 * safeAcres)} kg`,
      icon: "package",
      purpose: isHindi
        ? "धीमी गति से अवशोषित होने वाला प्राकृतिक फास्फोरस जो जड़ों को मजबूत बनाता है।"
        : "Slow-release natural phosphorus for organic root development.",
      timing: isHindi ? "बुवाई के समय कतारों में डालें" : "Basal application during furrow opening",
    },
  ];
}
