import { describe, expect, it } from 'vitest';
import { groupDeliveries } from './engine.js';
import { PARCEL_WEIGHT, VEHICLE_MAX_STOPS } from './capacity.js';
import type { GroupableDelivery } from './types.js';

const PICKUP = { latitude: 14.7167, longitude: -17.4677 };
const SLOT = 'MORNING' as const;
const VEHICLE = 'MOTORBIKE' as const;

/** 0,01° de latitude ≈ 1,1 km à vol d'oiseau ≈ 1,6 km routier. */
const delivery = (
  id: string,
  latOffset: number,
  lonOffset = 0,
  parcelSize: GroupableDelivery['parcelSize'] = 'SMALL',
  createdAtMs = 0,
): GroupableDelivery => ({
  id,
  reference: `LAF-${id}`,
  recipientName: `Destinataire ${id}`,
  dropoffAddress: `Adresse ${id}`,
  latitude: PICKUP.latitude + latOffset,
  longitude: PICKUP.longitude + lonOffset,
  parcelSize,
  createdAt: new Date(Date.UTC(2026, 11, 20, 8) + createdAtMs),
});

const group = (pool: GroupableDelivery[], options = {}) =>
  groupDeliveries(pool, { pickup: PICKUP, slot: SLOT, vehicle: VEHICLE, ...options });

describe('groupDeliveries', () => {
  it('bassin vide : aucune tournée, aucun reste', () => {
    const result = group([]);
    expect(result.tours).toEqual([]);
    expect(result.leftovers).toEqual([]);
  });

  it('une livraison seule reste dans le flux individuel (NO_GROUP)', () => {
    const result = group([delivery('a', 0.01)]);
    expect(result.tours).toEqual([]);
    expect(result.leftovers).toEqual([
      { delivery: expect.objectContaining({ id: 'a' }), reason: 'NO_GROUP' },
    ]);
  });

  it('deux livraisons proches forment une tournée de deux arrêts', () => {
    const result = group([delivery('a', 0.01), delivery('b', 0.012)]);
    expect(result.leftovers).toEqual([]);
    expect(result.tours).toHaveLength(1);

    const [tour] = result.tours;
    // La graine est la plus éloignée du point de collecte (b), puis a.
    expect(tour!.stops.map((s) => s.id)).toEqual(['b', 'a']);
    expect(tour!.stops.map((s) => s.position)).toEqual([1, 2]);
    expect(tour!.volumeUnits).toBe(2 * PARCEL_WEIGHT.SMALL);
    expect(tour!.distanceMeters).toBeGreaterThan(0);
    expect(tour!.durationMinutes).toBeLessThanOrEqual(240);
    expect(tour!.minVehicle).toBe('BICYCLE');
  });

  it('ordonne les arrêts du plus éloigné vers le plus proche du départ', () => {
    // Trois livraisons alignées au nord : la tournée part du plus loin
    // (graine) puis remonte vers le point de collecte, arrêt par arrêt.
    const result = group([
      delivery('near', 0.01),
      delivery('mid', 0.02),
      delivery('far', 0.03),
    ]);
    expect(result.tours).toHaveLength(1);
    expect(result.tours[0]!.stops.map((s) => s.id)).toEqual([
      'far',
      'mid',
      'near',
    ]);
  });

  it('découpe en plusieurs tournées quand le volume dépasse le véhicule', () => {
    // 7 grands colis : la moto porte 10 unités, soit 2 grands par tournée.
    const pool = Array.from({ length: 7 }, (_, i) =>
      delivery(`l${i}`, 0.01 + i * 0.001, 0, 'LARGE', i),
    );
    const result = group(pool);

    expect(result.tours).toHaveLength(3);
    result.tours.forEach((tour) => {
      expect(tour.volumeUnits).toBeLessThanOrEqual(10);
      expect(tour.minVehicle).toBe('MOTORBIKE');
    });
    // La 7e livraison reste seule : plus rien à grouper.
    expect(result.leftovers).toEqual([
      expect.objectContaining({ reason: 'NO_GROUP' }),
    ]);
  });

  it('respecte le plafond d’arrêts du véhicule', () => {
    const pool = Array.from({ length: 8 }, (_, i) =>
      delivery(`s${i}`, 0.01 + i * 0.001, 0, 'SMALL', i),
    );
    const result = group(pool);

    expect(result.tours).toHaveLength(2);
    expect(result.tours[0]!.stops).toHaveLength(VEHICLE_MAX_STOPS.MOTORBIKE);
    expect(result.tours[1]!.stops).toHaveLength(2);
    expect(result.leftovers).toEqual([]);
  });

  it('refuse un regroupement qui dépasserait le créneau (DURATION)', () => {
    // Deux dépôts très éloignés et opposés : chacun est réalisable seul,
    // mais la tournée combinée ne tient pas dans les 4 h du créneau.
    const far = delivery('far', 0.35); // ≈ 39 km à vol d'oiseau
    const opposite = delivery('opposite', 0, -0.35);
    const result = group([far, opposite]);

    expect(result.tours).toEqual([]);
    expect(result.leftovers).toHaveLength(2);
    expect(
      result.leftovers.some((leftover) => leftover.reason === 'DURATION'),
    ).toBe(true);
  });

  it('une fenêtre explicite plus large autorise la même tournée', () => {
    const far = delivery('far', 0.35);
    const opposite = delivery('opposite', 0, -0.35);
    const result = group([far, opposite], { maxDurationMinutes: 480 });

    expect(result.tours).toHaveLength(1);
    expect(result.tours[0]!.stops).toHaveLength(2);
  });

  it('est déterministe : même bassin, même résultat', () => {
    const pool = Array.from({ length: 6 }, (_, i) =>
      delivery(`d${i}`, 0.01 + i * 0.003, i * 0.001, i % 2 ? 'MEDIUM' : 'SMALL', i),
    );
    expect(group(pool)).toEqual(group(pool));
  });
});