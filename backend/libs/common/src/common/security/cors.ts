export interface CorsPolicy {
  origin: true | string[];
  credentials: boolean;
}

/**
 * Builds a safe CORS policy from the configured allow-list.
 *
 * When `CORS_ORIGIN=*` the server reflects the request origin. Browsers reject
 * `Access-Control-Allow-Origin: *` together with credentials, so credentials
 * are only enabled for an explicit origin allow-list. This API authenticates
 * with `Authorization: Bearer` headers and does not rely on cross-site cookies.
 */
export function buildCorsPolicy(corsOrigins: string[]): CorsPolicy {
  const allowAnyOrigin = corsOrigins.includes('*');

  return {
    origin: allowAnyOrigin ? true : [...corsOrigins],
    credentials: !allowAnyOrigin,
  };
}
