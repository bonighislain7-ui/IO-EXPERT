import {CI_TIMEZONE} from './ciReferentials';
import {exportRowsToCsv} from './format';
import type {
  BillingCycle,
  PaymentTransaction,
  PlanCode,
  SubscriptionRecord,
  SubscriptionStatus,
} from '../types/domain';

export interface PlanPricing {
  code: PlanCode;
  label: string;
  monthlyFcfa: number;
  annualFcfa: number;
  maxEstablishments: number | null; // null = illimité
  cloudSyncAllowed: boolean;
  wordPdfExportAllowed: boolean;
  aiAssistantAllowed: boolean;
  ragExtendedAllowed: boolean;
}

/** Grille tarifaire officielle faisant foi (également appliquée côté serveur) */
export const PLAN_CATALOG: Record<PlanCode, PlanPricing> = {
  free: {
    code: 'free',
    label: 'Essentiel (Gratuit)',
    monthlyFcfa: 0,
    annualFcfa: 0,
    maxEstablishments: 2,
    cloudSyncAllowed: false,
    wordPdfExportAllowed: false,
    aiAssistantAllowed: false,
    ragExtendedAllowed: false,
  },
  pro: {
    code: 'pro',
    label: 'Professionnel',
    monthlyFcfa: 5000,
    annualFcfa: 50000,
    maxEstablishments: null,
    cloudSyncAllowed: true,
    wordPdfExportAllowed: true,
    aiAssistantAllowed: true,
    ragExtendedAllowed: false,
  },
  premium: {
    code: 'premium',
    label: 'Premium',
    monthlyFcfa: 10000,
    annualFcfa: 100000,
    maxEstablishments: null,
    cloudSyncAllowed: true,
    wordPdfExportAllowed: true,
    aiAssistantAllowed: true,
    ragExtendedAllowed: true,
  },
};

export function getPlanPriceFcfa(plan: PlanCode, cycle: BillingCycle): number {
  const entry = PLAN_CATALOG[plan];
  return cycle === 'annual' ? entry.annualFcfa : entry.monthlyFcfa;
}

export function generateDeterministicLicenseKey(ownerId: string, plan: PlanCode): string {
  const prefix = plan === 'premium' ? 'IOPR' : plan === 'pro' ? 'IOEX' : 'IOFR';
  const clean = ownerId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().padEnd(12, '0');
  const partA = clean.slice(0, 4);
  const partB = clean.slice(4, 8);
  const partC = clean.slice(8, 12);
  return `${prefix}-${partA}-${partB}-${partC}`;
}

export function computeLicenseStatus(
  sub: Pick<SubscriptionRecord, 'plan_code' | 'status' | 'current_period_end'>,
  now: Date = new Date()
): {effectiveStatus: SubscriptionStatus; daysRemaining: number | null; isExpired: boolean} {
  if (sub.plan_code === 'free') {
    return {effectiveStatus: 'active', daysRemaining: null, isExpired: false};
  }
  if (!sub.current_period_end) {
    return {effectiveStatus: sub.status, daysRemaining: null, isExpired: sub.status === 'expired'};
  }
  const endMs = new Date(sub.current_period_end).getTime();
  if (!Number.isFinite(endMs)) {
    return {effectiveStatus: 'expired', daysRemaining: 0, isExpired: true};
  }
  const diffMs = endMs - now.getTime();
  const daysRemaining = Math.ceil(diffMs / 86_400_000);
  if (diffMs <= 0) {
    return {effectiveStatus: 'expired', daysRemaining: 0, isExpired: true};
  }
  if (daysRemaining <= 7) {
    return {effectiveStatus: 'expiring_soon', daysRemaining, isExpired: false};
  }
  return {effectiveStatus: 'active', daysRemaining, isExpired: false};
}

export function computeNextPeriodDates(
  currentEndIso: string | null,
  cycle: BillingCycle,
  now: Date = new Date()
): {startIso: string; endIso: string} {
  const baseMs =
    currentEndIso && new Date(currentEndIso).getTime() > now.getTime()
      ? new Date(currentEndIso).getTime()
      : now.getTime();
  const start = new Date(baseMs);
  const end = new Date(baseMs);
  if (cycle === 'annual') {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  return {startIso: start.toISOString(), endIso: end.toISOString()};
}

export function createDefaultFreeSubscription(ownerId: string): SubscriptionRecord {
  const now = new Date().toISOString();
  return {
    id: `sub-local-${ownerId}`,
    owner_id: ownerId,
    plan_code: 'free',
    status: 'active',
    license_key: generateDeterministicLicenseKey(ownerId, 'free'),
    price_fcfa: 0,
    billing_cycle: 'monthly',
    current_period_start: now,
    current_period_end: null,
    auto_renew: false,
    provider: 'free',
    provider_reference: null,
    verified_at: null,
    created_at: now,
    updated_at: now,
  };
}

export function formatLicenseDateCi(iso: string | null): string {
  if (!iso) return 'Illimitée (formule gratuite)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-CI', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: CI_TIMEZONE,
  }).format(d);
}

export function subscriptionStatusLabel(status: SubscriptionStatus): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'expiring_soon':
      return 'Expire bientôt';
    case 'expired':
      return 'Expirée';
    case 'past_due':
      return 'Paiement en attente';
    case 'canceled':
      return 'Résiliée';
  }
}

export function paymentStatusLabel(status: PaymentTransaction['status']): string {
  switch (status) {
    case 'succeeded':
      return 'Confirmé serveur';
    case 'pending':
      return 'En attente Wave';
    case 'failed':
      return 'Échoué';
    case 'canceled':
      return 'Annulé';
    case 'refunded':
      return 'Remboursé';
  }
}

export function exportTransactionsCsv(transactions: PaymentTransaction[]): void {
  const headers = [
    'Date',
    'Numéro de reçu',
    'Référence Wave',
    'Formule',
    'Cycle',
    'Montant (FCFA)',
    'Statut',
    'Vérifié côté serveur',
  ];
  const rows = transactions.map((tx) => [
    tx.paid_at ?? tx.created_at,
    tx.receipt_number ?? '—',
    tx.provider_checkout_id ?? tx.client_reference,
    PLAN_CATALOG[tx.plan_code]?.label ?? tx.plan_code,
    tx.billing_cycle === 'annual' ? 'Annuel' : 'Mensuel',
    tx.amount_fcfa,
    paymentStatusLabel(tx.status),
    tx.verified_by_server ? 'Oui' : 'Non',
  ]);
  const stamp = new Date().toISOString().slice(0, 10);
  exportRowsToCsv(`io-expert-transactions-wave-${stamp}.csv`, headers, rows);
}
