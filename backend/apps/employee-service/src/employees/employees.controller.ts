import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import { StorageService } from '@app/common/storage/storage.service.js';
import { detectImageType } from '@app/common/storage/image-type.js';
import { UserRole } from '@app/common/common/enums/user-role.enum.js';
import { EmployeesService } from './employees.service.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { QueryEmployeesDto } from './dto/query-employees.dto.js';
import { UpdateEmployeeDto } from './dto/update-employee.dto.js';

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

@ApiTags('Employees')
@ApiBearerAuth()
@Controller({ path: 'employees', version: '1' })
export class EmployeesController {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly storageService: StorageService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Create an employee' })
  create(@Body() dto: CreateEmployeeDto) {
    return this.employeesService.create(dto);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({
    summary: 'List employees with pagination/filter/sort (cached in Redis)',
  })
  findAll(@Query() query: QueryEmployeesDto) {
    return this.employeesService.findAll(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Get employee by id (cached in Redis)' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Update an employee' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Delete an employee' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.remove(id);
  }

  @Post(':id/image')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({
    summary:
      'Upload employee image to an S3-compatible bucket and store imageKey',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { image: { type: 'string', format: 'binary' } },
      required: ['image'],
    },
  })
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
          cb(
            new BadRequestException(
              'Only jpeg/png/webp/gif images are allowed',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile()
    file?: {
      originalname: string;
      mimetype: string;
      buffer: Buffer;
      size: number;
    },
  ) {
    if (!file) {
      throw new BadRequestException(
        'Image file is required (field name: image)',
      );
    }

    const detected = detectImageType(file.buffer);
    if (!detected) {
      throw new BadRequestException(
        'Only valid jpeg/png/webp/gif images are allowed',
      );
    }

    // Never trust the client-provided filename or declared MIME type: store the
    // content type and extension derived from the actual file signature.
    const safeFile = {
      ...file,
      mimetype: detected.mime,
      originalname: `image${detected.extension}`,
    };

    const employee = await this.employeesService.findEntityOrFail(id);

    // Best-effort cleanup of previous image (does not fail the upload).
    if (employee.imageKey) {
      try {
        await this.storageService.delete(employee.imageKey);
      } catch {
        // ignore; orphan cleanup can be handled separately
      }
    }

    const uploaded = await this.storageService.upload(
      safeFile,
      `employees/${id}`,
    );
    const updated = await this.employeesService.setImageKey(id, uploaded.key);

    return {
      employee: updated,
      image: {
        key: uploaded.key,
        url: uploaded.url,
      },
    };
  }

  @Delete(':id/image')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Delete employee image from S3 and clear imageKey' })
  async deleteImage(@Param('id', ParseIntPipe) id: number) {
    const employee = await this.employeesService.findEntityOrFail(id);

    if (employee.imageKey) {
      await this.storageService.delete(employee.imageKey);
    }

    const updated = await this.employeesService.setImageKey(id, null);
    return { employee: updated, image: null };
  }
}
