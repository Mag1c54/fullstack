import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepartmentsModule } from '../departments/departments.module.js';
import { Employee } from './employee.entity.js';
import { EmployeeGrpcController } from './employee.grpc.controller.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { EmployeeInternalReportsController } from './internal-reports.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([Employee]), DepartmentsModule],
  controllers: [
    EmployeesController,
    EmployeeGrpcController,
    EmployeeInternalReportsController,
  ],
  providers: [EmployeesService],
  exports: [EmployeesService, TypeOrmModule],
})
export class EmployeesModule {}
