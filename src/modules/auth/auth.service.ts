import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const REFRESH_TTL = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register({ password, email, ...data }: RegisterDto) {
    const user = await this.prisma.user.create({
      data: {
        ...data,
        email: email?.toLowerCase(),
        passwordHash: await hash(password),
      },
    });
    return this.issueTokens(user.id);
  }

  async login({ phone, password }: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user?.isActive || !(await verify(user.passwordHash, password))) {
      throw new UnauthorizedException('Identifiants invalides');
    }
    return this.issueTokens(user.id);
  }

  async refresh(token: string) {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!stored || stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException();
    }
    
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new UnauthorizedException();
    return this.issueTokens(stored.userId);
  }

  async logout(token: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  me(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      omit: { passwordHash: true },
    });
  }

  private async issueTokens(userId: string) {
    const refreshToken = randomBytes(48).toString('hex');
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL),
      },
    });
    return {
      accessToken: await this.jwt.signAsync({ sub: userId }),
      refreshToken,
    };
  }
}
