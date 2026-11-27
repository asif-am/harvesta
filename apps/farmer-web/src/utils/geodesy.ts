/**
 * Geodesy & GIS Geometry Utilities for Farm Parcel & Boundary Calculations.
 * Grounded in spherical trigonometry (Haversine formula & Spherical Shoelace).
 */

/**
 * Geodesic distance between two GPS coordinates in meters (Haversine formula).
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Spherical Shoelace Formula for geodesic polygon area in square meters and acres.
 */
export function calculateGeodesicPolygonAreaAcres(points: [number, number][]): {
  areaAcres: number;
  areaSqM: number;
  perimeterMeters: number;
} {
  if (points.length < 3) return { areaAcres: 0, areaSqM: 0, perimeterMeters: 0 };

  const R = 6371000; // Earth radius in meters
  let area = 0;
  let perimeter = 0;

  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];

    // Perimeter segment
    perimeter += haversineDistanceMeters(p1[0], p1[1], p2[0], p2[1]);

    // Spherical excess area
    const p1Lat = (p1[0] * Math.PI) / 180;
    const p1Lon = (p1[1] * Math.PI) / 180;
    const p2Lat = (p2[0] * Math.PI) / 180;
    const p2Lon = (p2[1] * Math.PI) / 180;
    area += (p2Lon - p1Lon) * (2 + Math.sin(p1Lat) + Math.sin(p2Lat));
  }

  area = Math.abs((area * R * R) / 2.0);
  const areaAcres = Math.round((area / 4046.8564) * 100) / 100; // 1 acre = 4046.86 m2

  return {
    areaAcres,
    areaSqM: Math.round(area),
    perimeterMeters: Math.round(perimeter),
  };
}

/**
 * Soil Type Color Palette for map polygon strokes and fills.
 */
export function getSoilColor(soilType?: string): { stroke: string; fill: string; name: string } {
  const s = (soilType || '').toLowerCase();
  if (s.includes('clay') || s.includes('black')) {
    return { stroke: '#92400e', fill: '#d97706', name: 'Clay/Black Soil' };
  }
  if (s.includes('sand') || s.includes('red')) {
    return { stroke: '#c2410c', fill: '#ea580c', name: 'Sandy/Red Soil' };
  }
  if (s.includes('silt')) {
    return { stroke: '#1d4ed8', fill: '#3b82f6', name: 'Silt/Riverbed' };
  }
  return { stroke: '#047857', fill: '#10b981', name: 'Alluvial/Loam' };
}
