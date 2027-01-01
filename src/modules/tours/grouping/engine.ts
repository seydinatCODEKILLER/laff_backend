import {
  intersectSlotWindows,
  slotWindowMinutes,
} from '../../deliveries/delivery-status.js';
import {
  requiredVehicle,
  VEHICLE_CAPACITY,
  VEHICLE_MAX_STOPS,
  volumeOf,
} from './capacity.js';
import { estimateTour } from './estimate.js';
import { roadDistanceMeters } from './geo.js';
import type {
  GroupableDelivery,
  GroupingOptions,
  GroupingResult,
  LeftoverReason,
  TourSuggestion,
  TourStopInfo,
} from './types.js';

/**
 * Regroupe les livraisons économiques d'un même créneau et d'un même
 * point de collecte en tournées réalisables (mono-collecte).
 *
 * Grille gloutonne déterministe :
 * 1. chaque tournée démarre par la livraison la plus éloignée du point
 *    de collecte (égalité : la plus ancienne) — elle ancre l'extension
 *    de la tournée ;
 * 2. chaque arrêt suivant est la livraison la plus proche du dernier
 *    arrêt, retenue seulement si la tournée reste réalisable : volume,
 *    plafond d'arrêts du véhicule, durée dans la fenêtre du créneau ;
 * 3. une tournée n'est proposée qu'à partir de deux arrêts — en dessous,
 *    la livraison reste dans le flux d'attribution individuel.
 *
 * La fenêtre d'une tournée est l'intersection des fenêtres de ses
 * arrêts — chacun suit la configuration de créneaux de sa zone de
 * destination (créneaux configurables par zone, phase 2 étape 5).
 * Intersection vide : la tournée est refusée d'office, on ne promet
 * jamais un horaire impossible.
 *
 * Conformément au CDC (§5.6), la proximité ne suffit jamais : la
 * faisabilité est vérifiée avant chaque ajout. Volume et arrêts ne
 * peuvent que croître, donc une tournée acceptée reste réalisable.
 */
export function groupDeliveries(
  pool: GroupableDelivery[],
  { pickup, vehicle, maxDurationMinutes }: GroupingOptions,
): GroupingResult {
  /**
   * Budget temporel d'un groupe d'arrêts : intersection des fenêtres de
   * leurs zones (null : aucun horaire ne convient à tout le monde).
   * Une borne explicite (tests) la remplace lorsqu'elle est fournie.
   */
  const budgetOf = (stops: GroupableDelivery[]): number | null => {
    if (maxDurationMinutes != null) return maxDurationMinutes;
    const window = intersectSlotWindows(stops.map((stop) => stop.slotWindow));
    return window ? slotWindowMinutes(window) : null;
  };
  const maxVolume = VEHICLE_CAPACITY[vehicle];
  const maxStops = VEHICLE_MAX_STOPS[vehicle];

  const remaining = [...pool].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const tours: TourSuggestion[] = [];
  const leftovers: GroupingResult['leftovers'] = [];

  while (remaining.length > 0) {
    // Départ : la livraison la plus éloignée du point de collecte.
    let seedIndex = 0;
    for (let i = 1; i < remaining.length; i += 1) {
      if (
        roadDistanceMeters(pickup, remaining[i]!) >
        roadDistanceMeters(pickup, remaining[seedIndex]!)
      ) {
        seedIndex = i;
      }
    }
    const seed = remaining.splice(seedIndex, 1)[0]!;
    const stops: GroupableDelivery[] = [seed];
    let binding: LeftoverReason | null = null;

    while (remaining.length > 0 && stops.length < maxStops) {
      const last = stops[stops.length - 1]!;
      // Essayer les plus proches du dernier arrêt d'abord.
      const candidates = remaining
        .map((delivery, index) => ({ delivery, index }))
        .sort(
          (a, b) =>
            roadDistanceMeters(last, a.delivery) -
            roadDistanceMeters(last, b.delivery),
        );

      let added = false;
      for (const candidate of candidates) {
        const trial = [...stops, candidate.delivery];
        const volume = volumeOf(trial.map((d) => d.parcelSize));
        if (volume > maxVolume) {
          binding = 'CAPACITY';
          continue;
        }
        const budget = budgetOf(trial);
        if (
          budget == null ||
          estimateTour(pickup, trial).durationMinutes > budget
        ) {
          binding = 'DURATION';
          continue;
        }
        stops.push(candidate.delivery);
        remaining.splice(candidate.index, 1);
        binding = null;
        added = true;
        break;
      }
      if (!added) break;
    }

    if (stops.length >= 2) {
      tours.push(buildSuggestion(pickup, stops));
    } else {
      // Seule dans son bassin, ou aucune voisine compatible.
      leftovers.push({ delivery: seed, reason: binding ?? 'NO_GROUP' });
    }
  }

  return { tours, leftovers };
}

function buildSuggestion(
  pickup: GroupingOptions['pickup'],
  stops: GroupableDelivery[],
): TourSuggestion {
  const volumeUnits = volumeOf(stops.map((d) => d.parcelSize));
  const { distanceMeters, durationMinutes } = estimateTour(pickup, stops);
  const window = intersectSlotWindows(stops.map((stop) => stop.slotWindow));
  return {
    stops: stops.map((delivery, index): TourStopInfo => ({
      ...delivery,
      position: index + 1,
    })),
    volumeUnits,
    distanceMeters,
    durationMinutes,
    window: window!,
    windowMinutes: window ? slotWindowMinutes(window) : 0,
    minVehicle: requiredVehicle(volumeUnits, stops.length),
  };
}
