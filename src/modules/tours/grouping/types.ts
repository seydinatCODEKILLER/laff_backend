import type {
  ParcelSize,
  VehicleType,
} from '../../../generated/prisma/client.js';
import type { SlotWindow } from '../../deliveries/delivery-status.js';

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
  /**
   * Fenêtre du créneau pour CETTE livraison, résolue depuis la
   * configuration de sa zone de destination (repli : créneau standard).
   * Les arrêts d'une tournée peuvent desservir des zones configurées
   * différemment : le moteur en retient l'intersection.
   */
  slotWindow: SlotWindow;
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
  /**
   * Fenêtre réellement disponible pour cette tournée : intersection des
   * fenêtres de ses arrêts (elles partagent le créneau, pas forcément
   * les horaires de zone).
   */
  window: SlotWindow;
  windowMinutes: number;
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
  /** Profil de capacité cible (la tournée doit être réalisable avec lui). */
  vehicle: VehicleType;
  /**
   * Durée maximale d'une tournée en minutes ; défaut : intersection des
   * fenêtres de créneau des arrêts (configurées par zone de destination).
   */
  maxDurationMinutes?: number;
}
