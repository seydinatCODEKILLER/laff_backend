import { DeliveryStatus, TimeSlot } from '../../generated/prisma/client.js';

/**
 * NB : PENDING_CONFIRMATION est un statut RÉSERVÉ, jamais produit en v1.
 * Décision MVP : la boutique crée puis confirme elle-même la livraison
 * (NEW → CONFIRMED). Son usage naturel viendra en phase 2 — la boucle
 * « le client confirme les informations » (CDC §6.1) — une fois les comptes
 * clients rattachables aux livraisons. Les requêtes qui le mentionnent
 * (changement de créneau, créneaux dépassés) sont des gardes défensives.
 * Le supprimer de l'enum coûterait cher sous PostgreSQL (recréation du
 * type + réécriture de table) pour un gain nul : on garde, documenté.
 */
const TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  NEW: ['PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED'],
  PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['PICKED_UP', 'CONFIRMED', 'CANCELLED', 'INCIDENT'],
  PICKED_UP: ['IN_TRANSIT', 'INCIDENT'],
  IN_TRANSIT: ['DELIVERED', 'INCIDENT'],
  INCIDENT: ['IN_TRANSIT', 'ASSIGNED', 'CONFIRMED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const canTransition = (from: DeliveryStatus, to: DeliveryStatus) =>
  TRANSITIONS[from].includes(to);

/** Heure de début (UTC) de chaque créneau du mode économique. */
export const SLOT_START: Record<TimeSlot, string> = {
  MORNING: '08',
  AFTERNOON: '12',
  EVENING: '16',
};

/** Heure de fin (UTC) de chaque créneau du mode économique. */
export const SLOT_END: Record<TimeSlot, string> = {
  MORNING: '12',
  AFTERNOON: '16',
  EVENING: '20',
};

/**
 * Durée d'une fenêtre de créneau, en minutes : 4 h partout aujourd'hui.
 * Le moteur de regroupement y borne la durée d'une tournée. Quand les
 * créneaux deviendront configurables par zone (phase 2, étape 5), c'est
 * cette fonction qui lira la configuration.
 */
export function slotWindowMinutes(slot: TimeSlot): number {
  return (Number(SLOT_END[slot]) - Number(SLOT_START[slot])) * 60;
}

/** Date et heure de fin d'un créneau (UTC), à partir d'une date « YYYY-MM-DD ». */
export const slotEndDate = (scheduledDate: string, slot: TimeSlot) =>
  new Date(`${scheduledDate}T${SLOT_END[slot]}:00:00Z`);

/** Libellé lisible d'un créneau. */
export const SLOT_LABEL: Record<TimeSlot, string> = {
  MORNING: 'Matin (avant 12h)',
  AFTERNOON: 'Après-midi (avant 16h)',
  EVENING: 'Soir (avant 20h)',
};

/**
 * Statuts depuis lesquels le créneau d'une livraison économique reste
 * modifiable : avant l'attribution d'un livreur. Le suivi public (jeton)
 * et l'espace client authentifié appliquent la même règle — définie une
 * seule fois ici pour éviter toute divergence.
 */
export const SLOT_EDITABLE_STATUSES: readonly DeliveryStatus[] = [
  'NEW',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
];
