export interface RecordedApiError {
  id: string;
  route: string;
  method: string;
  statusCode: number;
  errorCode: string;
  message: string;
  merchantId: string | null;
  createdAt: string;
}

export interface MonitoringSummary {
  startedAt: string;
  uptimeSeconds: number;
  totalRequests: number;
  totalErrors: number;
  recentErrors: RecordedApiError[];
}

const MAX_RETAINED_ERRORS = 50;

function redactSensitiveText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [REDACTED]')
    .replace(/v1=[a-f0-9]{16,}/gi, 'v1=[REDACTED]')
    .replace(/"password"\s*:\s*"[^"]*"/gi, '"password":"[REDACTED]"');
}

export function createApiMonitor() {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  let totalRequests = 0;
  let totalErrors = 0;
  const recentErrors: RecordedApiError[] = [];

  return {
    recordRequest() {
      totalRequests += 1;
    },

    recordError(entry: {
      route: string;
      method: string;
      statusCode: number;
      errorCode: string;
      message: string;
      merchantId?: string | null;
    }) {
      totalErrors += 1;
      recentErrors.unshift({
        id: `${String(Date.now())}-${String(totalErrors)}`,
        route: entry.route,
        method: entry.method,
        statusCode: entry.statusCode,
        errorCode: entry.errorCode,
        message: redactSensitiveText(entry.message),
        merchantId: entry.merchantId ?? null,
        createdAt: new Date().toISOString(),
      });
      if (recentErrors.length > MAX_RETAINED_ERRORS) {
        recentErrors.length = MAX_RETAINED_ERRORS;
      }
    },

    getSummary(): MonitoringSummary {
      return {
        startedAt,
        uptimeSeconds: Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)),
        totalRequests,
        totalErrors,
        recentErrors: [...recentErrors],
      };
    },
  };
}

export type ApiMonitor = ReturnType<typeof createApiMonitor>;
