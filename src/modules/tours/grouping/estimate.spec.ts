import { describe, expect, it } from 'vitest';
import {
  estimateTour,
  PICKUP_MINUTES,
  STOP_MINUTES,
  travelMinutes,
  URBAN_SPEED_KMH,
} from './estimate.js';

const ORIGIN = { latitude: 0, longitude: 0 };

describe('estimate', () => {
  it('5 km à 20 km/h : 15 minutes de trajet', () => {
    expect(travelMinutes(5_000)).toBe(15);
    expect(URBAN_SPEED_KMH).toBe(20);
  });

  it('une tournée vide se réduit à la collecte', () => {
    expect(estimateTour(ORIGIN, [])).toEqual({
      distanceMeters: 0,
      durationMinutes: PICKUP_MINUTES,
    });
  });

  it('deux arrêts alignés au nord : distances et durée attendues', () => {
    // Deux arrêts à 0,01° et 0,02° de latitude : ≈ 1557 m routiers par tronçon.
    const stops = [
      { latitude: 0.01, longitude: 0 },
      { latitude: 0.02, longitude: 0 },
    ];
    const metrics = estimateTour(ORIGIN, stops);
    expect(metrics.distanceMeters).toBe(3114);
    // 10 (collecte) + 2 × (4,67 de trajet + 10 par arrêt) = 39 min.
    expect(metrics.durationMinutes).toBe(
      Math.round(PICKUP_MINUTES + 2 * (travelMinutes(1557) + STOP_MINUTES)),
    );
    expect(metrics.durationMinutes).toBe(39);
  });
});