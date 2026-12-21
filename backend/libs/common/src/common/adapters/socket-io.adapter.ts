import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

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
    const origin = this.corsOrigins.includes('*') ? true : this.corsOrigins;
    const serverOptions = {
      ...options,
      cors: { origin, credentials: true },
    } as ServerOptions;
    return super.createIOServer(port, serverOptions);
  }
}
