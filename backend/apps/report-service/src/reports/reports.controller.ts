import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import {
  CreateReportJobDto,
  CreateReportScheduleDto,
  QueryReportJobsDto,
  UpdateReportScheduleDto,
} from './dto/reports.dto.js';
import { ReportsService } from './reports.service.js';
import { requireIdentity } from './trusted-request.js';

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

@ApiTags('Reports')
@ApiBearerAuth()
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post('jobs')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Queue a report generation job' })
  async createJob(@Req() request: Request, @Body() dto: CreateReportJobDto) {
    const identity = requireIdentity(request);
    return {
      data: await this.reportsService.createJob(identity, dto),
    };
  }

  @Get('jobs')
  @ApiOperation({ summary: 'List own report jobs (admin sees all)' })
  async listJobs(@Req() request: Request, @Query() query: QueryReportJobsDto) {
    const identity = requireIdentity(request);
    const result = await this.reportsService.listJobs(identity, query);
    return { data: result.items, meta: result.meta };
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: 'Get report job status' })
  async getJob(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const identity = requireIdentity(request);
    return { data: await this.reportsService.getJob(identity, id) };
  }

  @Get('jobs/:id/download')
  @ApiOperation({ summary: 'Download completed report file' })
  async download(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const identity = requireIdentity(request);
    const result = await this.reportsService.resolveDownload(identity, id);
    response.setHeader('Cache-Control', 'no-store');
    if (result.kind === 'redirect') {
      response.redirect(HttpStatus.FOUND, result.url);
      return;
    }
    response.setHeader('Content-Type', result.mimeType);
    response.setHeader(
      'Content-Disposition',
      contentDisposition(result.fileName),
    );
    response.setHeader('Content-Length', String(result.sizeBytes));
    try {
      await pipeline(result.stream, response);
    } catch {
      if (!response.headersSent) {
        response.status(HttpStatus.INTERNAL_SERVER_ERROR).end();
      } else if (!response.writableEnded) {
        response.destroy();
      }
    }
  }

  @Delete('jobs/:id')
  @ApiOperation({ summary: 'Cancel or delete a report job and its file' })
  async deleteJob(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const identity = requireIdentity(request);
    return { data: await this.reportsService.deleteJob(identity, id) };
  }

  @Get('schedules')
  @ApiOperation({ summary: 'List report schedules' })
  async listSchedules(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    const identity = requireIdentity(request);
    const result = await this.reportsService.listSchedules(identity, query);
    return { data: result.items, meta: result.meta };
  }

  @Post('schedules')
  @ApiOperation({ summary: 'Create a report schedule' })
  async createSchedule(
    @Req() request: Request,
    @Body() dto: CreateReportScheduleDto,
  ) {
    const identity = requireIdentity(request);
    return {
      data: await this.reportsService.createSchedule(identity, dto),
    };
  }

  @Patch('schedules/:id')
  @ApiOperation({ summary: 'Update a report schedule' })
  async updateSchedule(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReportScheduleDto,
  ) {
    const identity = requireIdentity(request);
    return {
      data: await this.reportsService.updateSchedule(identity, id, dto),
    };
  }

  @Delete('schedules/:id')
  @ApiOperation({ summary: 'Delete a report schedule' })
  async deleteSchedule(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const identity = requireIdentity(request);
    return {
      data: await this.reportsService.deleteSchedule(identity, id),
    };
  }
}
