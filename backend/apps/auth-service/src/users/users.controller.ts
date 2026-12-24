import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { QueryUsersDto } from './dto/query-users.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserRole } from './user-role.enum.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List users with pagination, filtering, search and sorting (admin only)',
  })
  @ApiOkResponse({ description: 'Paginated list of users' })
  async findAll(@Query() query: QueryUsersDto) {
    const result = await this.usersService.findAll(query);
    return { data: result.items, meta: result.meta };
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the currently authenticated user' })
  @ApiOkResponse({ description: 'Current user profile' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.usersService.findByIdOrFail(user.id) };
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update the current user profile' })
  @ApiOkResponse({ description: 'Updated current user profile' })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
    @Req() request: RequestWithContext,
  ) {
    const updated = await this.usersService.updateProfile(user.id, dto);
    await this.auditService.log({
      action: 'user.profile_updated',
      actorId: user.id,
      entityType: 'user',
      entityId: user.id,
      requestId: request.requestId,
      metadata: { fields: Object.keys(dto) },
    });

    return { data: updated };
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get a user by id (admin only)' })
  @ApiOkResponse({ description: 'User details' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.usersService.findByIdOrFail(id) };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a user with a role (admin only)' })
  @ApiCreatedResponse({ description: 'Created user' })
  async create(@Body() dto: CreateUserDto, @Req() request: RequestWithContext) {
    const user = await this.usersService.create(dto);
    await this.auditService.log({
      action: 'user.created',
      actorId: request.user?.id,
      entityType: 'user',
      entityId: user.id,
      requestId: request.requestId,
      metadata: { email: user.email, role: user.role },
    });

    return { data: user };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update a user (admin only)' })
  @ApiOkResponse({ description: 'Updated user' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
    @Req() request: RequestWithContext,
  ) {
    const user = await this.usersService.update(id, dto, request.user?.id);
    await this.auditService.log({
      action: 'user.updated',
      actorId: request.user?.id,
      entityType: 'user',
      entityId: user.id,
      requestId: request.requestId,
      metadata: { fields: Object.keys(dto) },
    });

    return { data: user };
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Deactivate a user (admin only, soft delete)' })
  @ApiOkResponse({ description: 'Deactivated user' })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithContext,
  ) {
    const user = await this.usersService.deactivate(id, actor.id);
    await this.auditService.log({
      action: 'user.deactivated',
      actorId: actor.id,
      entityType: 'user',
      entityId: id,
      requestId: request.requestId,
    });

    return { data: user };
  }
}
