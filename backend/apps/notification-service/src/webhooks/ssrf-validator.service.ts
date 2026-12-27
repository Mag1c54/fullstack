import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lookup } from 'node:dns/promises';
import { SsrfError, isBlockedIp, parseSafeWebhookUrl } from './ssrf.js';

export interface ValidatedTarget {
  url: URL;
  address: string;
  family: number;
}

@Injectable()
export class SsrfValidatorService {
  constructor(private readonly configService: ConfigService) {}

  private get options() {
    return {
      allowHttp: this.configService.get<boolean>('webhooks.allowHttp') ?? false,
      allowPrivateHosts:
        this.configService.get<boolean>('webhooks.allowPrivateHosts') ?? false,
    };
  }

  validateUrlSyntax(raw: string): URL {
    try {
      return parseSafeWebhookUrl(raw, this.options).url;
    } catch (error) {
      if (error instanceof SsrfError) {
        throw new BadRequestException(error.message);
      }
      throw new BadRequestException('Webhook URL is invalid');
    }
  }

  async validateTarget(raw: string): Promise<ValidatedTarget> {
    const url = parseSafeWebhookUrl(raw, this.options).url;
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const options = this.options;
    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new SsrfError(
        'Webhook host could not be resolved',
        'DNS_NOT_RESOLVED',
      );
    }
    if (addresses.length === 0) {
      throw new SsrfError(
        'Webhook host could not be resolved',
        'DNS_NOT_RESOLVED',
      );
    }
    if (!options.allowPrivateHosts) {
      for (const entry of addresses) {
        if (isBlockedIp(entry.address)) {
          throw new SsrfError(
            'Webhook URL resolves to a private or reserved address',
            'URL_PRIVATE_ADDRESS',
          );
        }
      }
    }
    const pinned = addresses[0];
    return {
      url,
      address: pinned.address,
      family: pinned.family,
    };
  }
}
