import { ParcelSize, VehicleType } from '../../../generated/prisma/client.js';

/** Poids volumique de chaque taille de colis (unités arbitraires). */
export const PARCEL_WEIGHT: Record<ParcelSize, number> = {
  SMALL: 1,
  MEDIUM: 2,
  LARGE: 4,
};

/** Capacité volumique par type de véhicule, en unités de poids de colis. */
export const VEHICLE_CAPACITY: Record<VehicleType, number> = {
  BICYCLE: 6,
  MOTORBIKE: 10,
  CAR: 20,
  VAN: 40,
  TRUCK: 80,
};

/** Plafond d'arrêts par type de véhicule : garde la tournée raisonnable. */
export const VEHICLE_MAX_STOPS: Record<VehicleType, number> = {
  BICYCLE: 4,
  MOTORBIKE: 6,
  CAR: 8,
  VAN: 12,
  TRUCK: 20,
};

/** Ordre croissant de capacité. */
export const VEHICLE_ORDER: readonly VehicleType[] = [
  'BICYCLE',
  'MOTORBIKE',
  'CAR',
  'VAN',
  'TRUCK',
];

/** Volume total d'un lot de colis, en unités. */
export const volumeOf = (sizes: Iterable<ParcelSize>) =>
  [...sizes].reduce((sum, size) => sum + PARCEL_WEIGHT[size], 0);

/** Plus petit véhicule capable de porter ce volume avec ce nombre d'arrêts,
 *  null si même un camion n'y suffit pas. */
export function requiredVehicle(
  volumeUnits: number,
  stops: number,
): VehicleType | null {
  return (
    VEHICLE_ORDER.find(
      (vehicle) =>
        volumeUnits <= VEHICLE_CAPACITY[vehicle] &&
        stops <= VEHICLE_MAX_STOPS[vehicle],
    ) ?? null
  );
}
