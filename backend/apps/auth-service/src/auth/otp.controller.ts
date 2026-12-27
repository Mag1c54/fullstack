import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { MfaService } from '../otp/mfa.service.js';
import { OtpService } from '../otp/otp.service.js';
import { UsersService } from '../users/users.service.js';
import { AuthService, type MfaChallengeResponse } from './auth.service.js';
import type { AuthResponseDto } from './dto/auth-response.dto.js';
import { RequestOtpDto, VerifyOtpDto } from '../otp/dto/otp.dto.js';

@ApiTags('OTP')
@Controller({ path: 'auth/otp', version: '1' })
export class OtpController {
  constructor(
    private readonly otpService: OtpService,
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
    private readonly mfaService: MfaService,
  ) {}

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('request')
  @ApiOperation({ summary: 'Request an email or SMS verification code' })
  async request(
    @Body() dto: RequestOtpDto,
    @Req() request: RequestWithContext,
  ) {
    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    const email = dto.email?.trim().toLowerCase();
    const phone = dto.phone?.trim();

    if (dto.channel === 'email' && !email) {
      throw new BadRequestException('Email is required for the email channel');
    }
    if (dto.channel === 'sms' && !phone) {
      throw new BadRequestException('Phone is required for the SMS channel');
    }

    if (dto.purpose === 'login') {
      if (!email) {
        throw new BadRequestException('Email is required for login OTP');
      }
      const user = await this.usersService.findByEmail(email);
      if (!user || !user.isActive) {
        return {
          message: 'If the account exists, a verification code has been sent.',
        };
      }
      if (dto.channel === 'sms') {
        if (!user.phone) {
          throw new BadRequestException(
            'Phone number is not set for this account',
          );
        }
        return this.otpService.requestCode({
          channel: 'sms',
          purpose: 'login',
          subject: String(user.id),
          phone: user.phone,
          name: user.name,
          ip,
        });
      }
      return this.otpService.requestCode({
        channel: 'email',
        purpose: 'login',
        subject: String(user.id),
        email: user.email,
        name: user.name,
        ip,
      });
    }

    if (dto.purpose === 'email_verify') {
      if (!email) {
        throw new BadRequestException('Email is required to verify an email');
      }
      return this.otpService.requestCode({
        channel: 'email',
        purpose: 'email_verify',
        subject: email,
        email,
        ip,
      });
    }

    if (!phone) {
      throw new BadRequestException('Phone is required to verify a phone');
    }
    return this.otpService.requestCode({
      channel: 'sms',
      purpose: 'phone_verify',
      subject: phone,
      phone,
      ip,
    });
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('verify')
  @ApiOperation({ summary: 'Verify an OTP code (login purpose issues tokens)' })
  async verify(
    @Body() dto: VerifyOtpDto,
  ): Promise<
    AuthResponseDto | MfaChallengeResponse | { verified: true; purpose: string }
  > {
    const email = dto.email?.trim().toLowerCase();
    const phone = dto.phone?.trim();

    if (dto.purpose === 'login') {
      if (!email) {
        throw new BadRequestException('Email is required for login OTP');
      }
      const user = await this.usersService.findByEmail(email);
      if (!user) {
        throw new BadRequestException('Invalid or expired verification code');
      }
      await this.otpService.verifyCode({
        purpose: 'login',
        subject: String(user.id),
        code: dto.code,
      });
      if (!user.isActive) {
        throw new UnauthorizedException('This account is disabled');
      }
      if (await this.mfaService.isEnabled(user.id)) {
        const challengeToken = await this.mfaService.createChallenge(user.id);
        return { mfaRequired: true, challengeToken };
      }
      return this.authService.issueTokensForUser(user);
    }

    if (dto.purpose === 'email_verify') {
      if (!email) {
        throw new BadRequestException('Email is required');
      }
      await this.otpService.verifyCode({
        purpose: 'email_verify',
        subject: email,
        code: dto.code,
      });
      return { verified: true, purpose: dto.purpose };
    }

    if (!phone) {
      throw new BadRequestException('Phone is required');
    }
    await this.otpService.verifyCode({
      purpose: 'phone_verify',
      subject: phone,
      code: dto.code,
    });
    return { verified: true, purpose: dto.purpose };
  }
}
