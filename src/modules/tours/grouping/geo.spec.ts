import { describe, expect, it } from 'vitest';
import { DETOUR_FACTOR, haversineMeters, roadDistanceMeters } from './geo.js';

const ORIGIN = { latitude: 0, longitude: 0 };

describe('geo', () => {
  it('distance nulle entre deux points identiques', () => {
    expect(haversineMeters(ORIGIN, ORIGIN)).toBe(0);
  });

  it('un degré de latitude vaut environ 111,19 km', () => {
    const meters = haversineMeters(ORIGIN, { latitude: 1, longitude: 0 });
    expect(meters).toBeGreaterThan(110_000);
    expect(meters).toBeLessThan(112_500);
  });

  it('la distance est symétrique', () => {
    const a = { latitude: 14.7167, longitude: -17.4677 };
    const b = { latitude: 14.7494, longitude: -17.5125 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 6);
  });

  it('la distance routière applique le facteur de détour, arrondie au mètre', () => {
    const meters = roadDistanceMeters(ORIGIN, { latitude: 0.01, longitude: 0 });
    expect(meters).toBe(Math.round(1111.9493 * DETOUR_FACTOR));
  });
});