import { Injectable } from '@nestjs/common';
import { CreateZoneDto, UpdateZoneDto } from './dto/pricing.dto.js';
import { ZonesRepository } from './zones.repository.js';

@Injectable()
export class ZonesService {
  constructor(private readonly zones: ZonesRepository) {}

  findAll(onlyActive = false) {
    return this.zones.findAll(onlyActive);
  }

  create(dto: CreateZoneDto) {
    return this.zones.create(dto);
  }

  update(id: string, dto: UpdateZoneDto) {
    return this.zones.update(id, dto);
  }
}
