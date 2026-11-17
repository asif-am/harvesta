export type SoilInput = {
  ph?: number;
  n?: number;
  p?: number;
  k?: number;
  organicCarbon?: number;
  ec?: number;
  moisture?: number;
};

export type SoilStatus = 'very_low' | 'low' | 'optimal' | 'high' | 'very_high';

export type SoilParameterResult = {
  value: number | null;
  status: SoilStatus | 'unknown';
  label: string;
  explanation: string;
};

export type SoilHealthAnalysis = {
  score: number;
  status: 'poor' | 'fair' | 'good' | 'excellent';
  summary: string;
  parameters: {
    ph: SoilParameterResult;
    nitrogen: SoilParameterResult;
    phosphorus: SoilParameterResult;
    potassium: SoilParameterResult;
    organicCarbon: SoilParameterResult;
    ec: SoilParameterResult;
    moisture: SoilParameterResult;
  };
  recommendations: string[];
};

function classify(
  value: number | undefined,
  ranges: {
    veryLow: number;
    low: number;
    optimalMin: number;
    optimalMax: number;
    high: number;
  },
): SoilStatus | 'unknown' {
  if (value == null) return 'unknown';

  if (value < ranges.veryLow) return 'very_low';
  if (value < ranges.low) return 'low';
  if (value <= ranges.optimalMax && value >= ranges.optimalMin) {
    return 'optimal';
  }
  if (value <= ranges.high) return 'high';

  return 'very_high';
}

function parameter(
  value: number | undefined,
  status: SoilStatus | 'unknown',
  label: string,
  explanation: string,
): SoilParameterResult {
  return {
    value: value ?? null,
    status,
    label,
    explanation,
  };
}

/**
 * Basic validation.
 *
 * These checks intentionally validate physical ranges only.
 * Agronomic interpretation is handled separately by analyzeSoil().
 */
export function validateSoil(input: SoilInput): string[] {
  const errors: string[] = [];

  if (input.ph != null && (input.ph < 0 || input.ph > 14)) {
    errors.push('pH must be between 0 and 14');
  }

  if (input.moisture != null && (input.moisture < 0 || input.moisture > 100)) {
    errors.push('Moisture must be between 0 and 100%');
  }

  if (input.ec != null && input.ec < 0) {
    errors.push('EC cannot be negative');
  }

  for (const [key, value] of Object.entries(input)) {
    if (
      value != null &&
      typeof value === 'number' &&
      !Number.isFinite(value)
    ) {
      errors.push(`${key} must be a finite number`);
    }

    if (
      value != null &&
      typeof value === 'number' &&
      value < 0 &&
      key !== 'ph'
    ) {
      errors.push(`${key} cannot be negative`);
    }
  }

  return [...new Set(errors)];
}

/**
 * Produces a general soil-health assessment.
 *
 * IMPORTANT:
 * N/P/K thresholds are broad screening thresholds, not a replacement
 * for a laboratory soil recommendation or state-specific fertilizer
 * recommendation.
 */
export function analyzeSoil(input: SoilInput): SoilHealthAnalysis {
  const phStatus =
    input.ph == null
      ? 'unknown'
      : input.ph < 5.5
        ? 'very_low'
        : input.ph < 6
          ? 'low'
          : input.ph <= 7.5
            ? 'optimal'
            : input.ph <= 8
              ? 'high'
              : 'very_high';

  const nitrogenStatus = classify(input.n, {
    veryLow: 140,
    low: 220,
    optimalMin: 220,
    optimalMax: 400,
    high: 560,
  });

  const phosphorusStatus = classify(input.p, {
    veryLow: 10,
    low: 25,
    optimalMin: 25,
    optimalMax: 60,
    high: 80,
  });

  const potassiumStatus = classify(input.k, {
    veryLow: 100,
    low: 180,
    optimalMin: 180,
    optimalMax: 300,
    high: 400,
  });

  const organicCarbonStatus = classify(input.organicCarbon, {
    veryLow: 0.3,
    low: 0.5,
    optimalMin: 0.5,
    optimalMax: 0.75,
    high: 1.0,
  });

  const ecStatus =
    input.ec == null
      ? 'unknown'
      : input.ec < 0.15
        ? 'very_low'
        : input.ec <= 1
          ? 'optimal'
          : input.ec <= 2
            ? 'high'
            : 'very_high';

  const moistureStatus =
    input.moisture == null
      ? 'unknown'
      : input.moisture < 15
        ? 'very_low'
        : input.moisture < 25
          ? 'low'
          : input.moisture <= 60
            ? 'optimal'
            : input.moisture <= 80
              ? 'high'
              : 'very_high';

  const parameters = {
    ph: parameter(
      input.ph,
      phStatus,
      'pH',
      getExplanation('pH', phStatus),
    ),

    nitrogen: parameter(
      input.n,
      nitrogenStatus,
      'Nitrogen',
      getExplanation('Nitrogen', nitrogenStatus),
    ),

    phosphorus: parameter(
      input.p,
      phosphorusStatus,
      'Phosphorus',
      getExplanation('Phosphorus', phosphorusStatus),
    ),

    potassium: parameter(
      input.k,
      potassiumStatus,
      'Potassium',
      getExplanation('Potassium', potassiumStatus),
    ),

    organicCarbon: parameter(
      input.organicCarbon,
      organicCarbonStatus,
      'Organic Carbon',
      getExplanation('Organic Carbon', organicCarbonStatus),
    ),

    ec: parameter(
      input.ec,
      ecStatus,
      'Electrical Conductivity',
      getExplanation('Electrical Conductivity', ecStatus),
    ),

    moisture: parameter(
      input.moisture,
      moistureStatus,
      'Soil Moisture',
      getExplanation('Soil Moisture', moistureStatus),
    ),
  };

  const scoredStatuses = [
    phStatus,
    nitrogenStatus,
    phosphorusStatus,
    potassiumStatus,
    organicCarbonStatus,
    ecStatus,
    moistureStatus,
  ].filter((status) => status !== 'unknown');

  const weights: Record<string, number> = {
    very_low: 25,
    low: 55,
    optimal: 100,
    high: 70,
    very_high: 35,
  };

  let score = 0;

  if (scoredStatuses.length) {
    score =
      scoredStatuses.reduce(
        (total, status) => total + (weights[status] ?? 50),
        0,
      ) / scoredStatuses.length;
  }

  score = Math.round(Math.max(0, Math.min(100, score)));

  const status =
    score >= 85
      ? 'excellent'
      : score >= 70
        ? 'good'
        : score >= 50
          ? 'fair'
          : 'poor';

  const recommendations: string[] = [];

  addRecommendation(
    recommendations,
    phosphorusStatus,
    'Consider a soil-test-based phosphorus management plan.',
    ['very_low', 'low'],
  );

  addRecommendation(
    recommendations,
    nitrogenStatus,
    'Review nitrogen management and split fertilizer applications according to crop stage.',
    ['very_low', 'low'],
  );

  addRecommendation(
    recommendations,
    potassiumStatus,
    'Review potassium availability before the next fertilizer application.',
    ['very_low', 'low'],
  );

  addRecommendation(
    recommendations,
    organicCarbonStatus,
    'Consider maintaining organic matter through compost, crop residues, green manure, or other suitable organic inputs.',
    ['very_low', 'low'],
  );

  addRecommendation(
    recommendations,
    phStatus,
    'Investigate soil pH management with a local agronomist or soil-testing laboratory.',
    ['very_low', 'low', 'very_high'],
  );

  addRecommendation(
    recommendations,
    ecStatus,
    'Monitor salinity and irrigation-water quality if elevated EC persists.',
    ['high', 'very_high'],
  );

  addRecommendation(
    recommendations,
    moistureStatus,
    'Review irrigation timing and soil-water retention.',
    ['very_low', 'low'],
  );

  if (!recommendations.length) {
    recommendations.push(
      'Maintain current soil-management practices and continue periodic soil testing.',
    );
  }

  return {
    score,
    status,
    summary: getSummary(status),
    parameters,
    recommendations,
  };
}

function addRecommendation(
  recommendations: string[],
  status: SoilStatus | 'unknown',
  message: string,
  applicable: SoilStatus[],
) {
  if (applicable.includes(status)) {
    recommendations.push(message);
  }
}

function getSummary(
  status: SoilHealthAnalysis['status'],
): string {
  switch (status) {
    case 'excellent':
      return 'Soil indicators are generally in a favorable range.';
    case 'good':
      return 'Soil is generally suitable for cultivation with some areas to monitor.';
    case 'fair':
      return 'Some soil indicators need attention before or during crop production.';
    case 'poor':
      return 'Several soil indicators require attention and should be evaluated before making major fertilizer decisions.';
  }
}

function getExplanation(
  parameterName: string,
  status: SoilStatus | 'unknown',
): string {
  if (status === 'unknown') {
    return `${parameterName} was not provided.`;
  }

  const descriptions: Record<string, Record<SoilStatus, string>> = {
    pH: {
      very_low: 'Soil is strongly acidic.',
      low: 'Soil is acidic and may affect nutrient availability for some crops.',
      optimal: 'pH is generally favorable for many crops.',
      high: 'Soil is moderately alkaline.',
      very_high: 'Soil is strongly alkaline and may restrict availability of some nutrients.',
    },

    Nitrogen: {
      very_low: 'Nitrogen availability may be insufficient for healthy crop growth.',
      low: 'Nitrogen may limit vegetative growth.',
      optimal: 'Nitrogen level is within the screening range.',
      high: 'Nitrogen level is relatively high; avoid unnecessary nitrogen application.',
      very_high: 'Nitrogen level is very high; avoid applying additional nitrogen without a crop-specific recommendation.',
    },

    Phosphorus: {
      very_low: 'Phosphorus may significantly limit root development and crop growth.',
      low: 'Phosphorus may need attention.',
      optimal: 'Phosphorus level is within the screening range.',
      high: 'Phosphorus is relatively high; avoid unnecessary phosphorus application.',
      very_high: 'Phosphorus is very high; additional phosphorus should generally be avoided unless specifically recommended.',
    },

    Potassium: {
      very_low: 'Potassium may be limiting crop development.',
      low: 'Potassium may need attention.',
      optimal: 'Potassium level is within the screening range.',
      high: 'Potassium is relatively high.',
      very_high: 'Potassium is very high; avoid unnecessary potassium application.',
    },

    'Organic Carbon': {
      very_low: 'Organic carbon is very low and soil organic matter management may be beneficial.',
      low: 'Organic carbon could be improved.',
      optimal: 'Organic carbon is within the screening range.',
      high: 'Organic carbon is relatively high.',
      very_high: 'Organic carbon is very high; interpret together with soil type and management history.',
    },

    'Electrical Conductivity': {
      very_low: 'EC is low.',
      low: 'EC is relatively low.',
      optimal: 'EC is within a generally low-to-normal range.',
      high: 'Elevated EC may indicate increasing salt concentration.',
      very_high: 'High EC can indicate salinity concerns.',
    },

    'Soil Moisture': {
      very_low: 'Soil may be too dry for many crops.',
      low: 'Soil moisture is relatively low.',
      optimal: 'Moisture is within the configured screening range.',
      high: 'Moisture is relatively high.',
      very_high: 'Very high moisture may indicate waterlogging or excessive irrigation.',
    },
  };

  return descriptions[parameterName]?.[status] ?? `${parameterName} requires attention.`;
}