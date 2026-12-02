export type Coordinates = [number, number]; // [longitude, latitude]

export interface BoundingBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

const EARTH_RADIUS_M = 6_371_000;

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidCoordinates(coordinates: Coordinates): boolean {
  return isValidLongitude(coordinates[0]) && isValidLatitude(coordinates[1]);
}

export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Generalises a coordinate by rounding. At precision 3, the public pin is
 * accurate to roughly 100-110 metres, which is sufficient for neighbourhood
 * discovery without revealing an exact home location.
 */
export function generaliseCoordinates(coordinates: Coordinates, precision = 3): Coordinates {
  const factor = 10 ** precision;
  return [Math.round(coordinates[0] * factor) / factor, Math.round(coordinates[1] * factor) / factor];
}

export function bboxAround(center: Coordinates, radiusMeters: number): BoundingBox {
  const [lng, lat] = center;
  const latDelta = (radiusMeters / EARTH_RADIUS_M) * (180 / Math.PI);
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const lngDelta = latDelta / Math.max(0.01, Math.abs(cosLat));
  return {
    west: Math.max(-180, lng - lngDelta),
    south: Math.max(-90, lat - latDelta),
    east: Math.min(180, lng + lngDelta),
    north: Math.min(90, lat + latDelta),
  };
}

export function pointInPolygon(point: Coordinates, polygon: Coordinates[]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const current = polygon[i];
    const previous = polygon[j];
    if (!current || !previous) continue;
    const [xi, yi] = current;
    const [xj, yj] = previous;
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function bboxAreaKm2(bbox: BoundingBox): number {
  const widthM = distanceMeters([bbox.west, bbox.south], [bbox.east, bbox.south]);
  const heightM = distanceMeters([bbox.west, bbox.south], [bbox.west, bbox.north]);
  return (widthM * heightM) / 1_000_000;
}

export function parseBbox(value: string): BoundingBox | null {
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [west, south, east, north] = parts as [number, number, number, number];
  if (!isValidLongitude(west) || !isValidLongitude(east) || !isValidLatitude(south) || !isValidLatitude(north)) {
    return null;
  }
  if (west >= east || south >= north) return null;
  return { west, south, east, north };
}

export function bboxPolygon(bbox: BoundingBox): Coordinates[] {
  return [
    [bbox.west, bbox.south],
    [bbox.east, bbox.south],
    [bbox.east, bbox.north],
    [bbox.west, bbox.north],
    [bbox.west, bbox.south],
  ];
}

export function formatDistanceBand(meters: number): string {
  if (meters < 150) return '< 150 m';
  if (meters < 500) return '150-500 m';
  if (meters < 1000) return '500 m - 1 km';
  if (meters < 3000) return '1-3 km';
  return '3 km+';
}
