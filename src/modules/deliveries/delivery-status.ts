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

/** Libellé lisible d'un créneau — sans horaire : il varie selon la zone. */
export const SLOT_LABEL: Record<TimeSlot, string> = {
  MORNING: 'Matin',
  AFTERNOON: 'Après-midi',
  EVENING: 'Soir',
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

/** Heure « HH:MM » valide (UTC). */
export const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Une fenêtre de créneau : horaires « HH:MM » en UTC (Dakar vit à l'heure UTC). */
export interface SlotWindow {
  start: string;
  end: string;
}

/**
 * Créneaux standard, appliqués à toute zone sans configuration : ce sont
 * les valeurs historiques de la plateforme (phase 1). La configuration
 * par zone (phase 2, étape 5) ne fait jamais disparaître ce filet de
 * sécurité — les livraisons existantes dont le créneau serait retiré
 * retombent dessus.
 */
export const DEFAULT_SLOT_WINDOWS: Record<TimeSlot, SlotWindow> = {
  MORNING: { start: '08:00', end: '12:00' },
  AFTERNOON: { start: '12:00', end: '16:00' },
  EVENING: { start: '16:00', end: '20:00' },
};

/** « HH:MM » → minutes depuis minuit. */
export const timeToMinutes = (hhmm: string) =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Une ligne de configuration de zone, telle que la livre le repository. */
export interface ZoneSlotConfigRow {
  slot: TimeSlot;
  startTime: string;
  endTime: string;
}

/**
 * Fenêtre d'un créneau pour une zone : sa configuration si elle existe
 * (et propose ce créneau), sinon le créneau standard. C'est le seul
 * point de repli — une livraison déjà créée reste livrable même si son
 * créneau est retiré de la zone entre-temps.
 */
export function resolveSlotWindow(
  config: ZoneSlotConfigRow[] | null | undefined,
  slot: TimeSlot,
): SlotWindow {
  const row = config?.find((entry) => entry.slot === slot);
  if (row) return { start: row.startTime, end: row.endTime };
  return DEFAULT_SLOT_WINDOWS[slot];
}

/**
 * Créneaux proposés par une zone : sa configuration explicite, ou les
 * trois créneaux standard. Ce qu'on présente au choix d'un utilisateur
 * (création, modification de créneau) — jamais moins d'un créneau,
 * la validation du DTO l'impose.
 */
export function offeredSlotWindows(
  config: ZoneSlotConfigRow[] | null | undefined,
): { slot: TimeSlot; window: SlotWindow }[] {
  if (config && config.length > 0) {
    return config.map((row) => ({
      slot: row.slot,
      window: { start: row.startTime, end: row.endTime },
    }));
  }
  return (Object.keys(DEFAULT_SLOT_WINDOWS) as TimeSlot[]).map((slot) => ({
    slot,
    window: DEFAULT_SLOT_WINDOWS[slot]!,
  }));
}

/** Durée d'une fenêtre de créneau, en minutes. */
export function slotWindowMinutes(window: SlotWindow): number {
  return timeToMinutes(window.end) - timeToMinutes(window.start);
}

/**
 * Fenêtre commune à plusieurs créneaux (les arrêts d'une tournée peuvent
 * desservir des zones configurées différemment) : on ne retient que la
 * partie où toutes les fenêtres sont ouvertes. Null si l'intersection
 * est vide — aucun horaire ne conviendrait à tout le monde.
 */
export function intersectSlotWindows(windows: SlotWindow[]): SlotWindow | null {
  if (windows.length === 0) return null;
  const start = Math.max(...windows.map((w) => timeToMinutes(w.start)));
  const end = Math.min(...windows.map((w) => timeToMinutes(w.end)));
  if (end <= start) return null;
  const pad = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { start: pad(start), end: pad(end) };
}

/** Date et heure de fin d'un créneau (UTC), à partir d'une date « YYYY-MM-DD »
 *  et d'une fenêtre « HH:MM » (on ajoute les secondes). */
export const slotEndDate = (scheduledDate: string, window: SlotWindow) =>
  new Date(`${scheduledDate}T${window.end}:00Z`);
