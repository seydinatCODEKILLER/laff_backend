import type { LatLng } from './types.js';

/** Rayon terrestre moyen, en mètres. */
const EARTH_RADIUS_M = 6_371_000;

/**
 * Facteur de détour urbain : la distance routière estimée vaut la distance
 * à vol d'oiseau multipliée par 1,4 en zone dense. Valeur à calibrer avec
 * les premières tournées réelles (phase 3 : calcul d'itinéraires réel).
 */
export const DETOUR_FACTOR = 1.4;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance à vol d'oiseau entre deux points, en mètres (haversine). */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Distance routière estimée entre deux points, en mètres. */
export const roadDistanceMeters = (a: LatLng, b: LatLng) =>
  Math.round(haversineMeters(a, b) * DETOUR_FACTOR);
