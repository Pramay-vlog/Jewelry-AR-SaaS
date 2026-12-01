import crypto from 'node:crypto';
import path from 'node:path';
import { createSaasHttpServer } from './app.ts';
import { createSaasService } from './service.ts';
import { createLocalDiskObjectStorage } from './storage.ts';

const port = Number(process.env.PORT ?? 4175);
const configuredSecret = process.env.API_TOKEN_SECRET?.trim();
const tokenSecret =
  configuredSecret && configuredSecret.length >= 16
    ? configuredSecret
    : crypto.randomBytes(32).toString('hex');

if (!configuredSecret) {
  console.warn(
    '[api] API_TOKEN_SECRET is unset; using an ephemeral random secret for this dev session.',
  );
}

const storageDir = path.resolve(process.env.OBJECT_STORAGE_DIR ?? '.local-object-storage');
const publicBaseUrl = process.env.PUBLIC_APP_URL ?? 'http://localhost:5173';
const allowedOrigin = process.env.CORS_ALLOWED_ORIGIN ?? '*';
let widgetOrigin: string | undefined;
try {
  widgetOrigin = new URL(publicBaseUrl).origin;
} catch {
  widgetOrigin = undefined;
}

const billingWebhookSecret = process.env.BILLING_WEBHOOK_SECRET?.trim() ?? '';
const retentionDaysRaw = Number(process.env.USAGE_RETENTION_DAYS ?? 30);
const retentionDays =
  Number.isFinite(retentionDaysRaw) && retentionDaysRaw > 0 ? retentionDaysRaw : 30;

const storage = createLocalDiskObjectStorage(storageDir);
const service = createSaasService({
  storage,
  tokenSecret,
  publicBaseUrl,
  billingWebhookSecret,
  retentionDays,
});
const server = createSaasHttpServer(service, { tokenSecret, allowedOrigin, widgetOrigin });

server.listen(port, () => {
  console.log(`[api] Jewelry AR SaaS API listening on http://localhost:${String(port)}`);
});
