import {
  type MandiRate,
  type MarketLocation,
  type MarketPriceVariationFactor,
  APMC_DATABASE,
  MARKET_LOCATIONS,
  MARKET_PRICE_VARIATION_FACTORS,
  GOI_MSP_BENCHMARKS
} from './marketData.js';

export type { MandiRate, MarketLocation, MarketPriceVariationFactor };
export { APMC_DATABASE, MARKET_LOCATIONS, MARKET_PRICE_VARIATION_FACTORS, GOI_MSP_BENCHMARKS };

export const LIVE_APMC_CACHE: MandiRate[] = [...APMC_DATABASE];

export function getMarketLocations(): MarketLocation[] {
  return MARKET_LOCATIONS;
}

export function getMarketVariationFactors(): MarketPriceVariationFactor[] {
  return MARKET_PRICE_VARIATION_FACTORS;
}

export async function fetchMandiRates(params?: {
  state?: string;
  district?: string;
  category?: string;
  query?: string;
}): Promise<MandiRate[]> {
  let list = [...LIVE_APMC_CACHE];

  if (params?.category && params.category !== 'all') {
    list = list.filter((r) => r.category === params.category);
  }

  if (params?.query && params.query.trim()) {
    const q = params.query.trim().toLowerCase();
    list = list.filter(
      (r) =>
        r.commodity.toLowerCase().includes(q) ||
        r.hindiName.toLowerCase().includes(q) ||
        r.mandi.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.state.toLowerCase().includes(q) ||
        r.variety.toLowerCase().includes(q)
    );
  }

  if (params?.district && params.district.trim()) {
    const distLower = params.district.trim().toLowerCase();
    const districtMatches = list.filter((r) => r.district.toLowerCase() === distLower);
    if (districtMatches.length > 0) return districtMatches;
  }

  if (params?.state && params.state.trim() && params.state !== 'All India') {
    const stateLower = params.state.trim().toLowerCase();
    const stateMatches = list.filter((r) => r.state.toLowerCase() === stateLower);
    if (stateMatches.length > 0) return stateMatches;
  }

  return list;
}

export function enrichWithMspAndAnomaly(rate: MandiRate): MandiRate {
  const cropKey = rate.commodity.toLowerCase().trim();
  const benchmark = GOI_MSP_BENCHMARKS[cropKey];

  if (!benchmark) {
    return { ...rate, mspStatus: 'NOT_APPLICABLE' };
  }

  const msp = benchmark.mspPerQtl;
  const currentPrice = rate.modalPricePerQtl;
  const diff = currentPrice - msp;
  const diffPct = (diff / msp) * 100;

  let mspStatus: 'ABOVE_MSP' | 'BELOW_MSP' | 'NEAR_MSP' = 'NEAR_MSP';
  let procurementAdvisory: string | undefined = undefined;

  if (diff < -50) {
    mspStatus = 'BELOW_MSP';
    procurementAdvisory = `Mandi rate ₹${currentPrice}/Qtl is ₹${Math.abs(Math.round(diff))}/Qtl below official MSP (₹${msp}/Qtl). Consider selling at nearest ${benchmark.agency} procurement center.`;
  } else if (diff > 50) {
    mspStatus = 'ABOVE_MSP';
    procurementAdvisory = `Favourable market rate: Trading ₹${Math.round(diff)}/Qtl (+${diffPct.toFixed(1)}%) above official MSP (₹${msp}/Qtl).`;
  } else {
    mspStatus = 'NEAR_MSP';
    procurementAdvisory = `Trading within MSP threshold (₹${msp}/Qtl). Monitor weekly mandi arrivals.`;
  }

  return {
    ...rate,
    msp,
    mspStatus,
    mspDiff: diff,
    procurementAdvisory,
  };
}

export function ingestAgmarknetWebhook(incomingRates: Partial<MandiRate>[]): {
  success: boolean;
  upsertedCount: number;
  ingestedCount: number;
  message: string;
} {
  if (!Array.isArray(incomingRates) || incomingRates.length === 0) {
    return { success: false, upsertedCount: 0, ingestedCount: 0, message: 'Empty or invalid rates payload' };
  }

  let count = 0;
  for (const item of incomingRates) {
    if (!item.commodity || !item.mandi || !item.state) continue;

    const existingIndex = LIVE_APMC_CACHE.findIndex(
      (r) =>
        r.commodity.toLowerCase() === item.commodity!.toLowerCase() &&
        r.mandi.toLowerCase() === item.mandi!.toLowerCase() &&
        r.state.toLowerCase() === item.state!.toLowerCase()
    );

    const pricePerQtl = item.modalPricePerQtl ?? (item.modalPricePerKg ? item.modalPricePerKg * 100 : 2500);
    const enriched = enrichWithMspAndAnomaly({
      id: item.id || `m-webhook-${Date.now()}-${count}`,
      commodity: item.commodity,
      hindiName: item.hindiName || item.commodity,
      icon: item.icon || '🌾',
      category: item.category || 'cereals',
      mandi: item.mandi,
      district: item.district || 'General',
      state: item.state,
      variety: item.variety || 'FAQ / Standard',
      modalPricePerQtl: pricePerQtl,
      modalPricePerKg: item.modalPricePerKg ?? parseFloat((pricePerQtl / 100).toFixed(2)),
      minPricePerQtl: item.minPricePerQtl ?? Math.round(pricePerQtl * 0.95),
      maxPricePerQtl: item.maxPricePerQtl ?? Math.round(pricePerQtl * 1.05),
      trendPct: item.trendPct ?? 0,
      isUp: item.isUp ?? true,
      arrivalQtl: item.arrivalQtl ?? 500,
      arrivalDate: item.arrivalDate || new Date().toISOString().split('T')[0],
      source: 'Live AGMARKNET Webhook Feed',
    });

    if (existingIndex >= 0) {
      LIVE_APMC_CACHE[existingIndex] = enriched;
    } else {
      LIVE_APMC_CACHE.unshift(enriched);
    }
    count++;
  }

  return { success: true, upsertedCount: count, ingestedCount: count, message: `Successfully ingested ${count} commodity rates` };
}

export function getMarketSummary(): {
  totalMarkets: number;
  totalCommodities: number;
  totalTrackedCommodities: number;
  topGainers: MandiRate[];
  topLosers: MandiRate[];
  belowMspAlerts: MandiRate[];
  mspAlertsCount: number;
  lastUpdated: string;
} {
  const rates = LIVE_APMC_CACHE.map(enrichWithMspAndAnomaly);
  const distinctMarkets = new Set(rates.map((r) => `${r.mandi}_${r.state}`)).size;
  const distinctCommodities = new Set(rates.map((r) => r.commodity)).size;

  const sortedGainers = [...rates].sort((a, b) => b.trendPct - a.trendPct).slice(0, 3);
  const sortedLosers = [...rates].sort((a, b) => a.trendPct - b.trendPct).slice(0, 3);
  const belowMspAlerts = rates.filter((r) => r.mspStatus === 'BELOW_MSP');

  return {
    totalMarkets: distinctMarkets,
    totalCommodities: distinctCommodities,
    totalTrackedCommodities: distinctCommodities,
    topGainers: sortedGainers,
    topLosers: sortedLosers,
    belowMspAlerts,
    mspAlertsCount: belowMspAlerts.length,
    lastUpdated: new Date().toISOString(),
  };
}
