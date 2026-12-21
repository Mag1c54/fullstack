import { All, Controller, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { ProxyService } from './proxy.service.js';

@Public()
@Controller()
export class ProxyController {
  constructor(private readonly proxyService: ProxyService) {}

  @All('*path')
  async proxy(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.proxyService.proxy(request, response);
  }
}
