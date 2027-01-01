import { roadDistanceMeters } from './geo.js';
import type { LatLng } from './types.js';

/**
 * Vitesse moyenne en ville, Dakar compris (km/h) — trafic inclus.
 * À calibrer avec les premières tournées réelles.
 */
export const URBAN_SPEED_KMH = 20;

/** Collecte de tous les colis au point de départ (minutes). */
export const PICKUP_MINUTES = 10;

/** Temps par arrêt : stationnement, appel, remise, code, espèces (minutes). */
export const STOP_MINUTES = 10;

export interface TourMetrics {
  distanceMeters: number;
  durationMinutes: number;
}

/** Durée de trajet pour une distance routière donnée, en minutes. */
export const travelMinutes = (meters: number) =>
  (meters / 1000 / URBAN_SPEED_KMH) * 60;

/**
 * Estime une tournée : collecte, trajets et arrêts. L'aller du livreur
 * jusqu'au point de collecte n'est pas connu à l'avance : il n'est pas
 * compté — la fenêtre du créneau couvre la ronde.
 */
export function estimateTour(pickup: LatLng, stops: LatLng[]): TourMetrics {
  let distance = 0;
  let minutes = PICKUP_MINUTES;
  let current = pickup;
  for (const stop of stops) {
    const leg = roadDistanceMeters(current, stop);
    distance += leg;
    minutes += travelMinutes(leg) + STOP_MINUTES;
    current = stop;
  }
  return {
    distanceMeters: distance,
    durationMinutes: Math.round(minutes),
  };
}
