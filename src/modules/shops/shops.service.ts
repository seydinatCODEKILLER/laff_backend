import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service.js';
import { UsersRepository } from '../users/users.repository.js';
import * as dto from './dto/shop.dto.js';
import { PickupPointsRepository } from './pickup-points.repository.js';
import { ShopsRepository } from './shops.repository.js';

@Injectable()
export class ShopsService {
  constructor(
    private readonly shops: ShopsRepository,
    private readonly points: PickupPointsRepository,
    private readonly users: UsersRepository,
    private readonly cloudinary: CloudinaryService,
  ) {}

  findAll(userId: string) {
    return this.shops.findAll(userId);
  }

  async findOne(shopId: string, userId: string) {
    const { logoPublicId, ...shop } = await this.getAccessible(shopId, userId);
    return shop;
  }

  create(ownerId: string, data: dto.CreateShopDto) {
    return this.shops.create({ ...data, ownerId });
  }

  async update(shopId: string, userId: string, data: dto.UpdateShopDto) {
    await this.getOwned(shopId, userId);
    return this.shops.update(shopId, data);
  }

  async updateLogo(shopId: string, userId: string, buffer: Buffer) {
    const shop = await this.getOwned(shopId, userId);
    const image = await this.cloudinary.uploadImage(buffer, 'laff/shops');
    const updated = await this.shops.update(shopId, {
      logoUrl: image.secure_url,
      logoPublicId: image.public_id,
    });
    if (shop.logoPublicId) await this.cloudinary.delete(shop.logoPublicId);
    return updated;
  }

  async findMembers(shopId: string, userId: string) {
    await this.getOwned(shopId, userId);
    return this.shops.findMembers(shopId);
  }

  async addMember(shopId: string, userId: string, { phone }: dto.AddMemberDto) {
    const shop = await this.getOwned(shopId, userId);
    const member = await this.users.findByPhone(phone);
    if (!member || member.role !== 'MERCHANT' || member.id === shop.ownerId) {
      throw new BadRequestException('Ce numéro ne peut pas être ajouté');
    }
    return this.shops.addMember(shopId, member.id);
  }

  async removeMember(shopId: string, userId: string, memberId: string) {
    await this.getOwned(shopId, userId);
    await this.shops.removeMember(shopId, memberId);
  }

  async findPoints(shopId: string, userId: string) {
    await this.getAccessible(shopId, userId);
    return this.points.findByShop(shopId);
  }

  async createPoint(
    shopId: string,
    userId: string,
    data: dto.CreatePickupPointDto,
  ) {
    await this.getAccessible(shopId, userId);
    return this.points.create({ ...data, shopId });
  }

  async updatePoint(
    shopId: string,
    userId: string,
    pointId: string,
    data: dto.UpdatePickupPointDto,
  ) {
    await this.getAccessible(shopId, userId);
    return this.points.update(pointId, shopId, data);
  }

  async deletePoint(shopId: string, userId: string, pointId: string) {
    await this.getAccessible(shopId, userId);
    await this.points.delete(pointId, shopId);
  }

  private async getAccessible(shopId: string, userId: string) {
    const shop = await this.shops.findAccessible(shopId, userId);
    if (!shop) throw new NotFoundException('Boutique introuvable');
    return shop;
  }

  private async getOwned(shopId: string, userId: string) {
    const shop = await this.getAccessible(shopId, userId);
    if (shop.ownerId !== userId)
      throw new ForbiddenException('Réservé au propriétaire');
    return shop;
  }
}
