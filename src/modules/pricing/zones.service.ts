import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TimeSlot } from '../../generated/prisma/client.js';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import {
  DEFAULT_SLOT_WINDOWS,
  offeredSlotWindows,
  timeToMinutes,
  type SlotWindow,
  type ZoneSlotConfigRow,
} from '../deliveries/delivery-status.js';
import { CreateZoneDto, UpdateZoneDto } from './dto/pricing.dto.js';
import { ReplaceZoneSlotsDto } from './dto/zone-slots.dto.js';
import { ZonesRepository } from './zones.repository.js';

/** Un créneau proposé par une zone, tel que le consomme le frontend. */
export interface OfferedSlot {
  slot: TimeSlot;
  startTime: string;
  endTime: string;
}

/** Vue administrateur d'un créneau de zone : proposé, et avec quels horaires. */
export interface ZoneSlotConfigView {
  slot: TimeSlot;
  startTime: string;
  endTime: string;
  enabled: boolean;
}

/**
 * Zones et créneaux (phase 2, étape 5).
 *
 * Une zone peut configurer les créneaux du mode économique : lesquels
 * sont proposés et leurs horaires. Sans configuration, les trois
 * créneaux standard s'appliquent. La zone qui compte est celle de
 * DESTINATION de la livraison — la promesse porte sur l'arrivée.
 */
@Injectable()
export class ZonesService {
  constructor(
    private readonly zones: ZonesRepository,
    private readonly events: EventEmitter2,
  ) {}

  findAll(onlyActive = false) {
    return this.zones.findAll(onlyActive);
  }

  async create(dto: CreateZoneDto, adminId: string) {
    const zone = await this.zones.create(dto);
    this.events.emit(AUDIT_EVENT, {
      action: 'ZONE_CREATED',
      actorId: adminId,
      targetType: 'ZONE',
      targetId: zone.id,
      description: `Zone « ${zone.name} » créée`,
    });
    return zone;
  }

  async update(id: string, dto: UpdateZoneDto, adminId: string) {
    const zone = await this.zones.update(id, dto);
    this.events.emit(AUDIT_EVENT, {
      action: 'ZONE_UPDATED',
      actorId: adminId,
      targetType: 'ZONE',
      targetId: id,
      description: `Zone « ${zone.name} » mise à jour`,
      metadata: { isActive: zone.isActive },
    });
    return zone;
  }

  /** Créneaux proposés par une zone : sa config, ou les trois standards. */
  async findOfferedSlots(
    zoneId: string,
  ): Promise<{ zoneId: string; slots: OfferedSlot[] }> {
    await this.assertZone(zoneId);
    const rows = await this.zones.findZoneSlotConfigs([zoneId]);
    return {
      zoneId,
      slots: offeredSlotWindows(rows).map(({ slot, window }) => ({
        slot,
        startTime: window.start,
        endTime: window.end,
      })),
    };
  }

  /** Vue administrateur : les trois créneaux, proposés ou non. */
  async findSlotConfig(
    zoneId: string,
  ): Promise<{ zoneId: string; custom: boolean; slots: ZoneSlotConfigView[] }> {
    await this.assertZone(zoneId);
    const rows = await this.zones.findZoneSlotConfigs([zoneId]);
    const custom = rows.length > 0;
    const slots = (Object.keys(DEFAULT_SLOT_WINDOWS) as TimeSlot[]).map(
      (slot) => {
        const row = rows.find((entry) => entry.slot === slot);
        return {
          slot,
          startTime: row?.startTime ?? DEFAULT_SLOT_WINDOWS[slot]!.start,
          endTime: row?.endTime ?? DEFAULT_SLOT_WINDOWS[slot]!.end,
          enabled: custom ? row != null : true,
        };
      },
    );
    return { zoneId, custom, slots };
  }

  /** Remplace la configuration des créneaux d'une zone. */
  async saveSlotConfig(
    zoneId: string,
    dto: ReplaceZoneSlotsDto,
    adminId: string,
  ) {
    const zone = await this.assertZone(zoneId);
    for (const entry of dto.slots) {
      if (timeToMinutes(entry.startTime) >= timeToMinutes(entry.endTime))
        throw new BadRequestException(
          `Le créneau ${entry.slot} doit finir après avoir commencé`,
        );
    }
    await this.zones.replaceZoneSlots(zoneId, dto.slots);
    this.events.emit(AUDIT_EVENT, {
      action: 'ZONE_UPDATED',
      actorId: adminId,
      targetType: 'ZONE',
      targetId: zoneId,
      description: `Créneaux de la zone « ${zone.name} » reconfigurés`,
      metadata: { slots: dto.slots.map((entry) => entry.slot) },
    });
    return this.findSlotConfig(zoneId);
  }

  /**
   * Configurations de plusieurs zones d'un coup (moteur de regroupement,
   * expiration des propositions) : la clé manque si la zone n'a pas de
   * config — `resolveSlotWindow` retombera sur les créneaux standard.
   */
  async configsByZone(
    zoneIds: string[],
  ): Promise<Map<string, ZoneSlotConfigRow[]>> {
    const rows = await this.zones.findZoneSlotConfigs([...new Set(zoneIds)]);
    const map = new Map<string, ZoneSlotConfigRow[]>();
    for (const row of rows) {
      const list = map.get(row.zoneId) ?? [];
      list.push({
        slot: row.slot,
        startTime: row.startTime,
        endTime: row.endTime,
      });
      map.set(row.zoneId, list);
    }
    return map;
  }

  /** Fenêtre effective d'un créneau pour une zone (repli : standard). */
  async resolveWindow(zoneId: string, slot: TimeSlot): Promise<SlotWindow> {
    const configs = await this.configsByZone([zoneId]);
    const offered = offeredSlotWindows(configs.get(zoneId)).find(
      (entry) => entry.slot === slot,
    );
    return offered?.window ?? DEFAULT_SLOT_WINDOWS[slot];
  }

  private async assertZone(zoneId: string) {
    const zone = await this.zones.findById(zoneId);
    if (!zone) throw new NotFoundException('Zone introuvable');
    return zone;
  }
}
