import { BadRequestException, Injectable } from '@nestjs/common';
import { hash, verify } from 'argon2';
import { randomInt } from 'node:crypto';
import { OtpPurpose } from '../../generated/prisma/client.js';
import { MailService } from '../../integrations/messaging/mail.service.js';
import { OtpRepository } from './otp.repository.js';

@Injectable()
export class OtpService {
  constructor(
    private readonly codes: OtpRepository,
    private readonly mail: MailService,
  ) {}

  async issue(userId: string, email: string, purpose: OtpPurpose) {
    const latest = await this.codes.findLatest(userId, purpose);
    if (
      latest?.email === email &&
      Date.now() - latest.createdAt.getTime() < 60_000
    )
      return;

    const code = String(randomInt(1_000_000)).padStart(6, '0');
    await this.codes.replace({
      userId,
      email,
      purpose,
      codeHash: await hash(code),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });
    await this.mail.send(
      email,
      'Votre code LAFF',
      `Votre code : ${code}\nIl expire dans 10 minutes.`,
    );
  }

  async check(
    userId: string,
    email: string,
    purpose: OtpPurpose,
    code: string,
  ) {
    const latest = await this.codes.findLatest(userId, purpose);
    const valid =
      latest?.email === email &&
      (await this.codes.useAttempt(latest.id)) &&
      (await verify(latest.codeHash, code)) &&
      (await this.codes.consume(latest.id));
    if (!valid) throw new BadRequestException('Code invalide ou expiré');
  }
}
