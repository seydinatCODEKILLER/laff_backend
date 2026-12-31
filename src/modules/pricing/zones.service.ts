import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AUDIT_EVENT } from '../../common/events/audit-event.js';
import { CreateZoneDto, UpdateZoneDto } from './dto/pricing.dto.js';
import { ZonesRepository } from './zones.repository.js';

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
}