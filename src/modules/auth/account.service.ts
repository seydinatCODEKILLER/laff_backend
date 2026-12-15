import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { hash } from 'argon2';
import { UsersRepository } from '../users/users.repository.js';
import { ResetPasswordDto } from './dto/account.dto.js';
import { OtpService } from './otp.service.js';
import { RefreshTokensRepository } from './refresh-tokens.repository.js';

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly tokens: RefreshTokensRepository,
    private readonly otp: OtpService,
  ) {}

  async forgotPassword(email: string) {
    const user = await this.users.findByEmail(email.toLowerCase());
    if (user?.isActive && user.emailVerifiedAt && user.email) {
      // Sans attendre : la réponse ne révèle pas si le compte existe
      void this.otp
        .issue(user.id, user.email, 'RESET_PASSWORD')
        .catch((error) => this.logger.error(error));
    }
    return { message: 'Si ce compte existe, un code a été envoyé' };
  }

  async resetPassword({ email, code, password }: ResetPasswordDto) {
    const user = await this.users.findByEmail(email.toLowerCase());
    if (!user?.isActive || !user.emailVerifiedAt || !user.email) {
      throw new BadRequestException('Code invalide ou expiré');
    }
    await this.otp.check(user.id, user.email, 'RESET_PASSWORD', code);
    await this.users.update(user.id, { passwordHash: await hash(password) });
    await this.tokens.revokeAllForUser(user.id);
  }

  async sendVerification(userId: string) {
    const user = await this.users.findById(userId);
    if (!user?.email)
      throw new BadRequestException(
        'Ajoutez une adresse e-mail à votre profil',
      );
    if (!user.emailVerifiedAt)
      await this.otp.issue(user.id, user.email, 'VERIFY_EMAIL');
  }

  async verifyEmail(userId: string, code: string) {
    const user = await this.users.findById(userId);
    if (!user?.email)
      throw new BadRequestException('Aucune adresse à vérifier');
    await this.otp.check(user.id, user.email, 'VERIFY_EMAIL', code);
    await this.users.update(user.id, { emailVerifiedAt: new Date() });
  }
}
