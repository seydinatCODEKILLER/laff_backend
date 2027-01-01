import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { slotWindowMinutes } from '../deliveries/delivery-status.js';
import { groupDeliveries } from './grouping/engine.js';
import type { GroupableDelivery } from './grouping/types.js';
import { ToursRepository } from './tours.repository.js';
import type { TourSuggestionsDto } from './dto/tour.dto.js';

/**
 * Tournées (phase 2) — étape 1 : suggestions de regroupement.
 * Purement calculatoire, aucune écriture : l'administrateur validera une
 * suggestion (création de la tournée, proposition au partenaire) dans
 * l'étape suivante. Le jour doit être aujourd'hui ou à venir : les
 * livraisons économiques ne sont attribuables qu'à partir de leur jour J.
 */
@Injectable()
export class ToursService {
  constructor(private readonly tours: ToursRepository) {}

  async suggestions(dto: TourSuggestionsDto) {
    const point = await this.tours.findPickupPoint(dto.pickupPointId);
    if (!point) throw new NotFoundException('Point de collecte introuvable');
    if (point.latitude == null || point.longitude == null)
      throw new NotFoundException(
        "Ce point de collecte n'a pas de coordonnées GPS",
      );

    const day = new Date(`${dto.date}T00:00:00Z`);
    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    if (day < todayUtc)
      throw new BadRequestException('Choisissez une date future');

    const rows = await this.tours.findGroupableDeliveries(
      dto.pickupPointId,
      day,
      dto.slot,
    );
    const pool: GroupableDelivery[] = rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      recipientName: row.recipientName,
      dropoffAddress: row.dropoffAddress,
      latitude: row.latitude!,
      longitude: row.longitude!,
      parcelSize: row.parcelSize,
      createdAt: row.createdAt,
    }));

    const result = groupDeliveries(pool, {
      pickup: { latitude: point.latitude, longitude: point.longitude },
      slot: dto.slot,
      vehicle: dto.vehicle,
    });

    return {
      pickupPoint: point,
      date: dto.date,
      slot: dto.slot,
      vehicle: dto.vehicle,
      slotWindowMinutes: slotWindowMinutes(dto.slot),
      poolSize: pool.length,
      tours: result.tours,
      leftovers: result.leftovers,
    };
  }
}