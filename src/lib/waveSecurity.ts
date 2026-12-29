import crypto from 'node:crypto';
import type {BillingCycle, PlanCode} from '../types/domain';

export const AUTHORITATIVE_PLAN_PRICES_FCFA: Record<
  Exclude<PlanCode, 'free'>,
  Record<BillingCycle, number>
> = {
  pro: {monthly: 5000, annual: 50000},
  premium: {monthly: 10000, annual: 100000},
};

export function buildWaveSignatureHeader(
  timestampSec: number,
  rawBody: string,
  secret: string
): string {
  const payload = `${timestampSec}${rawBody}`;
  const digest = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `t=${timestampSec},v1=${digest}`;
}

export interface WaveSignatureVerification {
  valid: boolean;
  reason?: 'missing_header' | 'invalid_format' | 'timestamp_expired' | 'timestamp_future' | 'signature_mismatch';
  timestampSec?: number;
}

/**
 * Vérification officielle de l'en-tête Wave-Signature :
 * format "t=<unix_seconds>,v1=<hex_hmac_sha256>" calculé sur timestamp + rawBody.
 * Fenêtre anti-rejeu officielle : -300 s (5 min) / +30 s.
 */
export function verifyWaveSignatureHeader(
  headerValue: string | undefined,
  rawBody: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): WaveSignatureVerification {
  if (!headerValue || !headerValue.trim()) {
    return {valid: false, reason: 'missing_header'};
  }
  const parts = headerValue.split(',').map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Part = parts.find((p) => p.startsWith('v1='));
  if (!tPart || !v1Part) {
    return {valid: false, reason: 'invalid_format'};
  }
  const tsStr = tPart.slice(2);
  const sigHex = v1Part.slice(3).toLowerCase();
  if (!/^\d+$/.test(tsStr) || !/^[0-9a-f]{64}$/.test(sigHex)) {
    return {valid: false, reason: 'invalid_format'};
  }
  const timestampSec = Number(tsStr);
  if (nowSec - timestampSec > 300) {
    return {valid: false, reason: 'timestamp_expired', timestampSec};
  }
  if (timestampSec - nowSec > 30) {
    return {valid: false, reason: 'timestamp_future', timestampSec};
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${tsStr}${rawBody}`)
    .digest('hex')
    .toLowerCase();

  const sigBuf = Buffer.from(sigHex, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return {valid: false, reason: 'signature_mismatch', timestampSec};
  }
  return {valid: true, timestampSec};
}

/** Autorise uniquement les URL HTTPS officielles Wave pour éviter les redirections ouvertes */
export function isSafeWaveLaunchUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'wave.com' || host.endsWith('.wave.com');
  } catch {
    return false;
  }
}

export function computeServerReceiptNumber(checkoutId: string): string {
  const clean = checkoutId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-8);
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `IOE-${datePart}-${clean || 'WAVE'}`;
}
