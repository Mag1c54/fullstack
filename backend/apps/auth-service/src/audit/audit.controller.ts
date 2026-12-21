import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import { UserRole } from '../users/user-role.enum.js';
import { AuditService } from './audit.service.js';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto.js';

@ApiTags('Audit logs')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller({ path: 'audit-logs', version: '1' })
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'List important system events (admin only)' })
  @ApiOkResponse({ description: 'Paginated audit log entries' })
  async findAll(@Query() query: QueryAuditLogsDto) {
    const result = await this.auditService.findAll(query);
    return { data: result.items, meta: result.meta };
  }
}
