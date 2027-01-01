import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Paginated } from '../../common/responses/paginated.js';
import {
  slotWindowMinutes,
  SLOT_LABEL,
  DEFAULT_SLOT_WINDOWS,
  resolveSlotWindow,
  intersectSlotWindows,
} from '../deliveries/delivery-status.js';
import { requiredVehicle, volumeOf } from './grouping/capacity.js';
import { estimateTour } from './grouping/estimate.js';
import { groupDeliveries } from './grouping/engine.js';
import type { LatLng } from './grouping/types.js';
import { ToursRepository } from './tours.repository.js';
import {
  CreateTourDto,
  ListToursDto,
  ReorderTourStopsDto,
  TourSuggestionsDto,
} from './dto/tour.dto.js';
import { ZonesService } from '../pricing/zones.service.js';
import { TimeSlot } from '../../generated/prisma/client.js';

/** Un arrêt tel que le renvoie le repository (dont on ne garde que l'utile). */
interface StopRow {
  id: string;
  reference: string;
  latitude: number | null;
  longitude: number | null;
  parcelSize: 'SMALL' | 'MEDIUM' | 'LARGE';
  toZoneId: string;
}

/**
 * Tournées (phase 2).
 *
 * Étape 1 : suggestions de regroupement (lecture seule).
 * Étape 2 : cycle de vie administrateur — validation d'une suggestion
 * (création en brouillon, estimations recalculées serveur), réordonnancement,
 * retrait d'arrêt, annulation. La proposition aux partenaires et l'exécution
 * vivent dans le module assignments.
 */
@Injectable()
export class ToursService {
  constructor(
    private readonly tours: ToursRepository,
    private readonly zoneSlots: ZonesService,
  ) {}
  /* ---------------- Suggestions (étape 1, inchangé) ---------------- */

  async suggestions(dto: TourSuggestionsDto) {
    const point = await this.tours.findPickupPoint(dto.pickupPointId);
    if (!point) throw new NotFoundException('Point de collecte introuvable');
    if (point.latitude == null || point.longitude == null)
      throw new NotFoundException(
        "Ce point de collecte n'a pas de coordonnées GPS",
      );

    this.assertFutureDate(dto.date);

    const rows = await this.tours.findGroupableDeliveries(
      dto.pickupPointId,
      new Date(`${dto.date}T00:00:00Z`),
      dto.slot,
    );
    const configs = await this.zoneSlots.configsByZone(
      rows.map((row) => row.toZoneId),
    );
    const result = groupDeliveries(
      rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        recipientName: row.recipientName,
        dropoffAddress: row.dropoffAddress,
        latitude: row.latitude!,
        longitude: row.longitude!,
        parcelSize: row.parcelSize,
        createdAt: row.createdAt,
        slotWindow: resolveSlotWindow(configs.get(row.toZoneId), dto.slot),
      })),
      {
        pickup: { latitude: point.latitude, longitude: point.longitude },
        vehicle: dto.vehicle,
      },
    );

    return {
      pickupPoint: point,
      date: dto.date,
      slot: dto.slot,
      vehicle: dto.vehicle,
      slotWindowMinutes: slotWindowMinutes(DEFAULT_SLOT_WINDOWS[dto.slot]),
      poolSize: rows.length,
      tours: result.tours,
      leftovers: result.leftovers,
    };
  }

  /* ---------------- Création (étape 2) ---------------- */

  /** Valide une suggestion : crée la tournée en brouillon avec l'ordre choisi. */
  async create(dto: CreateTourDto, adminId: string) {
    const point = await this.tours.findPickupPoint(dto.pickupPointId);
    if (!point) throw new NotFoundException('Point de collecte introuvable');
    if (point.latitude == null || point.longitude == null)
      throw new NotFoundException(
        "Ce point de collecte n'a pas de coordonnées GPS",
      );

    this.assertFutureDate(dto.date);
    if (new Set(dto.deliveryIds).size !== dto.deliveryIds.length)
      throw new BadRequestException('Livraison en double dans la tournée');

    const found = await this.tours.findDeliveriesByIds(dto.deliveryIds);
    const byId = new Map(found.map((row) => [row.id, row]));
    const stops: StopRow[] = [];
    for (const id of dto.deliveryIds) {
      const row = byId.get(id);
      if (!row) throw new NotFoundException(`Livraison ${id} introuvable`);
      this.assertGroupable(row, dto);
      stops.push(row);
    }

    const pickup: LatLng = {
      latitude: point.latitude,
      longitude: point.longitude,
    };
    const metrics = await this.estimateFeasible(pickup, stops, dto.slot);

    return this.tours.create({
      reference: `TOUR-${randomBytes(4).toString('hex').toUpperCase()}`,
      pickupPointId: dto.pickupPointId,
      scheduledDate: new Date(`${dto.date}T00:00:00Z`),
      slot: dto.slot,
      createdById: adminId,
      distanceMeters: metrics.distanceMeters,
      durationMinutes: metrics.durationMinutes,
      deliveryIds: dto.deliveryIds,
    });
  }

  /* ---------------- Consultation ---------------- */

  /** Points de collecte géolocalisés : alimentent le formulaire admin. */
  listPickupPoints() {
    return this.tours.listPickupPoints();
  }

  async findAll({ page, limit, status, date }: ListToursDto) {
    const dayStart = date ? new Date(`${date}T00:00:00Z`) : null;
    const [items, total] = (await this.tours.findMany(
      {
        ...(status && { status }),
        ...(dayStart && {
          scheduledDate: {
            gte: dayStart,
            lt: new Date(dayStart.getTime() + 24 * 3_600_000),
          },
        }),
      },
      page,
      limit,
    )) as [unknown[], number];
    return new Paginated(items, { page, limit, total });
  }

  async findOne(id: string) {
    const tour = await this.tours.findWithStops(id);
    if (!tour) throw new NotFoundException('Tournée introuvable');
    return tour;
  }

  /* ---------------- Ajustements (brouillon uniquement) ---------------- */

  /** Réordonne les arrêts ; les estimations sont recalculées et revérifiées. */
  async reorder(id: string, dto: ReorderTourStopsDto) {
    const tour = await this.getEditableTour(id);

    const current = new Set(tour.deliveries.map((stop) => stop.id));
    const requested = new Set(dto.deliveryIds);
    if (
      dto.deliveryIds.length !== current.size ||
      current.size !== requested.size
    ) {
      throw new BadRequestException(
        'Fournissez exactement les arrêts de la tournée, dans le nouvel ordre',
      );
    }

    const pickup: LatLng = {
      latitude: tour.pickupPoint.latitude!,
      longitude: tour.pickupPoint.longitude!,
    };
    const metrics = await this.estimateFeasible(
      pickup,
      dto.deliveryIds.map((stopId) => {
        const stop = tour.deliveries.find((entry) => entry.id === stopId)!;
        return { ...stop } as StopRow;
      }),
      tour.slot,
    );

    return this.tours.reorder(
      id,
      dto.deliveryIds,
      metrics.distanceMeters,
      metrics.durationMinutes,
    );
  }

  /** Retire un arrêt : la livraison retrouve le flux individuel. */
  async removeStop(id: string, deliveryId: string) {
    const tour = await this.getEditableTour(id);
    const remaining = tour.deliveries.filter((stop) => stop.id !== deliveryId);
    if (remaining.length === tour.deliveries.length)
      throw new NotFoundException('Arrêt introuvable dans cette tournée');
    if (remaining.length < 2)
      throw new BadRequestException(
        'Une tournée garde au moins deux arrêts — annulez-la plutôt',
      );

    const pickup: LatLng = {
      latitude: tour.pickupPoint.latitude!,
      longitude: tour.pickupPoint.longitude!,
    };
    const metrics = await this.estimateFeasible(pickup, remaining, tour.slot);

    return this.tours.removeStop(
      id,
      deliveryId,
      remaining.map((stop) => stop.id),
      metrics.distanceMeters,
      metrics.durationMinutes,
    );
  }

  /** Annule la tournée et libère toutes ses livraisons (brouillon uniquement). */
  async cancel(id: string) {
    await this.getEditableTour(id);
    await this.tours.cancel(id);
  }

  /** Tournées actives du livreur connecté : arrêts ordonnés, actionnables. */
  findActiveForCourier(userId: string) {
    return this.tours.findActiveForCourier(userId);
  }

  /** Tournées actives des livreurs d'une entreprise (gestionnaire vérifié). */
  async findActiveForCompany(companyId: string, managerId: string) {
    const company = await this.tours.findManagedCompany(companyId, managerId);
    if (!company) throw new NotFoundException('Entreprise introuvable');
    return this.tours.findActiveForCompany(companyId);
  }

  /**
   * Après un changement de statut d'une livraison, met à jour sa tournée :
   * « en cours » dès qu'un arrêt avance au-delà de l'attribution,
   * « terminée » quand tous les arrêts ont atteint un état final
   * (livrés ou annulés). Le statut de chaque livraison reste la seule
   * source de vérité : celui de la tournée n'en est qu'une projection.
   */
  async syncTourProgress(deliveryId: string) {
    const delivery = await this.tours.findTourIdOfDelivery(deliveryId);
    if (!delivery?.tourId) return null;

    const tour = await this.tours.findWithStops(delivery.tourId);
    if (!tour) return null;

    const statuses = tour.deliveries.map((stop) => stop.status);
    const allSettled = statuses.every(
      (status) => status === 'DELIVERED' || status === 'CANCELLED',
    );
    if (allSettled && statuses.length > 0) {
      return this.tours.syncStatus(
        tour.id,
        ['PLANNED', 'IN_PROGRESS'],
        'COMPLETED',
      );
    }
    const anyMoving = statuses.some(
      (status) =>
        status === 'PICKED_UP' ||
        status === 'IN_TRANSIT' ||
        status === 'DELIVERED' ||
        status === 'INCIDENT',
    );
    if (anyMoving) {
      return this.tours.syncStatus(tour.id, ['PLANNED'], 'IN_PROGRESS');
    }
    return null;
  }

  /* ---------------- Gardes privées ---------------- */

  /** Une livraison peut rejoindre une tournée : économique, confirmée, libre,
   *  du même point de collecte, du même jour et créneau, géolocalisée. */
  private assertGroupable(
    row: {
      mode: string;
      status: string;
      tourId: string | null;
      pickupPointId: string;
      scheduledDate: Date | null;
      slot: string | null;
      latitude: number | null;
      longitude: number | null;
      reference: string;
    },
    dto: { pickupPointId: string; date: string; slot: string },
  ) {
    if (row.tourId)
      throw new ConflictException(
        `La livraison ${row.reference} fait déjà partie d'une tournée`,
      );
    if (row.mode !== 'ECONOMY' || row.status !== 'CONFIRMED')
      throw new BadRequestException(
        `La livraison ${row.reference} n'est pas une livraison économique confirmée`,
      );
    if (row.pickupPointId !== dto.pickupPointId)
      throw new BadRequestException(
        `La livraison ${row.reference} part d'un autre point de collecte`,
      );
    if (
      row.scheduledDate?.toISOString().slice(0, 10) !== dto.date ||
      row.slot !== dto.slot
    )
      throw new BadRequestException(
        `La livraison ${row.reference} n'est pas dans ce créneau (${dto.date}, ${SLOT_LABEL[dto.slot as 'MORNING']})`,
      );
    if (row.latitude == null || row.longitude == null)
      throw new BadRequestException(
        `La livraison ${row.reference} n'a pas de coordonnées de dépôt`,
      );
  }

  /**
   * Estime la tournée et refuse ce qui n'est pas réalisable. La fenêtre
   * disponible est l'intersection des fenêtres de créneau des arrêts —
   * chacun suit la configuration de sa zone de destination.
   */
  private async estimateFeasible(
    pickup: LatLng,
    stops: StopRow[],
    slot: TimeSlot,
  ) {
    const configs = await this.zoneSlots.configsByZone(
      stops.map((stop) => stop.toZoneId),
    );
    const windows = stops.map((stop) =>
      resolveSlotWindow(configs.get(stop.toZoneId), slot),
    );
    const common = intersectSlotWindows(windows);
    if (!common)
      throw new BadRequestException(
        "Les zones desservies n'ont aucun créneau horaire commun",
      );
    const available = slotWindowMinutes(common);

    const metrics = estimateTour(
      pickup,
      stops.map((stop) => ({
        latitude: stop.latitude!,
        longitude: stop.longitude!,
      })),
    );
    if (metrics.durationMinutes > available)
      throw new BadRequestException(
        `La tournée ne tiendrait pas dans le créneau (${metrics.durationMinutes} min estimées pour ${available} min disponibles, ${common.start}–${common.end} UTC)`,
      );
    const volume = volumeOf(stops.map((stop) => stop.parcelSize));
    if (!requiredVehicle(volume, stops.length))
      throw new BadRequestException(
        "Aucun type de véhicule ne peut porter cette tournée (volume ou nombre d'arrêts)",
      );
    return metrics;
  }

  /** Le jour doit être aujourd'hui ou à venir (règle du jour J, mode économique). */
  private assertFutureDate(date: string) {
    const day = new Date(`${date}T00:00:00Z`);
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    if (day < todayUtc)
      throw new BadRequestException('Choisissez une date future');
  }

  /** Tournée modifiable : existe, brouillon, sans proposition en attente. */
  private async getEditableTour(id: string) {
    const tour = await this.tours.findWithStops(id);
    if (!tour) throw new NotFoundException('Tournée introuvable');
    if (tour.status !== 'DRAFT')
      throw new ConflictException('Seule une tournée en brouillon se modifie');
    if (tour.pickupPoint.latitude == null || tour.pickupPoint.longitude == null)
      throw new ConflictException(
        "Le point de collecte n'a plus de coordonnées GPS",
      );
    if (await this.tours.findPendingProposal(id))
      throw new ConflictException(
        'Une proposition est en attente : attendez la réponse du partenaire',
      );
    return tour;
  }
}
