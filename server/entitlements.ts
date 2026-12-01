import crypto from 'node:crypto';
import type { MerchantPlanId } from './types.ts';

export interface PlanEntitlements {
  planId: MerchantPlanId;
  displayName: string;
  monthlyPriceUsd: number;
  maxProducts: number;
  maxAiJobsPerMonth: number;
  maxIntegrations: number;
  maxMonthlyWidgetEvents: number;
  customBranding: boolean;
  apiAccess: boolean;
}

export const PLAN_CATALOG: Record<MerchantPlanId, PlanEntitlements> = {
  free: {
    planId: 'free',
    displayName: 'Free',
    monthlyPriceUsd: 0,
    maxProducts: 5,
    maxAiJobsPerMonth: 3,
    maxIntegrations: 2,
    maxMonthlyWidgetEvents: 1000,
    customBranding: false,
    apiAccess: false,
  },
  starter: {
    planId: 'starter',
    displayName: 'Starter',
    monthlyPriceUsd: 29,
    maxProducts: 20,
    maxAiJobsPerMonth: 15,
    maxIntegrations: 5,
    maxMonthlyWidgetEvents: 10000,
    customBranding: false,
    apiAccess: false,
  },
  growth: {
    planId: 'growth',
    displayName: 'Growth',
    monthlyPriceUsd: 49,
    maxProducts: 50,
    maxAiJobsPerMonth: 50,
    maxIntegrations: 10,
    maxMonthlyWidgetEvents: 50000,
    customBranding: true,
    apiAccess: true,
  },
  scale: {
    planId: 'scale',
    displayName: 'Scale',
    monthlyPriceUsd: 149,
    maxProducts: 250,
    maxAiJobsPerMonth: 250,
    maxIntegrations: 50,
    maxMonthlyWidgetEvents: 250000,
    customBranding: true,
    apiAccess: true,
  },
};

export function getPlanEntitlements(planId: MerchantPlanId): PlanEntitlements {
  return PLAN_CATALOG[planId];
}

export function isValidPlanId(raw: string): raw is MerchantPlanId {
  return raw === 'free' || raw === 'starter' || raw === 'growth' || raw === 'scale';
}

export function signBillingWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): string {
  const signedPayload = `${String(timestampSec)}.${rawBody}`;
  const hmac = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  return `t=${String(timestampSec)},v1=${hmac}`;
}

export function verifyBillingWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  let timestampStr = '';
  let providedSig = '';
  for (const part of signatureHeader.split(',')) {
    const trimmed = part.trim();
    if (trimmed.startsWith('t=')) {
      timestampStr = trimmed.slice(2);
    } else if (trimmed.startsWith('v1=')) {
      providedSig = trimmed.slice(3);
    }
  }

  const timestampSec = Number(timestampStr);
  if (!Number.isFinite(timestampSec) || Math.abs(nowSec - timestampSec) > toleranceSec) {
    return false;
  }

  if (!/^[a-f0-9]{64}$/i.test(providedSig)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${timestampStr}.${rawBody}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedSig, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
