import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AccountService } from './account.service.js';
import {
  CurrentUser,
  Public,
  type AuthUser,
} from './decorators/auth.decorators.js';
import {
  ForgotPasswordDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/account.dto.js';

@Throttle({ default: { limit: 5, ttl: 60_000 } })
@Controller('auth')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Public()
  @Post('password/forgot')
  @HttpCode(200)
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.account.forgotPassword(dto.email);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(204)
  reset(@Body() dto: ResetPasswordDto) {
    return this.account.resetPassword(dto);
  }

  @ApiBearerAuth()
  @Post('email/send-code')
  @HttpCode(204)
  send(@CurrentUser() user: AuthUser) {
    return this.account.sendVerification(user.id);
  }

  @ApiBearerAuth()
  @Post('email/verify')
  @HttpCode(204)
  verify(@CurrentUser() user: AuthUser, @Body() dto: VerifyEmailDto) {
    return this.account.verifyEmail(user.id, dto.code);
  }
}
