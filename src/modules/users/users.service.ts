import { Injectable, NotFoundException } from '@nestjs/common';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async updateProfile(id: string, { email, ...data }: UpdateProfileDto) {
    const user = await this.usersRepository.findById(id);
    const newEmail = email?.toLowerCase();
    const changed = newEmail !== undefined && newEmail !== user?.email;

    return this.usersRepository.update(id, {
      ...data,
      ...(changed && { email: newEmail, emailVerifiedAt: null }),
    });
  }

  async updateAvatar(id: string, buffer: Buffer) {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('Utilisateur introuvable');

    const image = await this.cloudinary.uploadImage(buffer, 'laff/avatars');
    const updated = await this.usersRepository.update(id, {
      avatarUrl: image.secure_url,
      avatarPublicId: image.public_id,
    });

    if (user.avatarPublicId) await this.cloudinary.delete(user.avatarPublicId);
    return updated;
  }
}
