import type {
  ParcelSize,
  TimeSlot,
  VehicleType,
} from '../../../generated/prisma/client.js';

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Livraison candidate au regroupement : le strict nécessaire au moteur. */
export interface GroupableDelivery {
  id: string;
  reference: string;
  recipientName: string;
  dropoffAddress: string;
  latitude: number;
  longitude: number;
  parcelSize: ParcelSize;
  createdAt: Date;
}

/** Un arrêt de tournée : la livraison et sa position (1 = premier dépôt). */
export interface TourStopInfo extends GroupableDelivery {
  position: number;
}

export interface TourSuggestion {
  stops: TourStopInfo[];
  volumeUnits: number;
  distanceMeters: number;
  durationMinutes: number;
  /** Plus petit véhicule capable de porter la tournée (volume + arrêts). */
  minVehicle: VehicleType | null;
}

export type LeftoverReason =
  | 'NO_GROUP' // aucune autre livraison à grouper
  | 'CAPACITY' // volume ou plafond d'arrêts dépassé
  | 'DURATION'; // la tournée ne tiendrait pas dans le créneau

export interface Leftover {
  delivery: GroupableDelivery;
  reason: LeftoverReason;
}

export interface GroupingResult {
  tours: TourSuggestion[];
  leftovers: Leftover[];
}

export interface GroupingOptions {
  pickup: LatLng;
  slot: TimeSlot;
  /** Profil de capacité cible (la tournée doit être réalisable avec lui). */
  vehicle: VehicleType;
  /** Durée maximale d'une tournée en minutes ; défaut : fenêtre du créneau. */
  maxDurationMinutes?: number;
}
