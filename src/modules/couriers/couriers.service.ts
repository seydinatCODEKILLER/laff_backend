import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CouriersRepository } from './couriers.repository.js';
import { CreateCourierDto, UpdateCourierDto } from './dto/courier.dto.js';

@Injectable()
export class CouriersService {
  constructor(private readonly couriers: CouriersRepository) {}

  async findMine(userId: string) {
    const courier = await this.couriers.findByUserId(userId);
    if (!courier) throw new NotFoundException('Profil livreur introuvable');
    return courier;
  }

  create(userId: string, dto: CreateCourierDto) {
    return this.couriers.create({ ...dto, userId });
  }

  async update(userId: string, dto: UpdateCourierDto) {
    const courier = await this.findMine(userId);
    if (dto.isAvailable && courier.status !== 'APPROVED') {
      throw new ForbiddenException("Votre profil doit d'abord être validé");
    }
    return this.couriers.update(courier.id, dto);
  }

  async findInvitations(userId: string) {
    const { id } = await this.findMine(userId);
    return this.couriers.findInvitations(id);
  }

  async accept(userId: string, companyId: string) {
    const courier = await this.findMine(userId);
    if (courier.companyId)
      throw new ConflictException("Quittez d'abord votre entreprise");
    await this.couriers.acceptInvitation(companyId, courier.id);
  }

  async decline(userId: string, companyId: string) {
    const { id } = await this.findMine(userId);
    await this.couriers.deleteInvitation(companyId, id);
  }

  async leaveCompany(userId: string) {
    const courier = await this.findMine(userId);
    if ((await this.couriers.countActiveMissions(courier.id)) > 0) {
      throw new ConflictException(
        "Terminez vos missions en cours avant de quitter l'entreprise",
      );
    }
    if (!courier.companyId)
      throw new NotFoundException('Aucune entreprise à quitter');
    await this.couriers.removeFromCompany(courier.id, courier.companyId);
  }

  async setZones(userId: string, zoneIds: string[]) {
    const { id } = await this.findMine(userId);
    await this.couriers.update(id, {
      zones: { set: zoneIds.map((zoneId) => ({ id: zoneId })) },
    });
  }
}
