import {
  Controller,
  Get,
  Headers,
  Query,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { UsersService } from './users.service.js';

@ApiTags('Internal Users')
@Controller({ path: 'internal/users', version: VERSION_NEUTRAL })
export class InternalUsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('audience')
  @ApiOperation({
    summary: 'Resolve email audience by roles (service-to-service)',
  })
  async audience(
    @Headers('x-internal-token') token: string | undefined,
    @Query('roles') roles?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    const roleList = roles
      ? roles
          .split(',')
          .map((role) => role.trim())
          .filter((role) => role.length > 0)
      : undefined;
    const data = await this.usersService.findAudience({
      roles: roleList,
      activeOnly: activeOnly !== 'false',
    });
    return { data };
  }
}
