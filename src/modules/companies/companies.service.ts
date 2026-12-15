import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service.js';
import { CouriersRepository } from '../couriers/couriers.repository.js';
import { UsersRepository } from '../users/users.repository.js';
import { CompaniesRepository } from './companies.repository.js';
import * as dto from './dto/company.dto.js';

@Injectable()
export class CompaniesService {
  constructor(
    private readonly companies: CompaniesRepository,
    private readonly couriers: CouriersRepository,
    private readonly users: UsersRepository,
    private readonly cloudinary: CloudinaryService,
  ) {}

  findMine(managerId: string) {
    return this.companies.findByManager(managerId);
  }

  async findOne(id: string, managerId: string) {
    const { logoPublicId, ...company } = await this.getManaged(id, managerId);
    return company;
  }

  create(managerId: string, data: dto.CreateCompanyDto) {
    return this.companies.create({ ...data, managerId });
  }

  async update(id: string, managerId: string, data: dto.UpdateCompanyDto) {
    await this.getManaged(id, managerId);
    return this.companies.update(id, data);
  }

  async updateLogo(id: string, managerId: string, buffer: Buffer) {
    const company = await this.getManaged(id, managerId);
    const image = await this.cloudinary.uploadImage(buffer, 'laff/companies');
    const updated = await this.companies.update(id, {
      logoUrl: image.secure_url,
      logoPublicId: image.public_id,
    });
    if (company.logoPublicId)
      await this.cloudinary.delete(company.logoPublicId);
    return updated;
  }

  async invite(id: string, managerId: string, { phone }: dto.InviteCourierDto) {
    await this.getManaged(id, managerId);
    const user = await this.users.findByPhone(phone);
    const courier = user && (await this.couriers.findByUserId(user.id));
    if (!courier || courier.companyId) {
      throw new BadRequestException('Ce numéro ne peut pas être invité');
    }
    return this.couriers.invite(id, courier.id);
  }

  async findCouriers(id: string, managerId: string) {
    await this.getManaged(id, managerId);
    return this.couriers.findByCompany(id);
  }

  async removeCourier(id: string, managerId: string, courierId: string) {
    await this.getManaged(id, managerId);
    if ((await this.couriers.countActiveMissions(courierId)) > 0) {
      throw new ConflictException('Ce livreur a des missions en cours');
    }
    await this.couriers.removeFromCompany(courierId, id);
  }

  private async getManaged(id: string, managerId: string) {
    const company = await this.companies.findManaged(id, managerId);
    if (!company) throw new NotFoundException('Entreprise introuvable');
    return company;
  }

  async setZones(id: string, managerId: string, zoneIds: string[]) {
    await this.getManaged(id, managerId);
    await this.companies.update(id, {
      zones: { set: zoneIds.map((zoneId) => ({ id: zoneId })) },
    });
  }
}
