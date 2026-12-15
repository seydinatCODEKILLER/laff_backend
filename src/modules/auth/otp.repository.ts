import { Injectable } from '@nestjs/common';
import { OtpPurpose, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class OtpRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLatest(userId: string, purpose: OtpPurpose) {
    return this.prisma.otpCode.findFirst({
      where: { userId, purpose },
      orderBy: { createdAt: 'desc' },
    });
  }

  replace(data: Prisma.OtpCodeUncheckedCreateInput) {
    return this.prisma.$transaction([
      this.prisma.otpCode.updateMany({
        where: { userId: data.userId, purpose: data.purpose, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.otpCode.create({ data }),
    ]);
  }

  async useAttempt(id: string) {
    const { count } = await this.prisma.otpCode.updateMany({
      where: {
        id,
        usedAt: null,
        attempts: { lt: 5 },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    return count === 1;
  }

  async consume(id: string) {
    const { count } = await this.prisma.otpCode.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: new Date() },
    });
    return count === 1;
  }
}
