import { Injectable } from '@nestjs/common';
import { Prisma, type Role } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface UserFilters {
  q?: string;
  role?: Role;
  status?: 'active' | 'suspended';
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByPhone(phone: string) {
    return this.prisma.user.findUnique({ where: { phone } });
  }

  findProfile(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      omit: { passwordHash: true, avatarPublicId: true },
    });
  }

  update(id: string, data: Prisma.UserUpdateInput) {
    return this.prisma.user.update({
      where: { id },
      data,
      omit: { passwordHash: true, avatarPublicId: true },
    });
  }

  create(data: Prisma.UserCreateInput) {
    return this.prisma.user.create({ data });
  }

  /**
   * Chaque mot de la recherche doit se retrouver dans le nom, le téléphone ou
   * l'e-mail : « awa diop » trouve Awa Diop, « 77 123 » trouve +221771234567.
   */
  private filters(filters: UserFilters): Prisma.UserWhereInput {
    const words = (filters.q ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
    return {
      ...(filters.role && { role: filters.role }),
      ...(filters.status && { isActive: filters.status === 'active' }),
      ...(words.length > 0 && {
        AND: words.map((word) => ({
          OR: [
            { firstName: { contains: word, mode: 'insensitive' as const } },
            { lastName: { contains: word, mode: 'insensitive' as const } },
            { email: { contains: word, mode: 'insensitive' as const } },
            { phone: { contains: word } },
          ],
        })),
      }),
    };
  }

  findMany(page: number, limit: number, filters: UserFilters = {}) {
    const where = this.filters(filters);
    return this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        omit: { passwordHash: true, avatarPublicId: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }
}
