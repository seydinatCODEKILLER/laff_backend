import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';
import { UsersRepository } from '../users/users.repository.js';
import { RefreshTokensRepository } from './refresh-tokens.repository.js';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const REFRESH_TTL = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly refreshTokensRepository: RefreshTokensRepository,
    private readonly jwt: JwtService,
  ) {}

  async register({ password, email, ...data }: RegisterDto) {
    const user = await this.usersRepository.create({
      ...data,
      email: email?.toLowerCase(),
      passwordHash: await hash(password),
    });
    return this.issueTokens(user.id);
  }

  async login({ phone, password }: LoginDto) {
    const user = await this.usersRepository.findByPhone(phone);
    if (!user?.isActive || !(await verify(user.passwordHash, password))) {
      throw new UnauthorizedException('Identifiants invalides');
    }
    return this.issueTokens(user.id);
  }

  async refresh(token: string) {
    const stored = await this.refreshTokensRepository.findByHash(sha256(token));
    if (!stored || stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException();
    }

    const revoked = await this.refreshTokensRepository.revokeById(stored.id);
    if (!revoked) throw new UnauthorizedException();

    return this.issueTokens(stored.userId);
  }

  async logout(token: string) {
    await this.refreshTokensRepository.revokeByHash(sha256(token));
  }

  me(id: string) {
    return this.usersRepository.findProfile(id);
  }

  private async issueTokens(userId: string) {
    const refreshToken = randomBytes(48).toString('hex');
    await this.refreshTokensRepository.create(
      userId,
      sha256(refreshToken),
      new Date(Date.now() + REFRESH_TTL),
    );
    return {
      accessToken: await this.jwt.signAsync({ sub: userId }),
      refreshToken,
    };
  }
}
