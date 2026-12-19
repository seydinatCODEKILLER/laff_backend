import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly from: string;
  private readonly transport;

  constructor(config: ConfigService) {
    const port = Number(config.getOrThrow('MAIL_PORT'));
    const user = config.getOrThrow<string>('MAIL_USER');
    this.from = `LAFF <${user}>`;
    this.transport = createTransport({
      host: config.getOrThrow<string>('MAIL_HOST'),
      port,
      secure: port === 465,
      auth: { user, pass: config.getOrThrow<string>('MAIL_PASSWORD') },
    });
  }

  async send(to: string, subject: string, text: string, html?: string) {
    await this.transport.sendMail({ from: this.from, to, subject, text, html });
  }
}