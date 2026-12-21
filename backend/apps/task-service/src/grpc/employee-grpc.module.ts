import { Global, Module } from '@nestjs/common';
import { EmployeeGrpcClient } from './employee-grpc.client.js';

@Global()
@Module({
  providers: [EmployeeGrpcClient],
  exports: [EmployeeGrpcClient],
})
export class EmployeeGrpcModule {}
