import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import { MfaService } from '../otp/mfa.service.js';
import {
  DisableMfaDto,
  EnableMfaDto,
  VerifyMfaDto,
} from '../otp/dto/mfa.dto.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import type { AuthResponseDto } from './dto/auth-response.dto.js';

@ApiTags('MFA')
@Controller({ path: 'auth/mfa', version: '1' })
export class MfaController {
  constructor(
    private readonly mfaService: MfaService,
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  @Get('status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get MFA status for the current user' })
  async status(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.mfaService.getStatus(user.id) };
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start TOTP MFA setup and get QR code' })
  async setup(@CurrentUser() user: AuthenticatedUser) {
    const result = await this.mfaService.setup(user.id, user.email);
    return { data: result };
  }

  @Post('enable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Enable MFA after confirming a TOTP code' })
  async enable(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: EnableMfaDto,
  ) {
    return { data: await this.mfaService.enable(user.id, dto.code) };
  }

  @Post('disable')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Disable MFA with password and current code' })
  async disable(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DisableMfaDto,
  ) {
    return {
      data: await this.mfaService.disable(user.id, dto.password, dto.code),
    };
  }

  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange an MFA challenge and code for tokens' })
  async verify(@Body() dto: VerifyMfaDto): Promise<AuthResponseDto> {
    const userId = await this.mfaService.verifyChallenge(
      dto.challengeToken,
      dto.code,
    );
    const user = await this.usersService.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('This account is disabled');
    }
    return this.authService.issueTokensForUser(user);
  }
}
