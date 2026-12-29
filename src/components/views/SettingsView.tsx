import {useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  GitMerge,
  HardDrive,
  History,
  Laptop,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Upload,
} from 'lucide-react';
import {
  exportLocalBackup,
  importLocalBackup,
  recordVerifiedSubscriptionLocal,
  upsertPaymentTransactionLocal,
  type BackupBundle,
} from '../../db/localDb';
import {
  computeLicenseStatus,
  createDefaultFreeSubscription,
  exportTransactionsCsv,
  formatLicenseDateCi,
  generateDeterministicLicenseKey,
  getPlanPriceFcfa,
  paymentStatusLabel,
  PLAN_CATALOG,
  subscriptionStatusLabel,
} from '../../lib/billing';
import {
  ENTITY_TABLE_LABELS,
  FIELD_LABELS_FR,
  formatConflictValue,
} from '../../lib/conflictUtils';
import {SUBSCRIPTION_PLANS} from '../../lib/ciReferentials';
import {downloadFile, formatDateTimeFr, formatFcfa, syncStatusLabel} from '../../lib/format';
import {getFirebaseConfigInfo, testFirestoreConnection} from '../../lib/firebase';
import {getSupabaseConfigInfo, supabaseClient} from '../../lib/supabase';
import {PWAInstallButton} from '../PWAInstallButton';
import type {
  AuditLogEntry,
  AutoSyncPreferences,
  PaymentTransaction,
  PlanCode,
  ServiceHealth,
  SubscriptionRecord,
  SyncConflict,
  SyncConflictResolution,
  SyncEntityTable,
  SyncHistoryEntry,
  SyncQueueItem,
  SyncTrigger,
  WaveStatusInfo,
} from '../../types/domain';

interface SettingsViewProps {
  ownerId: string;
  syncQueue: SyncQueueItem[];
  syncConflicts: SyncConflict[];
  syncHistory: SyncHistoryEntry[];
  auditLogs: AuditLogEntry[];
  subscription: SubscriptionRecord | null;
  payments: PaymentTransaction[];
  waveStatus: WaveStatusInfo;
  serviceHealth: ServiceHealth;
  syncing: boolean;
  autoSyncPrefs: AutoSyncPreferences;
  onUpdateAutoSyncPrefs: (next: AutoSyncPreferences) => void;
  lastSnapshot: {savedAt: string; totalRecords: number; deviceLabel: string} | null;
  storageInfo: {persisted: boolean; usageBytes: number | null; quotaBytes: number | null};
  onRunSnapshot: () => Promise<void>;
  onRetryQueueItem: (queueItemId: string) => void;
  onResolveConflict: (
    conflictId: string,
    choice: Exclude<SyncConflictResolution, 'open'>,
    mergedOverrides?: Record<string, unknown>
  ) => void;
  initialTab?: SettingsTab;
  onClearInitialTab?: () => void;
  onTriggerSync: () => void;
  onRefreshHealth: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type SettingsTab = 'sync' | 'distribution' | 'services' | 'plans' | 'audit';

function isClientSafeWaveUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'pay.wave.com' || parsed.hostname.endsWith('.wave.com'))
    );
  } catch {
    return false;
  }
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function triggerLabel(trigger: SyncTrigger): string {
  switch (trigger) {
    case 'auto':
      return 'Automatique';
    case 'online_resume':
      return 'Reprise réseau';
    case 'conflict_resolution':
      return 'Résolution conflit';
    default:
      return 'Manuelle';
  }
}

function conflictTypeLabel(type: SyncConflict['conflict_type']): string {
  switch (type) {
    case 'update_delete':
      return 'Modifié ici / Supprimé ailleurs';
    case 'delete_update':
      return 'Supprimé ici / Modifié ailleurs';
    default:
      return 'Modification concurrente';
  }
}

function historyStatusLabel(status: SyncHistoryEntry['status']): string {
  switch (status) {
    case 'completed':
      return 'Réussie';
    case 'conflict':
      return 'Conflit(s)';
    case 'partial_error':
      return 'Partielle';
    case 'offline':
      return 'Hors ligne';
    case 'unauthenticated':
      return 'Non connecté';
    default:
      return 'Local uniquement';
  }
}

function ConflictCard({
  conflict,
  busy,
  onResolve,
}: {
  conflict: SyncConflict;
  busy: boolean;
  onResolve: (
    conflictId: string,
    choice: Exclude<SyncConflictResolution, 'open'>,
    mergedOverrides?: Record<string, unknown>
  ) => void;
}) {
  // Choix champ par champ pour la fusion (par défaut : valeur locale)
  const [fieldChoices, setFieldChoices] = useState<Record<string, 'local' | 'remote'>>(() => {
    const initial: Record<string, 'local' | 'remote'> = {};
    for (const f of conflict.changed_fields) initial[f] = 'local';
    return initial;
  });

  const handleApplyMerge = () => {
    const overrides: Record<string, unknown> = {};
    for (const field of conflict.changed_fields) {
      overrides[field] =
        fieldChoices[field] === 'remote'
          ? conflict.remote_payload[field]
          : conflict.local_payload[field];
    }
    onResolve(conflict.id, 'resolved_merged', overrides);
  };

  return (
    <div className="rounded-lg border border-[#FCD34D] bg-white overflow-hidden">
      <div className="flex flex-col gap-2 border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[#92400E]">
            {ENTITY_TABLE_LABELS[conflict.entity_table] ?? conflict.entity_table}{' '}
            <span className="font-mono text-xs font-normal text-[#B45309]">
              ({conflict.entity_id.slice(0, 8)})
            </span>
          </p>
          <p className="text-xs text-[#92400E]/90">
            {conflictTypeLabel(conflict.conflict_type)} · {conflict.changed_fields.length} champ(s) divergent(s)
          </p>
        </div>
        <div className="text-xs text-[#92400E] tabular-nums">
          Local : {formatDateTimeFr(conflict.local_updated_at)} · Distant :{' '}
          {formatDateTimeFr(conflict.remote_updated_at)}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-[#E8EEF6] text-xs">
          <thead className="bg-[#F8FAFC] text-[#526580]">
            <tr>
              <th className="px-4 py-2 text-left">Champ</th>
              <th className="px-4 py-2 text-left">Cet appareil (local)</th>
              <th className="px-4 py-2 text-left">Serveur distant</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8EEF6]">
            {conflict.changed_fields.map((field) => {
              const selected = fieldChoices[field] ?? 'local';
              return (
                <tr key={field}>
                  <td className="px-4 py-2.5 font-medium text-[#0B1F3A] align-top whitespace-nowrap">
                    {FIELD_LABELS_FR[field] ?? field}
                  </td>
                  <td className="px-4 py-2 align-top">
                    <button
                      type="button"
                      onClick={() => setFieldChoices((prev) => ({...prev, [field]: 'local'}))}
                      className={`w-full rounded border px-2.5 py-1.5 text-left transition-colors ${
                        selected === 'local'
                          ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#0B1F3A] font-medium'
                          : 'border-[#E2E8F0] bg-white text-[#526580] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {formatConflictValue(conflict.local_payload[field])}
                    </button>
                  </td>
                  <td className="px-4 py-2 align-top">
                    <button
                      type="button"
                      onClick={() => setFieldChoices((prev) => ({...prev, [field]: 'remote'}))}
                      className={`w-full rounded border px-2.5 py-1.5 text-left transition-colors ${
                        selected === 'remote'
                          ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#0B1F3A] font-medium'
                          : 'border-[#E2E8F0] bg-white text-[#526580] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {formatConflictValue(conflict.remote_payload[field])}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E8EEF6] bg-[#F8FAFC] px-4 py-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve(conflict.id, 'resolved_remote')}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F1F5F9] disabled:opacity-60"
        >
          Accepter distant
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve(conflict.id, 'resolved_local')}
          className="rounded-md border border-[#0B1F3A] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] disabled:opacity-60"
        >
          Garder local
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleApplyMerge}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
        >
          <GitMerge className="h-3.5 w-3.5" />
          Appliquer la fusion
        </button>
      </div>
    </div>
  );
}

export function SettingsView({
  ownerId,
  syncQueue,
  syncConflicts,
  syncHistory,
  auditLogs,
  subscription,
  payments,
  waveStatus,
  serviceHealth,
  syncing,
  autoSyncPrefs,
  onUpdateAutoSyncPrefs,
  lastSnapshot,
  storageInfo,
  onRunSnapshot,
  onRetryQueueItem,
  onResolveConflict,
  initialTab,
  onClearInitialTab,
  onTriggerSync,
  onRefreshHealth,
  onToast,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'sync');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [supabaseProbeMsg, setSupabaseProbeMsg] = useState<string | null>(null);
  const [testingFirebase, setTestingFirebase] = useState(false);
  const [firebaseProbeMsg, setFirebaseProbeMsg] = useState<string | null>(null);
  const [snapshotting, setSnapshotting] = useState(false);
  const [startingCheckoutPlan, setStartingCheckoutPlan] = useState<'pro' | 'premium' | null>(null);
  const [verifyingTxId, setVerifyingTxId] = useState<string | null>(null);
  const [waveNotice, setWaveNotice] = useState<{tone: 'info' | 'error' | 'success'; message: string} | null>(null);
  const [pendingWaveLaunch, setPendingWaveLaunch] = useState<{
    checkoutId: string;
    waveLaunchUrl: string;
    planCode: 'pro' | 'premium';
    billingCycle: 'monthly' | 'annual';
    amountFcfa: number;
    clientReference: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeSubscription = useMemo(
    () => subscription ?? createDefaultFreeSubscription(ownerId),
    [subscription, ownerId]
  );
  const licenseMeta = useMemo(
    () => computeLicenseStatus(activeSubscription),
    [activeSubscription]
  );

  const handleStartWaveCheckout = async (planCode: 'pro' | 'premium') => {
    setWaveNotice(null);
    setPendingWaveLaunch(null);
    setStartingCheckoutPlan(planCode);
    try {
      const resp = await fetch('/api/payments/wave/create-checkout', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ownerId,
          planCode,
          billingCycle,
          clientReturnOrigin: window.location.origin,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        checkoutId?: string;
        waveLaunchUrl?: string;
        clientReference?: string;
        amountFcfa?: number;
        error?: string;
      };
      if (!resp.ok || !data.checkoutId || !data.waveLaunchUrl || !data.clientReference) {
        const msg =
          data.error ||
          'Passerelle Wave non disponible. Vérifiez WAVE_API_KEY et WAVE_WEBHOOK_SECRET côté serveur.';
        setWaveNotice({tone: 'error', message: msg});
        onToast(msg, 'error');
        return;
      }
      if (!isClientSafeWaveUrl(data.waveLaunchUrl)) {
        const msg = 'URL de paiement Wave rejetée par la vérification client.';
        setWaveNotice({tone: 'error', message: msg});
        onToast(msg, 'error');
        return;
      }
      const nowIso = new Date().toISOString();
      const tx: PaymentTransaction = {
        id: data.checkoutId,
        owner_id: ownerId,
        subscription_id: activeSubscription.id,
        plan_code: planCode,
        billing_cycle: billingCycle,
        provider: 'wave',
        provider_checkout_id: data.checkoutId,
        provider_transaction_id: null,
        client_reference: data.clientReference,
        receipt_number: null,
        amount_fcfa: Number(data.amountFcfa ?? getPlanPriceFcfa(planCode, billingCycle)),
        currency: 'XOF',
        status: 'pending',
        verified_by_server: false,
        failure_reason: null,
        paid_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await upsertPaymentTransactionLocal(tx);
      setPendingWaveLaunch({
        checkoutId: data.checkoutId,
        waveLaunchUrl: data.waveLaunchUrl,
        planCode,
        billingCycle,
        amountFcfa: tx.amount_fcfa,
        clientReference: data.clientReference,
      });
      setWaveNotice({
        tone: 'info',
        message: 'Session Wave officielle ouverte. Ouvrez le lien sécurisé ci-dessous pour régler votre abonnement.',
      });
    } catch {
      const msg = 'Impossible de joindre le serveur local pour ouvrir la session Wave.';
      setWaveNotice({tone: 'error', message: msg});
      onToast(msg, 'error');
    } finally {
      setStartingCheckoutPlan(null);
    }
  };

  const handleVerifyWaveTransaction = async (tx: PaymentTransaction) => {
    if (!tx.provider_checkout_id || tx.plan_code === 'free') return;
    setVerifyingTxId(tx.id);
    setWaveNotice(null);
    try {
      const resp = await fetch('/api/payments/wave/verify-session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          checkoutId: tx.provider_checkout_id,
          ownerId,
          planCode: tx.plan_code,
          billingCycle: tx.billing_cycle,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data.error || 'Vérification Wave impossible pour le moment.';
        setWaveNotice({tone: 'error', message: msg});
        onToast(msg, 'error');
        return;
      }
      if (!data.verified) {
        const msg = data.message || 'Le paiement n’est pas encore confirmé par Wave.';
        setWaveNotice({tone: 'info', message: msg});
        onToast(msg, 'info');
        return;
      }
      const nowIso = new Date().toISOString();
      await recordVerifiedSubscriptionLocal({
        id: `sub-verified-${ownerId}`,
        owner_id: ownerId,
        plan_code: data.planCode as PlanCode,
        status: 'active',
        license_key: data.licenseKey || generateDeterministicLicenseKey(ownerId, data.planCode as PlanCode),
        price_fcfa: Number(data.amountFcfa ?? tx.amount_fcfa),
        billing_cycle: data.billingCycle,
        current_period_start: data.periodStart ?? nowIso,
        current_period_end: data.periodEnd ?? null,
        auto_renew: false,
        provider: 'wave',
        provider_reference: data.checkoutId,
        verified_at: data.verifiedAt ?? nowIso,
        created_at: activeSubscription.created_at,
        updated_at: nowIso,
      });
      await upsertPaymentTransactionLocal({
        ...tx,
        provider_transaction_id: data.transactionId ?? null,
        receipt_number: data.receiptNumber ?? null,
        status: 'succeeded',
        verified_by_server: true,
        paid_at: data.verifiedAt ?? nowIso,
        updated_at: nowIso,
      });
      setPendingWaveLaunch(null);
      setWaveNotice({
        tone: 'success',
        message: 'Paiement confirmé par l’API officielle Wave. Votre licence est active.',
      });
      onToast('Licence activée après vérification serveur Wave.', 'success');
    } catch {
      const msg = 'Erreur réseau lors de la vérification auprès du serveur.';
      setWaveNotice({tone: 'error', message: msg});
      onToast(msg, 'error');
    } finally {
      setVerifyingTxId(null);
    }
  };

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      onClearInitialTab?.();
    }
  }, [initialTab, onClearInitialTab]);

  const firebaseInfo = getFirebaseConfigInfo();
  const supabaseInfo = getSupabaseConfigInfo();

  const handleTestFirebase = async () => {
    setFirebaseProbeMsg(null);
    setTestingFirebase(true);
    try {
      const res = await testFirestoreConnection();
      setFirebaseProbeMsg(res.message);
    } finally {
      setTestingFirebase(false);
    }
  };

  const handleTestSupabase = async () => {
    setSupabaseProbeMsg(null);
    if (!supabaseClient) {
      setSupabaseProbeMsg(
        'Variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY absentes. Aucune requête envoyée.'
      );
      return;
    }
    setTestingSupabase(true);
    try {
      const {data: sessionData} = await supabaseClient.auth.getSession();
      const {error} = await supabaseClient.from('establishments').select('id').limit(1);
      if (error) {
        setSupabaseProbeMsg(`Réponse Supabase : ${error.message} (vérifiez l’exécution des migrations SQL 0001–0003 et politiques RLS).`);
      } else if (sessionData?.session) {
        setSupabaseProbeMsg('Connexion Supabase active et table establishments accessible sous RLS.');
      } else {
        setSupabaseProbeMsg('Hôte Supabase joignable. Connectez-vous avec votre compte cloud pour tester vos données privées.');
      }
    } catch (err) {
      setSupabaseProbeMsg(err instanceof Error ? err.message : 'Échec réseau vers Supabase.');
    } finally {
      setTestingSupabase(false);
    }
  };

  const pendingCount = syncQueue.filter((i) => i.status === 'pending').length;
  const failedCount = syncQueue.filter((i) => i.status === 'failed').length;
  const syncedCount = syncQueue.filter((i) => i.status === 'synced').length;
  const openConflicts = useMemo(
    () => syncConflicts.filter((c) => c.status === 'open'),
    [syncConflicts]
  );

  const pendingBreakdown = useMemo(() => {
    const map = new Map<SyncEntityTable, {pending: number; failed: number; conflict: number}>();
    for (const item of syncQueue) {
      if (item.status === 'synced') continue;
      const cur = map.get(item.entity_table) ?? {pending: 0, failed: 0, conflict: 0};
      if (item.status === 'pending') cur.pending++;
      if (item.status === 'failed') cur.failed++;
      if (item.status === 'conflict') cur.conflict++;
      map.set(item.entity_table, cur);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [syncQueue]);

  const handleManualSnapshot = async () => {
    setSnapshotting(true);
    try {
      await onRunSnapshot();
    } finally {
      setSnapshotting(false);
    }
  };

  const handleBackupExport = async () => {
    try {
      const bundle = await exportLocalBackup(ownerId);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(
        `io-expert-sauvegarde-${stamp}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json'
      );
      onToast('Sauvegarde JSON téléchargée.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’export.', 'error');
    }
  };

  const handleBackupImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as BackupBundle;
      const count = await importLocalBackup(ownerId, parsed);
      onToast(`${count} enregistrement(s) restauré(s) avec succès.`, 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Fichier de sauvegarde JSON invalide.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[#526580]">
          Module 14 · Stockage hybride IndexedDB / Supabase & configuration des services
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
          Paramètres, synchronisation et distribution
        </h1>
      </div>

      {/* Navigation par onglets */}
      <div className="flex gap-1 overflow-x-auto rounded-lg border border-[#DCE3EE] bg-white p-1">
        {(
          [
            {
              id: 'sync',
              label:
                openConflicts.length > 0
                  ? `Synchronisation & Sauvegardes (${openConflicts.length})`
                  : 'Synchronisation & Sauvegardes',
            },
            {id: 'distribution', label: 'Distribution APK / .exe / PWA'},
            {id: 'services', label: 'Services Cloud & Sécurité'},
            {id: 'plans', label: 'Abonnements (FCFA)'},
            {id: 'audit', label: 'Journal d’audit'},
          ] as {id: SettingsTab; label: string}[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-[#0B1F3A] text-white'
                : 'text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ONGLET 1 : Stockage hybride, conflits, file & historique */}
      {tab === 'sync' && (
        <div className="space-y-6">
          {/* 4 KPI plats */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">En attente d’envoi</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
                {pendingCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Synchronisées</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
                {syncedCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Conflits à résoudre</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#B45309] tabular-nums">
                {openConflicts.length}
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Échecs à reprendre</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#DC2626] tabular-nums">
                {failedCount}
              </p>
            </div>
          </div>

          {/* Panneau conflits ouverts */}
          {openConflicts.length > 0 && (
            <section className="space-y-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB]/60 p-5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 text-[#B45309] shrink-0" />
                <div>
                  <h2 className="font-display text-base font-semibold text-[#92400E]">
                    Conflits multi-appareils à arbitrer ({openConflicts.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-[#92400E]/90">
                    Aucune modification n’est écrasée silencieusement. Sélectionnez la version à conserver ou fusionnez champ par champ avant renvoi au serveur.
                  </p>
                </div>
              </div>
              <div className="space-y-4">
                {openConflicts.map((c) => (
                  <ConflictCard
                    key={c.id}
                    conflict={c}
                    busy={syncing}
                    onResolve={onResolveConflict}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Synchronisation manuelle & automatique */}
          <div className="rounded-lg border border-[#DCE3EE] bg-white p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  Synchronisation hybride (IndexedDB ↔ Cloud)
                </h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Chaque saisie est enregistrée localement dans Dexie avec file d’attente, coalescence des modifications, marqueurs de suppression et reprise exponentielle après coupure réseau.
                </p>
              </div>
              <button
                type="button"
                onClick={onTriggerSync}
                disabled={syncing}
                className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Synchronisation...' : 'Synchroniser maintenant'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[#E8EEF6] pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex items-start gap-2.5 text-xs text-[#0B1F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncPrefs.enabled}
                  onChange={(e) =>
                    onUpdateAutoSyncPrefs({...autoSyncPrefs, enabled: e.target.checked})
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                />
                <span>
                  <span className="font-medium block">Sync automatique</span>
                  <span className="text-[#64748B]">Envoi temporisé & reprise réseau</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-[#0B1F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncPrefs.autoSnapshotEnabled}
                  onChange={(e) =>
                    onUpdateAutoSyncPrefs({
                      ...autoSyncPrefs,
                      autoSnapshotEnabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                />
                <span>
                  <span className="font-medium block">Sauvegarde locale auto</span>
                  <span className="text-[#64748B]">Instantané toutes les 5 min</span>
                </span>
              </label>

              <div className="text-xs">
                <label className="block font-medium text-[#0B1F3A] mb-1">
                  Fréquence d’actualisation
                </label>
                <select
                  value={autoSyncPrefs.intervalSeconds}
                  onChange={(e) =>
                    onUpdateAutoSyncPrefs({
                      ...autoSyncPrefs,
                      intervalSeconds: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0B1F3A]"
                >
                  <option value={30}>Toutes les 30 secondes</option>
                  <option value={45}>Toutes les 45 secondes</option>
                  <option value={120}>Toutes les 2 minutes</option>
                  <option value={300}>Toutes les 5 minutes</option>
                </select>
              </div>

              <div className="text-xs">
                <label className="block font-medium text-[#0B1F3A] mb-1">
                  Cible cloud prioritaire
                </label>
                <select
                  value={autoSyncPrefs.preferCloudTarget}
                  onChange={(e) =>
                    onUpdateAutoSyncPrefs({
                      ...autoSyncPrefs,
                      preferCloudTarget: e.target.value as AutoSyncPreferences['preferCloudTarget'],
                    })
                  }
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0B1F3A]"
                >
                  <option value="auto">Automatique (selon session)</option>
                  <option value="supabase">Supabase (PostgreSQL)</option>
                  <option value="firebase">Firebase Firestore</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-[#E8EEF6] pt-4">
              <button
                type="button"
                onClick={() => void handleBackupExport()}
                className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-4 w-4" />
                Exporter sauvegarde JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={(e) => void handleBackupImport(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
              >
                <Upload className="h-4 w-4" />
                Restaurer sauvegarde JSON
              </button>
            </div>
          </div>

          {/* Sauvegarde locale automatique & Stockage persistant */}
          <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Database className="mt-0.5 h-5 w-5 text-[#0B1F3A] shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                    Stockage local persistant & instantané automatique
                  </h3>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    {storageInfo.persisted
                      ? 'Protection active : le navigateur préserve IndexedDB contre la purge automatique.'
                      : 'Stockage standard du navigateur (pensez à installer la PWA sur Android pour une persistance renforcée).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleManualSnapshot()}
                disabled={snapshotting}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60 shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
                {snapshotting ? 'Enregistrement...' : 'Sauvegarder maintenant'}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#E8EEF6] pt-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="text-[#64748B]">Espace utilisé / Quota</p>
                <p className="mt-0.5 font-mono font-medium text-[#0B1F3A] tabular-nums">
                  {formatBytes(storageInfo.usageBytes)} / {formatBytes(storageInfo.quotaBytes)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Dernier instantané local</p>
                <p className="mt-0.5 font-mono font-medium text-[#0B1F3A] tabular-nums">
                  {lastSnapshot ? formatDateTimeFr(lastSnapshot.savedAt) : 'Aucun encore'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Enregistrements couverts</p>
                <p className="mt-0.5 font-mono font-medium text-[#0B1F3A] tabular-nums">
                  {lastSnapshot
                    ? `${lastSnapshot.totalRecords} (${lastSnapshot.deviceLabel})`
                    : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Répartition des données en attente par table */}
          {pendingBreakdown.length > 0 && (
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                Répartition des données en attente par module
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {pendingBreakdown.map(([tbl, counts]) => (
                  <div
                    key={tbl}
                    className="flex items-center justify-between rounded border border-[#E8EEF6] bg-[#F8FAFC] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#0B1F3A]">
                      {ENTITY_TABLE_LABELS[tbl] ?? tbl}
                    </span>
                    <span className="font-mono text-[#526580] tabular-nums">
                      {counts.pending > 0 ? `${counts.pending} att.` : ''}
                      {counts.conflict > 0
                        ? `${counts.pending > 0 ? ' · ' : ''}${counts.conflict} confl.`
                        : ''}
                      {counts.failed > 0
                        ? `${counts.pending > 0 || counts.conflict > 0 ? ' · ' : ''}${counts.failed} éch.`
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* File d'attente détaillée */}
          <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="border-b border-[#E8EEF6] px-5 py-4">
              <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                File d’attente détaillée ({syncQueue.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#526580]">
                  <tr>
                    <th className="px-4 py-2.5">Table</th>
                    <th className="px-4 py-2.5">Opération</th>
                    <th className="px-4 py-2.5">Statut</th>
                    <th className="px-4 py-2.5 text-right">Essais</th>
                    <th className="px-4 py-2.5">Détail / Reprise</th>
                    <th className="px-4 py-2.5">Horodatage</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {syncQueue.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                        File de synchronisation vide.
                      </td>
                    </tr>
                  ) : (
                    syncQueue.slice(0, 25).map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 font-mono text-[#0B1F3A]">
                          {ENTITY_TABLE_LABELS[item.entity_table] ?? item.entity_table}
                        </td>
                        <td className="px-4 py-2.5 text-[#42556E]">{item.operation}</td>
                        <td
                          className={`px-4 py-2.5 font-medium ${
                            item.status === 'synced'
                              ? 'text-[#16A34A]'
                              : item.status === 'conflict'
                              ? 'text-[#B45309]'
                              : item.status === 'failed'
                              ? 'text-[#DC2626]'
                              : 'text-[#0B1F3A]'
                          }`}
                        >
                          {syncStatusLabel(item.status)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {item.attempts}
                        </td>
                        <td className="px-4 py-2.5 max-w-[240px] truncate text-[#64748B]">
                          {item.last_error
                            ? item.last_error
                            : item.next_retry_at
                            ? `Reprise : ${formatDateTimeFr(item.next_retry_at)}`
                            : item.device_label ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDateTimeFr(item.updated_at)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {item.status === 'failed' ? (
                            <button
                              type="button"
                              disabled={syncing}
                              onClick={() => onRetryQueueItem(item.id)}
                              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Réessayer
                            </button>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Historique des synchronisations */}
          <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex items-center gap-2 border-b border-[#E8EEF6] px-5 py-4">
              <History className="h-4 w-4 text-[#0B1F3A]" />
              <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                Historique des synchronisations ({syncHistory.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#526580]">
                  <tr>
                    <th className="px-4 py-2.5">Date / Heure</th>
                    <th className="px-4 py-2.5">Cible</th>
                    <th className="px-4 py-2.5">Déclencheur</th>
                    <th className="px-4 py-2.5">Flux (↑/↓/⌫/⚠/✗)</th>
                    <th className="px-4 py-2.5 text-right">Durée</th>
                    <th className="px-4 py-2.5">Statut</th>
                    <th className="px-4 py-2.5">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {syncHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                        Aucune synchronisation exécutée pour le moment.
                      </td>
                    </tr>
                  ) : (
                    syncHistory.slice(0, 50).map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-4 py-2.5 text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDateTimeFr(entry.started_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono uppercase text-[#0B1F3A]">
                          {entry.target}
                        </td>
                        <td className="px-4 py-2.5 text-[#42556E] whitespace-nowrap">
                          {triggerLabel(entry.trigger)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          ↑{entry.pushed_count} ↓{entry.pulled_count} ⌫{entry.deleted_count}{' '}
                          ⚠{entry.conflicts_count} ✗{entry.failed_count}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                          {entry.duration_ms} ms
                        </td>
                        <td
                          className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                            entry.status === 'completed'
                              ? 'text-[#16A34A]'
                              : entry.status === 'conflict'
                              ? 'text-[#B45309]'
                              : entry.status === 'partial_error'
                              ? 'text-[#DC2626]'
                              : 'text-[#526580]'
                          }`}
                        >
                          {historyStatusLabel(entry.status)}
                        </td>
                        <td className="px-4 py-2.5 text-[#42556E] max-w-[300px] truncate">
                          {entry.message}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 2 : Distribution APK, Windows .exe & PWA */}
      {tab === 'distribution' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 text-[#1D4ED8] shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  1. Application Web Progressive (PWA) — Immédiatement installable
                </h2>
                <p className="mt-1 text-sm text-[#526580]">
                  Le manifeste web, le service worker hors ligne et les icônes PNG 192×192 / 512×512 (avec zone de sécurité Android) sont actifs.
                </p>
                <div className="mt-4">
                  <PWAInstallButton variant="panel" />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="h-5 w-5 text-[#0B1F3A]" />
                  <h3 className="font-display text-base font-semibold text-[#0B1F3A]">
                    2. Package Android (.apk / .aab)
                  </h3>
                </div>
                <span className="text-xs font-medium text-[#B45309]">Configuration prête</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#526580]">
                Le fichier <span className="font-mono text-xs text-[#0B1F3A]">capacitor.config.ts</span> est inclus dans le dépôt pour empaqueter <span className="font-mono text-xs">dist/</span> en application Android native signée. Le binaire APK n’est pas pré-compilé ici car il nécessite Android Studio/SDK et votre clé de signature.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-md border border-[#E2E8F0] bg-[#0B1F3A] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
{`npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
npx cap open android  # Générer APK / AAB signé`}
              </pre>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Laptop className="h-5 w-5 text-[#0B1F3A]" />
                  <h3 className="font-display text-base font-semibold text-[#0B1F3A]">
                    3. Installateur Windows (.exe)
                  </h3>
                </div>
                <span className="text-xs font-medium text-[#B45309]">Configuration prête</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#526580]">
                Les fichiers <span className="font-mono text-xs text-[#0B1F3A]">electron/main.cjs</span>, <span className="font-mono text-xs text-[#0B1F3A]">electron/preload.cjs</span> et <span className="font-mono text-xs text-[#0B1F3A]">electron-builder.yml</span> préparent un installateur Windows NSIS sécurisé (isolation de contexte activée).
              </p>
              <pre className="mt-4 overflow-x-auto rounded-md border border-[#E2E8F0] bg-[#0B1F3A] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
{`npm install -D electron electron-builder
npm run build
npx electron-builder --win nsis --config electron-builder.yml
# Sortie : release/IO-EXPERT-Setup.exe`}
              </pre>
            </div>
          </div>

          <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs leading-relaxed text-[#42556E]">
            Documentation complète des pipelines GitHub Actions, signatures Android (keystore), certificat Windows (Authenticode) et alternative TWA Bubblewrap disponible dans <span className="font-mono text-[#0B1F3A]">docs/DISTRIBUTION_APK_EXE.md</span>.
          </div>
        </div>
      )}

      {/* ONGLET 3 : Services externes & Sécurité */}
      {tab === 'services' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[#526580]">
              Vérification réelle des variables d’environnement client et serveur (aucune clé secrète affichée).
            </p>
            <button
              type="button"
              onClick={onRefreshHealth}
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
            >
              Revérifier
            </button>
          </div>

          <div className="divide-y divide-[#E8EEF6] rounded-lg border border-[#DCE3EE] bg-white">
            <div className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-[#0B1F3A]">Firebase Cloud (Firestore & Auth Google)</p>
                  <p className="text-xs text-[#64748B]">
                    {firebaseInfo.configured
                      ? `Projet ${firebaseInfo.projectId} · Base ${firebaseInfo.databaseId}`
                      : 'Non configuré.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTestFirebase()}
                    disabled={testingFirebase}
                    className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                  >
                    {testingFirebase ? 'Test...' : 'Tester Firestore'}
                  </button>
                  <span className={`text-xs font-medium ${firebaseInfo.configured ? 'text-[#16A34A]' : 'text-[#B45309]'}`}>
                    {firebaseInfo.configured ? 'Configuré' : 'Non configuré'}
                  </span>
                </div>
              </div>
              {firebaseProbeMsg && (
                <p className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0B1F3A]">
                  {firebaseProbeMsg}
                </p>
              )}
            </div>

            <div className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-[#0B1F3A]">Supabase Client (VITE_SUPABASE_URL & ANON_KEY)</p>
                  <p className="text-xs text-[#64748B]">
                    {supabaseInfo.configured
                      ? `Connecté à l’hôte ${supabaseInfo.urlHost}`
                      : 'Non configuré : renseignez les variables dans .env pour activer Auth/PostgreSQL/Storage cloud.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTestSupabase()}
                    disabled={testingSupabase}
                    className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                  >
                    {testingSupabase ? 'Test...' : 'Tester la connexion'}
                  </button>
                  <span className={`text-xs font-medium ${supabaseInfo.configured ? 'text-[#16A34A]' : 'text-[#B45309]'}`}>
                    {supabaseInfo.configured ? 'Configuré' : 'En attente de configuration'}
                  </span>
                </div>
              </div>
              {supabaseProbeMsg && (
                <p className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0B1F3A]">
                  {supabaseProbeMsg}
                </p>
              )}
            </div>

            <div className="p-5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-[#0B1F3A]">API Gemini côté serveur (GEMINI_API_KEY)</p>
                <p className="text-xs text-[#64748B]">
                  Appels effectués uniquement via /api/gemini/assist avec filtrage des données nominatives de mineurs.
                </p>
              </div>
              <span className={`text-xs font-medium ${serviceHealth.geminiConfigured ? 'text-[#16A34A]' : 'text-[#B45309]'}`}>
                {serviceHealth.geminiConfigured ? 'Disponible côté serveur' : 'Clé absente'}
              </span>
            </div>

            <div className="p-5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-[#0B1F3A]">
                  Passerelle Wave (WAVE_API_KEY / WAVE_SIGNING_SECRET / WAVE_WEBHOOK_SECRET)
                </p>
                <p className="text-xs text-[#64748B]">
                  API officielle <span className="font-mono">api.wave.com</span> avec signature HMAC <span className="font-mono">Wave-Signature</span> et cross-vérification serveur avant activation.
                </p>
              </div>
              <span className={`text-xs font-medium ${waveStatus.mode === 'live_ready' ? 'text-[#16A34A]' : 'text-[#B45309]'}`}>
                {waveStatus.mode === 'live_ready' ? 'Prêt (live)' : 'Clés marchands manquantes'}
              </span>
            </div>

            <div className="p-5 flex items-start gap-3 bg-[#F8FAFC]">
              <Shield className="mt-0.5 h-4 w-4 text-[#0B1F3A] shrink-0" />
              <p className="text-xs leading-relaxed text-[#42556E]">
                Politiques RLS préparées pour les 28 tables (droits lecture seule client sur les licences et paiements), table idempotente <span className="font-mono">wave_webhook_events</span> réservée au serveur, hachage PBKDF2-SHA256 pour le coffre local hors ligne, aucune clé privée préfixée par VITE_.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 4 : Licences, Abonnements FCFA & Paiement Wave */}
      {tab === 'plans' && (
        <div className="space-y-6">
          {/* Licence active & échéance */}
          <section className="rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs font-medium text-[#526580]">
                  Licence & abonnement du compte Inspecteur
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <h2 className="font-display text-xl font-semibold text-[#0B1F3A]">
                    {PLAN_CATALOG[activeSubscription.plan_code]?.label ?? activeSubscription.plan_code}
                  </h2>
                  <span
                    className={`text-xs font-medium ${
                      licenseMeta.effectiveStatus === 'active'
                        ? 'text-[#16A34A]'
                        : licenseMeta.effectiveStatus === 'expiring_soon'
                        ? 'text-[#B45309]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {subscriptionStatusLabel(licenseMeta.effectiveStatus)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Clé de licence :{' '}
                  <span className="font-mono font-medium text-[#0B1F3A]">
                    {activeSubscription.license_key}
                  </span>
                </p>
              </div>
              {activeSubscription.plan_code !== 'free' && (
                <button
                  type="button"
                  disabled={startingCheckoutPlan !== null}
                  onClick={() => void handleStartWaveCheckout(activeSubscription.plan_code as 'pro' | 'premium')}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 self-start md:self-auto"
                >
                  <CreditCard className="h-4 w-4" />
                  {startingCheckoutPlan ? 'Ouverture Wave...' : 'Renouveler via Wave'}
                </button>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E8EEF6] pt-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[#64748B]">Date d’expiration (Africa/Abidjan)</p>
                <p className="mt-0.5 font-medium text-[#0B1F3A] tabular-nums">
                  {formatLicenseDateCi(activeSubscription.current_period_end)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Jours restants</p>
                <p className="mt-0.5 font-mono font-medium text-[#0B1F3A] tabular-nums">
                  {licenseMeta.daysRemaining === null
                    ? 'Illimité (gratuit)'
                    : `${licenseMeta.daysRemaining} jour(s)`}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Vérification serveur</p>
                <p className="mt-0.5 font-medium text-[#0B1F3A]">
                  {activeSubscription.verified_at
                    ? `Confirmée le ${formatDateTimeFr(activeSubscription.verified_at)}`
                    : activeSubscription.plan_code === 'free'
                    ? 'Formule gratuite par défaut'
                    : 'En attente de confirmation'}
                </p>
              </div>
            </div>
          </section>

          {/* État réel de la passerelle Wave */}
          <div
            className={`rounded-md border px-4 py-3 text-xs leading-relaxed ${
              waveStatus.mode === 'live_ready'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
            }`}
          >
            {waveStatus.mode === 'live_ready' ? (
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Passerelle officielle Wave prête ({waveStatus.apiBaseUrl}). Toute activation de licence exige une confirmation serveur cryptographique.
              </p>
            ) : (
              <p>
                <span className="font-semibold">Passerelle Wave en attente de configuration serveur :</span>{' '}
                renseignez <span className="font-mono">WAVE_API_KEY</span>,{' '}
                <span className="font-mono">WAVE_WEBHOOK_SECRET</span> et (recommandé){' '}
                <span className="font-mono">WAVE_SIGNING_SECRET</span> ainsi que{' '}
                <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> dans <span className="font-medium">Settings &gt; Secrets</span>. Aucun paiement fictif n’est simulé.
              </p>
            )}
          </div>

          {waveNotice && (
            <div
              className={`rounded-md border px-4 py-3 text-xs ${
                waveNotice.tone === 'success'
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                  : waveNotice.tone === 'error'
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]'
              }`}
            >
              {waveNotice.message}
            </div>
          )}

          {pendingWaveLaunch && (
            <div className="flex flex-col gap-3 rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-[#0B1F3A]">
                <p className="font-semibold">
                  Session Wave prête — {PLAN_CATALOG[pendingWaveLaunch.planCode].label} ({formatFcfa(pendingWaveLaunch.amountFcfa)})
                </p>
                <p className="mt-0.5 font-mono text-[#526580]">
                  Réf. : {pendingWaveLaunch.clientReference}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={pendingWaveLaunch.waveLaunchUrl}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir Wave pour payer
                </a>
                <button
                  type="button"
                  disabled={verifyingTxId !== null}
                  onClick={() => {
                    const match = payments.find((p) => p.provider_checkout_id === pendingWaveLaunch.checkoutId);
                    if (match) void handleVerifyWaveTransaction(match);
                  }}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                >
                  Vérifier le statut
                </button>
              </div>
            </div>
          )}

          {/* Sélecteur de cycle & grille des 3 formules */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#526580]">
              Tarifs officiels en FCFA (XOF), strictement imposés et vérifiés par le serveur.
            </p>
            <div className="inline-flex rounded-md bg-[#E8EEF6] p-1 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`rounded px-3 py-1.5 text-xs font-medium ${
                  billingCycle === 'monthly' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580]'
                }`}
              >
                Mensuel
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`rounded px-3 py-1.5 text-xs font-medium ${
                  billingCycle === 'annual' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580]'
                }`}
              >
                Annuel (2 mois offerts)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const price = billingCycle === 'monthly' ? plan.monthlyFcfa : plan.annualFcfa;
              const isCurrent =
                activeSubscription.plan_code === plan.code &&
                licenseMeta.effectiveStatus !== 'expired';
              const isPaidPlan = plan.code === 'pro' || plan.code === 'premium';
              const isLoading = startingCheckoutPlan === plan.code;
              return (
                <div
                  key={plan.code}
                  className={`flex flex-col rounded-lg border bg-white p-6 ${
                    isCurrent ? 'border-[#1D4ED8]' : 'border-[#DCE3EE]'
                  }`}
                >
                  <p className="text-xs font-medium text-[#526580]">{plan.audience}</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                      {plan.name}
                    </h3>
                    {isCurrent && (
                      <span className="text-xs font-medium text-[#1D4ED8]">Actuelle</span>
                    )}
                  </div>
                  <p className="mt-4 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
                    {price === 0 ? '0 FCFA' : formatFcfa(price)}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {price === 0 ? 'Sans engagement' : billingCycle === 'monthly' ? 'par mois' : 'par an'}
                  </p>
                  <ul className="mt-5 flex-1 space-y-2 border-t border-[#E8EEF6] pt-4 text-sm text-[#42556E]">
                    {plan.highlights.map((h) => (
                      <li key={h}>· {h}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={!isPaidPlan || startingCheckoutPlan !== null}
                    onClick={() => {
                      if (plan.code === 'pro' || plan.code === 'premium') {
                        void handleStartWaveCheckout(plan.code);
                      }
                    }}
                    className={`mt-6 w-full rounded-md px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 ${
                      isPaidPlan && waveStatus.configured
                        ? 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                        : 'border border-[#CBD5E1] bg-[#F8FAFC] text-[#0B1F3A] hover:bg-[#EFF3F8]'
                    }`}
                  >
                    {!isPaidPlan
                      ? isCurrent
                        ? 'Formule active'
                        : 'Formule gratuite'
                      : isLoading
                      ? 'Connexion à Wave...'
                      : waveStatus.configured
                      ? isCurrent
                        ? 'Renouveler via Wave'
                        : 'Souscrire via Wave'
                      : 'Tester ouverture Wave (clés absentes)'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Historique des transactions Wave */}
          <section className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E8EEF6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Historique des transactions Wave ({payments.length})
                </h3>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Seules les transactions confirmées cryptographiquement par le serveur activent une licence.
                </p>
              </div>
              <button
                type="button"
                disabled={payments.length === 0}
                onClick={() => exportTransactionsCsv(payments)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-50 self-start sm:self-auto"
              >
                <Download className="h-3.5 w-3.5" />
                Exporter CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#526580]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Reçu</th>
                    <th className="px-4 py-2.5">Réf. Wave</th>
                    <th className="px-4 py-2.5">Formule / Cycle</th>
                    <th className="px-4 py-2.5 text-right">Montant</th>
                    <th className="px-4 py-2.5">Statut</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                        Aucune transaction enregistrée sur cet appareil.
                      </td>
                    </tr>
                  ) : (
                    payments.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-2.5 text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDateTimeFr(tx.paid_at ?? tx.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#0B1F3A] whitespace-nowrap">
                          {tx.receipt_number ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#526580] max-w-[160px] truncate">
                          {tx.provider_checkout_id ?? tx.client_reference}
                        </td>
                        <td className="px-4 py-2.5 text-[#42556E] whitespace-nowrap">
                          {PLAN_CATALOG[tx.plan_code]?.label ?? tx.plan_code} ·{' '}
                          {tx.billing_cycle === 'annual' ? 'Annuel' : 'Mensuel'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-medium text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          {formatFcfa(tx.amount_fcfa)}
                        </td>
                        <td
                          className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                            tx.status === 'succeeded'
                              ? 'text-[#16A34A]'
                              : tx.status === 'pending'
                              ? 'text-[#B45309]'
                              : 'text-[#DC2626]'
                          }`}
                        >
                          {paymentStatusLabel(tx.status)}
                          {tx.verified_by_server && (
                            <span className="ml-1.5 text-[11px] font-normal text-[#16A34A]">
                              (vérifié)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {tx.status === 'pending' && tx.provider_checkout_id ? (
                            <button
                              type="button"
                              disabled={verifyingTxId === tx.id}
                              onClick={() => void handleVerifyWaveTransaction(tx)}
                              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60"
                            >
                              {verifyingTxId === tx.id ? 'Vérification...' : 'Vérifier'}
                            </button>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ONGLET 5 : Journal d'audit */}
      {tab === 'audit' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="border-b border-[#E8EEF6] px-5 py-4">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Journal d’audit local ({auditLogs.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#526580]">
                <tr>
                  <th className="px-4 py-2.5">Date / Heure</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Table</th>
                  <th className="px-4 py-2.5">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#64748B]">
                      Aucune entrée enregistrée.
                    </td>
                  </tr>
                ) : (
                  auditLogs.slice(0, 100).map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatDateTimeFr(log.created_at)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#0B1F3A]">{log.action}</td>
                      <td className="px-4 py-2.5 font-mono text-[#526580]">{log.entity_table}</td>
                      <td className="px-4 py-2.5 text-[#42556E]">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
