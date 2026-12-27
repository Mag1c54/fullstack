import { isIP } from 'node:net';

export interface SsrfCheckOptions {
  allowHttp: boolean;
  allowPrivateHosts: boolean;
}

export interface SafeUrl {
  url: URL;
}

export class SsrfError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'SsrfError';
  }
}

function ipv4ToBytes(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const value = Number(part);
    if (value < 0 || value > 255) {
      return null;
    }
    bytes.push(value);
  }
  return bytes;
}

function isBlockedIpv4Bytes(b: number[]): boolean {
  const [a, b1, b2] = b;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b1 >= 64 && b1 <= 127) return true; // CGNAT 100.64/10
  if (a === 127) return true; // loopback
  if (a === 169 && b1 === 254) return true; // link-local + metadata
  if (a === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16/12
  if (a === 192 && b1 === 0 && b2 === 0) return true; // IETF 192.0.0.0/24
  if (a === 192 && b1 === 0 && b2 === 2) return true; // TEST-NET-1
  if (a === 192 && b1 === 168) return true; // private
  if (a === 192 && b1 === 88 && b2 === 99) return true; // 6to4 relay 192.88.99/24
  if (a === 198 && (b1 === 18 || b1 === 19)) return true; // benchmarking
  if (a === 198 && b1 === 51 && b2 === 100) return true; // TEST-NET-2
  if (a === 203 && b1 === 0 && b2 === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function ipv6ToBytes(ip: string): number[] | null {
  let address = ip.toLowerCase();
  const zoneIndex = address.indexOf('%');
  if (zoneIndex !== -1) {
    address = address.slice(0, zoneIndex);
  }
  let ipv4Tail: number[] | null = null;
  const lastColon = address.lastIndexOf(':');
  if (lastColon !== -1 && address.slice(lastColon + 1).includes('.')) {
    ipv4Tail = ipv4ToBytes(address.slice(lastColon + 1));
    if (!ipv4Tail) {
      return null;
    }
    address = `${address.slice(0, lastColon + 1)}0:0`;
  }
  const halves = address.split('::');
  if (halves.length > 2) {
    return null;
  }
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) {
    return null;
  }
  if (missing < 0) {
    return null;
  }
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (groups.length !== 8) {
    return null;
  }
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) {
      return null;
    }
    const value = Number.parseInt(group, 16);
    bytes.push((value >> 8) & 0xff, value & 0xff);
  }
  if (ipv4Tail) {
    bytes[12] = ipv4Tail[0];
    bytes[13] = ipv4Tail[1];
    bytes[14] = ipv4Tail[2];
    bytes[15] = ipv4Tail[3];
  }
  return bytes;
}

function isBlockedIpv6Bytes(b: number[]): boolean {
  const allZero = b.every((byte) => byte === 0);
  if (allZero) return true; // ::
  const isLoopback = b.slice(0, 15).every((byte) => byte === 0) && b[15] === 1;
  if (isLoopback) return true; // ::1
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) return true; // fec0::/10 site-local
  if (b[0] === 0xff) return true; // multicast
  if (
    b[0] === 0x01 &&
    b[1] === 0x00 &&
    b.slice(2, 8).every((byte) => byte === 0)
  ) {
    return true; // 100::/64 discard-only
  }
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) {
    return true; // 2001::/32 Teredo
  }
  if (b[0] === 0x20 && b[1] === 0x02) return true; // 2002::/16 6to4
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) {
    return true; // 2001:db8::/32 documentation
  }
  const isIpv4Compatible = b.slice(0, 12).every((byte) => byte === 0);
  if (isIpv4Compatible) {
    return true; // ::/96 (deprecated IPv4-compatible incl. ::a.b.c.d)
  }
  const isMapped =
    b.slice(0, 10).every((byte) => byte === 0) &&
    b[10] === 0xff &&
    b[11] === 0xff;
  if (isMapped) {
    return isBlockedIpv4Bytes(b.slice(12));
  }
  const isNat64 =
    b[0] === 0x00 &&
    b[1] === 0x64 &&
    b[2] === 0xff &&
    b[3] === 0x9b &&
    b.slice(4, 12).every((byte) => byte === 0);
  if (isNat64) {
    return isBlockedIpv4Bytes(b.slice(12));
  }
  const isNat64Local =
    b[0] === 0x00 &&
    b[1] === 0x64 &&
    b[2] === 0xff &&
    b[3] === 0x9b &&
    b[4] === 0x00 &&
    b[5] === 0x01;
  if (isNat64Local) {
    return true; // 64:ff9b:1::/48 local-use NAT64
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const bytes = ipv4ToBytes(ip);
    return bytes ? isBlockedIpv4Bytes(bytes) : true;
  }
  if (family === 6) {
    const bytes = ipv6ToBytes(ip);
    return bytes ? isBlockedIpv6Bytes(bytes) : true;
  }
  return true;
}

export function parseSafeWebhookUrl(
  raw: string,
  options: SsrfCheckOptions,
): SafeUrl {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfError('Webhook URL is invalid', 'URL_INVALID');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new SsrfError('Webhook URL must use http or https', 'URL_SCHEME');
  }
  if (url.protocol === 'http:' && !options.allowHttp) {
    throw new SsrfError('Webhook URL must use https', 'URL_INSECURE');
  }
  if (url.username || url.password) {
    throw new SsrfError(
      'Webhook URL must not contain credentials',
      'URL_CREDENTIALS',
    );
  }
  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!hostname) {
    throw new SsrfError('Webhook URL has no host', 'URL_NO_HOST');
  }
  if (hostname.includes('%')) {
    throw new SsrfError('Webhook URL host is invalid', 'URL_INVALID_HOST');
  }
  if (!options.allowPrivateHosts) {
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.localdomain') ||
      hostname.endsWith('.home.arpa') ||
      hostname.endsWith('.lan') ||
      hostname.endsWith('.intranet') ||
      hostname.endsWith('.corp')
    ) {
      throw new SsrfError(
        'Webhook URL points to a private host',
        'URL_PRIVATE_HOST',
      );
    }
    if (!isIP(hostname) && !hostname.includes('.')) {
      throw new SsrfError(
        'Webhook URL points to a private host',
        'URL_PRIVATE_HOST',
      );
    }
    if (isIP(hostname) && isBlockedIp(hostname)) {
      throw new SsrfError(
        'Webhook URL points to a private or reserved address',
        'URL_PRIVATE_ADDRESS',
      );
    }
  }
  return { url };
}
