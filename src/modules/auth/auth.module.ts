import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RefreshTokensRepository } from './refresh-tokens.repository.js';
import { MessagingModule } from '../../integrations/messaging/messaging.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { OtpService } from './otp.service.js';
import { OtpRepository } from './otp.repository.js';

@Module({
  imports: [
    UsersModule,
    MessagingModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: 15 * 60 },
      }),
    }),
  ],
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    RefreshTokensRepository,
    AccountService,
    OtpService,
    OtpRepository,
  ],
})
export class AuthModule {}
