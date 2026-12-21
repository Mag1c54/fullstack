import type { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';

export type ProbeResult = 'up' | 'down' | 'not_configured';

export interface HealthProbe {
  key: string;
  probe: () => Promise<ProbeResult>;
}

export interface EvaluatedHealth {
  healthy: boolean;
  status: 'ok' | 'degraded' | 'error';
  values: Record<string, ProbeResult>;
  terminus: Record<string, unknown>;
}

/**
 * Runs dependency probes through Terminus so every service exposes consistent
 * health semantics. A `not_configured` dependency (for example optional S3 or
 * disabled Kafka) is reported in the payload but does not fail the service.
 */
export async function evaluateServiceHealth(
  healthCheckService: HealthCheckService,
  healthIndicatorService: HealthIndicatorService,
  entries: HealthProbe[],
): Promise<EvaluatedHealth> {
  const evaluated = await Promise.all(
    entries.map(async (entry) => {
      let result: ProbeResult;
      try {
        result = await entry.probe();
      } catch {
        result = 'down';
      }
      return { ...entry, result };
    }),
  );

  const values = Object.fromEntries(
    evaluated.map((entry) => [entry.key, entry.result]),
  ) as Record<string, ProbeResult>;

  const indicators = evaluated.map((entry) => () => {
    const check = healthIndicatorService.check(entry.key);
    if (entry.result === 'up') {
      return check.up();
    }
    if (entry.result === 'not_configured') {
      return check.up({ configured: false });
    }
    return check.down('dependency is unavailable');
  });

  try {
    const result = await healthCheckService.check(indicators);
    return {
      healthy: true,
      status: result.status === 'ok' ? 'ok' : 'degraded',
      values,
      terminus: result as unknown as Record<string, unknown>,
    };
  } catch (error) {
    const response =
      error && typeof error === 'object' && 'getResponse' in error
        ? (error as { getResponse: () => unknown }).getResponse()
        : undefined;
    return {
      healthy: false,
      status: 'error',
      values,
      terminus:
        response && typeof response === 'object'
          ? (response as Record<string, unknown>)
          : {},
    };
  }
}
