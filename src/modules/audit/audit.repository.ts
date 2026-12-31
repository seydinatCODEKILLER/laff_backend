import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ListAuditLogsDto } from './dto/audit.dto.js';

const PAGE_MAX = 100;

@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.AuditLogUncheckedCreateInput) {
    return this.prisma.auditLog.create({ data });
  }

  /** Rôle de l'auteur au moment de l'action (null si système ou introuvable). */
  async findActorRole(userId: string): Promise<Role | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role ?? null;
  }

  /** Noms des auteurs d'une page, pour l'affichage dans le tableau admin. */
  findActorNames(ids: string[]) {
    return this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true },
    });
  }

  private buildWhere({
    action,
    targetType,
    targetId,
    actorId,
    q,
    from,
    to,
  }: ListAuditLogsDto) {
    const createdAt: Prisma.DateTimeFilter | undefined =
      from || to
        ? {
            ...(from && { gte: new Date(from) }),
            ...(to && { lt: new Date(to) }),
          }
        : undefined;
    return {
      ...(action && { action }),
      ...(targetType && { targetType }),
      ...(targetId && { targetId }),
      ...(actorId && { actorId }),
      ...(q && {
        description: { contains: q, mode: 'insensitive' as const },
      }),
      ...(createdAt && { createdAt }),
    };
  }

  async findMany(filters: ListAuditLogsDto) {
    const where = this.buildWhere(filters);
    const limit = Math.min(filters.limit, PAGE_MAX);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: (filters.page - 1) * limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return [items, total] as const;
  }
}
