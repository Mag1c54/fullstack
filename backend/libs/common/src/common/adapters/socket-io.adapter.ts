import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';
import { buildCorsPolicy } from '../security/cors.js';

/**
 * Applies the same CORS allow-list as the HTTP server to Socket.IO handshakes.
 */
export class ConfiguredSocketIoAdapter extends IoAdapter {
  private readonly corsOrigins: string[];

  constructor(app: INestApplicationContext, corsOrigins: string[]) {
    super(app);
    this.corsOrigins = corsOrigins;
  }

  override createIOServer(port: number | undefined, options?: ServerOptions) {
    const corsPolicy = buildCorsPolicy(this.corsOrigins);
    const serverOptions = {
      ...options,
      cors: corsPolicy,
    } as ServerOptions;
    return super.createIOServer(port, serverOptions);
  }
}
