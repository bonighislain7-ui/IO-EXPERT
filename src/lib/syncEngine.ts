import type {Table} from 'dexie';
import {
  appendAuditLog,
  enqueueSync,
  getDeviceLabel,
  getSyncCursor,
  localDb,
  recordSyncHistory,
  setSyncCursor,
} from '../db/localDb';
import {
  applyConflictResolution,
  computeBackoffDelayMs,
  detectConflict,
} from './conflictUtils';
import {getOrCreateDeviceId} from './crypto';
import {auth, isFirebaseConfigured} from './firebase';
import {pullFromFirestore, pushQueueToFirestore} from './firebaseSync';
import {isSupabaseConfigured, supabaseClient} from './supabase';
import type {
  AutoSyncPreferences,
  SyncConflict,
  SyncConflictResolution,
  SyncEntityTable,
  SyncHistoryEntry,
  SyncQueueItem,
  SyncTarget,
  SyncTrigger,
} from '../types/domain';

const AUTOSYNC_PREFS_KEY = 'io_expert_autosync_prefs_v1';

export const DEFAULT_AUTO_SYNC_PREFS: AutoSyncPreferences = {
  enabled: true,
  intervalSeconds: 45,
  autoSnapshotEnabled: true,
  preferCloudTarget: 'auto',
};

export function loadAutoSyncPrefs(): AutoSyncPreferences {
  if (typeof localStorage === 'undefined') return {...DEFAULT_AUTO_SYNC_PREFS};
  try {
    const raw = localStorage.getItem(AUTOSYNC_PREFS_KEY);
    if (!raw) return {...DEFAULT_AUTO_SYNC_PREFS};
    const parsed = JSON.parse(raw) as Partial<AutoSyncPreferences>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      intervalSeconds:
        typeof parsed.intervalSeconds === 'number' && parsed.intervalSeconds >= 15
          ? parsed.intervalSeconds
          : 45,
      autoSnapshotEnabled:
        typeof parsed.autoSnapshotEnabled === 'boolean' ? parsed.autoSnapshotEnabled : true,
      preferCloudTarget:
        parsed.preferCloudTarget === 'supabase' || parsed.preferCloudTarget === 'firebase'
          ? parsed.preferCloudTarget
          : 'auto',
    };
  } catch {
    return {...DEFAULT_AUTO_SYNC_PREFS};
  }
}

export function saveAutoSyncPrefs(prefs: AutoSyncPreferences): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(AUTOSYNC_PREFS_KEY, JSON.stringify(prefs));
}

export interface SyncRunResult {
  status:
    | 'unconfigured'
    | 'offline'
    | 'unauthenticated'
    | 'completed'
    | 'partial_error'
    | 'conflict'
    | 'skipped_busy';
  target: SyncTarget;
  pushed: number;
  pulled: number;
  deleted: number;
  conflicts: number;
  failed: number;
  durationMs: number;
  message: string;
}

export interface SyncRunOptions {
  trigger?: SyncTrigger;
  forceTarget?: 'auto' | 'supabase' | 'firebase';
  ignoreBackoff?: boolean;
}

/** Ordre de poussée respectant les clés étrangères PostgreSQL */
const SUPABASE_SYNC_ORDER: SyncEntityTable[] = [
  'profiles',
  'user_authorizations',
  'academic_years',
  'establishments',
  'occupations',
  'training_programs',
  'report_templates',
  'documents',
  'classes',
  'students',
  'guardians',
  'school_results',
  'student_projects',
  'orientation_choices',
  'orientation_decisions',
  'reorientations',
  'interviews',
  'assignments',
  'activities',
  'reports',
  'interview_followups',
];

const SHARED_ESTABLISHMENT_TABLES = new Set<SyncEntityTable>([
  'user_authorizations',
  'establishments',
  'classes',
  'students',
  'guardians',
  'school_results',
  'student_projects',
  'interviews',
  'interview_followups',
  'orientation_choices',
  'orientation_decisions',
  'assignments',
  'reorientations',
  'activities',
  'reports',
]);

const RLS_SCOPED_PULL_TABLES = new Set<SyncEntityTable>([
  'profiles',
  'user_authorizations',
  'establishments',
  'classes',
  'students',
  'guardians',
  'school_results',
  'student_projects',
  'interviews',
  'interview_followups',
  'orientation_choices',
  'orientation_decisions',
  'assignments',
  'reorientations',
  'activities',
  'reports',
]);

const TABLE_ORDER_INDEX: Record<SyncEntityTable, number> = SUPABASE_SYNC_ORDER.reduce(
  (acc, tbl, idx) => {
    acc[tbl] = idx;
    return acc;
  },
  {} as Record<SyncEntityTable, number>
);

function getLocalTableMap(): Record<SyncEntityTable, Table<Record<string, unknown>, string>> {
  return {
    profiles: localDb.profiles as unknown as Table<Record<string, unknown>, string>,
    user_authorizations: localDb.user_authorizations as unknown as Table<Record<string, unknown>, string>,
    academic_years: localDb.academic_years as unknown as Table<Record<string, unknown>, string>,
    establishments: localDb.establishments as unknown as Table<Record<string, unknown>, string>,
    classes: localDb.classes as unknown as Table<Record<string, unknown>, string>,
    students: localDb.students as unknown as Table<Record<string, unknown>, string>,
    guardians: localDb.guardians as unknown as Table<Record<string, unknown>, string>,
    school_results: localDb.school_results as unknown as Table<Record<string, unknown>, string>,
    student_projects: localDb.student_projects as unknown as Table<Record<string, unknown>, string>,
    interviews: localDb.interviews as unknown as Table<Record<string, unknown>, string>,
    interview_followups: localDb.interview_followups as unknown as Table<Record<string, unknown>, string>,
    orientation_choices: localDb.orientation_choices as unknown as Table<Record<string, unknown>, string>,
    orientation_decisions: localDb.orientation_decisions as unknown as Table<Record<string, unknown>, string>,
    assignments: localDb.assignments as unknown as Table<Record<string, unknown>, string>,
    reorientations: localDb.reorientations as unknown as Table<Record<string, unknown>, string>,
    occupations: localDb.occupations as unknown as Table<Record<string, unknown>, string>,
    training_programs: localDb.training_programs as unknown as Table<Record<string, unknown>, string>,
    activities: localDb.activities as unknown as Table<Record<string, unknown>, string>,
    reports: localDb.reports as unknown as Table<Record<string, unknown>, string>,
    report_templates: localDb.report_templates as unknown as Table<Record<string, unknown>, string>,
    documents: localDb.documents as unknown as Table<Record<string, unknown>, string>,
  };
}

function stripLocalOnlyFields(payload: Record<string, unknown>): Record<string, unknown> {
  const clone = {...payload};
  delete clone.sync_status;
  delete clone.server_created_at;
  delete clone.server_updated_at;
  return clone;
}

async function ensureChildEstablishmentPayload(
  table: SyncEntityTable,
  payload: Record<string, unknown>
): Promise<void> {
  if (payload.establishment_id) return;
  if (table === 'interview_followups' && typeof payload.interview_id === 'string') {
    const iv = await localDb.interviews.get(payload.interview_id);
    if (iv?.establishment_id) payload.establishment_id = iv.establishment_id;
    return;
  }
  if (
    (table === 'guardians' ||
      table === 'school_results' ||
      table === 'student_projects' ||
      table === 'orientation_choices' ||
      table === 'orientation_decisions' ||
      table === 'assignments' ||
      table === 'reorientations') &&
    typeof payload.student_id === 'string'
  ) {
    const st = await localDb.students.get(payload.student_id);
    if (st?.establishment_id) payload.establishment_id = st.establishment_id;
  }
}

function makeHistoryEntry(
  ownerId: string,
  target: SyncTarget,
  trigger: SyncTrigger,
  status: SyncHistoryEntry['status'],
  startedAt: string,
  startedMs: number,
  counts: {pushed: number; pulled: number; deleted: number; conflicts: number; failed: number},
  message: string
): SyncHistoryEntry {
  const finishedAt = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    owner_id: ownerId,
    target,
    trigger,
    status,
    device_id: getOrCreateDeviceId(),
    device_label: getDeviceLabel(),
    pushed_count: counts.pushed,
    pulled_count: counts.pulled,
    deleted_count: counts.deleted,
    conflicts_count: counts.conflicts,
    failed_count: counts.failed,
    duration_ms: Math.max(0, Date.now() - startedMs),
    message,
    started_at: startedAt,
    finished_at: finishedAt,
  };
}

let syncInProgress = false;

export function isAnyCloudConfigured(): boolean {
  return isSupabaseConfigured || isFirebaseConfigured;
}

async function upsertConflictRecord(
  ownerId: string,
  target: SyncTarget,
  entityTable: SyncEntityTable,
  entityId: string,
  localPayload: Record<string, unknown>,
  remotePayload: Record<string, unknown>,
  baseUpdatedAt: string | null,
  detection: {
    conflictType: SyncConflict['conflict_type'];
    changedFields: string[];
    remoteUpdatedAt: string;
    localUpdatedAt: string;
    remoteDeviceId: string | null;
  }
): Promise<SyncConflict> {
  const existing = await localDb.sync_conflicts
    .where('owner_id')
    .equals(ownerId)
    .and(
      (c) =>
        c.status === 'open' &&
        c.entity_table === entityTable &&
        c.entity_id === entityId
    )
    .first();

  const now = new Date().toISOString();
  if (existing) {
    const updated: SyncConflict = {
      ...existing,
      target,
      local_payload: {...localPayload},
      remote_payload: {...remotePayload},
      base_updated_at: baseUpdatedAt ?? existing.base_updated_at,
      local_updated_at: detection.localUpdatedAt,
      remote_updated_at: detection.remoteUpdatedAt,
      remote_device_id: detection.remoteDeviceId,
      changed_fields: detection.changedFields,
      conflict_type: detection.conflictType,
    };
    await localDb.sync_conflicts.put(updated);
    return updated;
  }

  const created: SyncConflict = {
    id: crypto.randomUUID(),
    owner_id: ownerId,
    target,
    entity_table: entityTable,
    entity_id: entityId,
    local_payload: {...localPayload},
    remote_payload: {...remotePayload},
    base_updated_at: baseUpdatedAt,
    local_updated_at: detection.localUpdatedAt,
    remote_updated_at: detection.remoteUpdatedAt,
    remote_device_id: detection.remoteDeviceId,
    changed_fields: detection.changedFields,
    conflict_type: detection.conflictType,
    status: 'open',
    resolved_at: null,
    created_at: now,
  };
  await localDb.sync_conflicts.put(created);
  return created;
}

async function runSupabaseHybridSync(
  ownerId: string,
  trigger: SyncTrigger,
  ignoreBackoff: boolean,
  startedAt: string,
  startedMs: number
): Promise<SyncRunResult> {
  if (!supabaseClient) {
    return {
      status: 'unconfigured',
      target: 'supabase',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      conflicts: 0,
      failed: 0,
      durationMs: 0,
      message: 'Supabase non configuré.',
    };
  }

  const {data: sessionData} = await supabaseClient.auth.getSession();
  const sessionUser = sessionData?.session?.user;
  if (!sessionUser) {
    const message =
      'Connectez-vous à votre compte Supabase pour synchroniser entre smartphone et ordinateur.';
    if (trigger === 'manual') {
      await recordSyncHistory(
        makeHistoryEntry(
          ownerId,
          'supabase',
          trigger,
          'unauthenticated',
          startedAt,
          startedMs,
          {pushed: 0, pulled: 0, deleted: 0, conflicts: 0, failed: 0},
          message
        )
      );
    }
    return {
      status: 'unauthenticated',
      target: 'supabase',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      conflicts: 0,
      failed: 0,
      durationMs: Date.now() - startedMs,
      message,
    };
  }

  const tableMap = getLocalTableMap();
  const localDeviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  let pushed = 0;
  let pulled = 0;
  let deleted = 0;
  let conflicts = 0;
  let failed = 0;

  // ---------------------------------------------------------------------------
  // PHASE 1 : ENVOI (PUSH) avec coalescence, ordre FK, backoff & détection de conflits
  // ---------------------------------------------------------------------------
  const pendingItems: SyncQueueItem[] = await localDb.sync_queue
    .where('owner_id')
    .equals(ownerId)
    .and((item) => item.status === 'pending' || item.status === 'failed')
    .toArray();

  pendingItems.sort((a, b) => {
    const orderDiff =
      (TABLE_ORDER_INDEX[a.entity_table] ?? 99) - (TABLE_ORDER_INDEX[b.entity_table] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return a.created_at.localeCompare(b.created_at);
  });

  const pushedEntityKeys = new Set<string>();

  for (const item of pendingItems) {
    // Respecter le backoff exponentiel sauf déclenchement manuel ou reprise réseau
    if (
      !ignoreBackoff &&
      trigger === 'auto' &&
      item.status === 'failed' &&
      item.next_retry_at &&
      new Date(item.next_retry_at).getTime() > nowMs
    ) {
      continue;
    }

    const opNow = new Date().toISOString();
    const keyColumn = item.entity_table === 'profiles' ? 'id' : 'id';
    const targetEntityId = item.entity_table === 'profiles' ? sessionUser.id : item.entity_id;

    try {
      // Vérification de la version distante avant écriture pour détecter les conflits
      const {data: remoteRow, error: fetchError} = await supabaseClient
        .from(item.entity_table)
        .select('*')
        .eq(keyColumn, targetEntityId)
        .maybeSingle();

      if (fetchError) {
        throw new Error(fetchError.message);
      }

      if (remoteRow && trigger !== 'conflict_resolution') {
        const detection = detectConflict({
          operation: item.operation,
          localPayload: item.payload,
          remoteRow: remoteRow as Record<string, unknown>,
          baseUpdatedAt: item.base_updated_at ?? null,
          localDeviceId,
        });

        if (detection) {
          const savedConflict = await upsertConflictRecord(
            ownerId,
            'supabase',
            item.entity_table,
            item.entity_id,
            item.payload,
            remoteRow as Record<string, unknown>,
            item.base_updated_at ?? null,
            detection
          );
          await localDb.sync_queue.update(item.id, {
            status: 'conflict',
            conflict_id: savedConflict.id,
            last_error: 'Conflit multi-appareils détecté : résolution requise.',
            updated_at: opNow,
          });
          await tableMap[item.entity_table]?.update(item.entity_id, {
            sync_status: 'conflict',
          });
          conflicts++;
          continue;
        }
      }

      // Préparation du payload propre avec marqueurs d’appareil, préservation owner_id et establishment_id
      const cleanPayload = stripLocalOnlyFields(item.payload);
      await ensureChildEstablishmentPayload(item.entity_table, cleanPayload);

      if (item.entity_table === 'profiles') {
        cleanPayload.id = sessionUser.id;
      } else if (SHARED_ESTABLISHMENT_TABLES.has(item.entity_table)) {
        const remoteOwnerId =
          remoteRow && typeof (remoteRow as {owner_id?: unknown}).owner_id === 'string'
            ? ((remoteRow as {owner_id: string}).owner_id)
            : null;
        cleanPayload.owner_id = remoteOwnerId ?? sessionUser.id;
      } else {
        cleanPayload.owner_id = sessionUser.id;
      }
      cleanPayload.device_id = localDeviceId;
      cleanPayload.client_updated_at =
        typeof cleanPayload.updated_at === 'string' ? cleanPayload.updated_at : opNow;
      if (item.operation === 'delete' && !cleanPayload.deleted_at) {
        cleanPayload.deleted_at = opNow;
      }

      const {data: savedRemote, error: upsertError} = await supabaseClient
        .from(item.entity_table)
        .upsert(cleanPayload, {onConflict: 'id'})
        .select('updated_at')
        .maybeSingle();

      if (upsertError) {
        throw new Error(upsertError.message);
      }

      const confirmedUpdatedAt =
        (savedRemote as {updated_at?: string} | null)?.updated_at ??
        (typeof cleanPayload.updated_at === 'string' ? cleanPayload.updated_at : opNow);

      pushed++;
      if (item.operation === 'delete') deleted++;
      pushedEntityKeys.add(`${item.entity_table}:${item.entity_id}`);

      await localDb.sync_queue.update(item.id, {
        status: 'synced',
        attempts: item.attempts + 1,
        base_updated_at: confirmedUpdatedAt,
        next_retry_at: null,
        conflict_id: null,
        last_error: null,
        synced_at: opNow,
        updated_at: opNow,
      });

      await tableMap[item.entity_table]?.update(item.entity_id, {
        sync_status: 'synced',
        updated_at: confirmedUpdatedAt,
      });
    } catch (err) {
      failed++;
      const nextAttempts = item.attempts + 1;
      const delayMs = computeBackoffDelayMs(nextAttempts);
      const nextRetryAt = new Date(Date.now() + delayMs).toISOString();
      await localDb.sync_queue.update(item.id, {
        status: 'failed',
        attempts: nextAttempts,
        next_retry_at: nextRetryAt,
        last_error: err instanceof Error ? err.message : 'Erreur réseau inconnue',
        updated_at: opNow,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // PHASE 2 : RÉCUPÉRATION INCRÉMENTALE (PULL DELTA) avec propagation des suppressions
  // ---------------------------------------------------------------------------
  const openQueueItems = await localDb.sync_queue
    .where('owner_id')
    .equals(ownerId)
    .and(
      (item) =>
        item.status === 'pending' || item.status === 'failed' || item.status === 'conflict'
    )
    .toArray();

  const openQueueByKey = new Map<string, SyncQueueItem>();
  for (const q of openQueueItems) {
    openQueueByKey.set(`${q.entity_table}:${q.entity_id}`, q);
  }

  for (const tbl of SUPABASE_SYNC_ORDER) {
    try {
      const cursor = await getSyncCursor(ownerId, 'supabase', tbl);
      let queryBuilder = supabaseClient
        .from(tbl)
        .select('*')
        .order('updated_at', {ascending: true})
        .limit(500);

      if (!RLS_SCOPED_PULL_TABLES.has(tbl)) {
        queryBuilder = queryBuilder.eq('owner_id', sessionUser.id);
      }

      if (cursor) {
        queryBuilder = queryBuilder.gt('updated_at', cursor);
      }

      const {data: rows, error: pullError} = await queryBuilder;
      if (pullError) {
        failed++;
        continue;
      }

      let maxUpdatedAt = cursor;
      for (const rawRow of (rows ?? []) as Record<string, unknown>[]) {
        const remoteId = String(rawRow.id ?? '');
        if (!remoteId) continue;
        const rowUpdatedAt =
          typeof rawRow.updated_at === 'string' ? rawRow.updated_at : nowIso;
        if (!maxUpdatedAt || rowUpdatedAt > maxUpdatedAt) {
          maxUpdatedAt = rowUpdatedAt;
        }

        const mapKey = `${tbl}:${remoteId}`;
        if (pushedEntityKeys.has(mapKey)) continue;

        const openLocal = openQueueByKey.get(mapKey);
        if (openLocal && openLocal.status !== 'conflict') {
          const detection = detectConflict({
            operation: openLocal.operation,
            localPayload: openLocal.payload,
            remoteRow: rawRow,
            baseUpdatedAt: openLocal.base_updated_at ?? null,
            localDeviceId,
          });
          if (detection) {
            const savedConflict = await upsertConflictRecord(
              ownerId,
              'supabase',
              tbl,
              remoteId,
              openLocal.payload,
              rawRow,
              openLocal.base_updated_at ?? null,
              detection
            );
            await localDb.sync_queue.update(openLocal.id, {
              status: 'conflict',
              conflict_id: savedConflict.id,
              last_error: 'Modification distante reçue alors qu’une édition locale est en attente.',
              updated_at: nowIso,
            });
            await tableMap[tbl]?.update(remoteId, {sync_status: 'conflict'});
            conflicts++;
            continue;
          }
        }
        if (openLocal?.status === 'conflict') {
          continue;
        }

        // Application locale : préservation du créateur d'origine sur les tables partagées
        const preservedOwnerId =
          SHARED_ESTABLISHMENT_TABLES.has(tbl) &&
          typeof rawRow.owner_id === 'string' &&
          rawRow.owner_id
            ? rawRow.owner_id
            : ownerId;
        const localRecord: Record<string, unknown> = {
          ...rawRow,
          id: tbl === 'profiles' && remoteId === sessionUser.id ? ownerId : remoteId,
          ...(tbl !== 'profiles' ? {owner_id: preservedOwnerId} : {}),
          sync_status: 'synced',
        };
        await tableMap[tbl].put(localRecord);
        pulled++;
        if (rawRow.deleted_at) {
          deleted++;
        }
      }

      if (maxUpdatedAt && maxUpdatedAt !== cursor) {
        await setSyncCursor(ownerId, 'supabase', tbl, maxUpdatedAt);
      }
    } catch {
      failed++;
    }
  }

  const finalStatus: SyncRunResult['status'] =
    conflicts > 0
      ? 'conflict'
      : failed > 0
      ? 'partial_error'
      : 'completed';

  const messageParts: string[] = [];
  if (pushed === 0 && pulled === 0 && conflicts === 0 && failed === 0) {
    messageParts.push('Toutes vos données sont déjà synchronisées avec Supabase.');
  } else {
    messageParts.push(
      `Supabase : ${pushed} envoyé(s), ${pulled} reçu(s)${deleted > 0 ? `, ${deleted} suppression(s)` : ''}`
    );
    if (conflicts > 0) messageParts.push(`${conflicts} conflit(s) à résoudre`);
    if (failed > 0) messageParts.push(`${failed} échec(s) mis en reprise auto`);
  }
  const message = messageParts.join(' · ');

  const historyEntry = makeHistoryEntry(
    ownerId,
    'supabase',
    trigger,
    finalStatus,
    startedAt,
    startedMs,
    {pushed, pulled, deleted, conflicts, failed},
    message
  );

  // Enregistrement local garanti + journalisation distante best-effort
  await recordSyncHistory(historyEntry);
  await appendAuditLog(ownerId, 'SYNC', 'sync_queue', null, message);

  try {
    await supabaseClient.from('sync_logs').insert({
      owner_id: sessionUser.id,
      device_id: localDeviceId,
      device_label: deviceLabel,
      target: 'supabase',
      trigger_mode: trigger,
      status: finalStatus,
      pushed_count: pushed,
      pulled_count: pulled,
      deleted_count: deleted,
      conflicts_count: conflicts,
      failed_count: failed,
      duration_ms: historyEntry.duration_ms,
      message,
      started_at: historyEntry.started_at,
      finished_at: historyEntry.finished_at,
    });
  } catch {
    // Non bloquant si la migration 0003 n’est pas encore appliquée sur le projet Supabase
  }

  return {
    status: finalStatus,
    target: 'supabase',
    pushed,
    pulled,
    deleted,
    conflicts,
    failed,
    durationMs: historyEntry.duration_ms,
    message,
  };
}

export async function runCloudSync(
  ownerId: string,
  options?: SyncRunOptions
): Promise<SyncRunResult> {
  const trigger: SyncTrigger = options?.trigger ?? 'manual';
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();

  if (syncInProgress) {
    return {
      status: 'skipped_busy',
      target: 'local',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      conflicts: 0,
      failed: 0,
      durationMs: 0,
      message: 'Une synchronisation est déjà en cours.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const message =
      'Aucune connexion Internet détectée. Vos saisies sont sauvegardées dans IndexedDB et seront synchronisées dès le retour du réseau.';
    if (trigger === 'manual') {
      await recordSyncHistory(
        makeHistoryEntry(
          ownerId,
          'local',
          trigger,
          'offline',
          startedAt,
          startedMs,
          {pushed: 0, pulled: 0, deleted: 0, conflicts: 0, failed: 0},
          message
        )
      );
    }
    return {
      status: 'offline',
      target: 'local',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      conflicts: 0,
      failed: 0,
      durationMs: 0,
      message,
    };
  }

  const prefs = loadAutoSyncPrefs();
  const desired = options?.forceTarget ?? prefs.preferCloudTarget;
  const ignoreBackoff = Boolean(options?.ignoreBackoff || trigger !== 'auto');

  syncInProgress = true;
  try {
    // Sélection explicite ou automatique du backend cloud
    const useSupabase =
      (desired === 'supabase' && isSupabaseConfigured) ||
      (desired === 'auto' && isSupabaseConfigured && !auth.currentUser);
    const useFirebase =
      (desired === 'firebase' && isFirebaseConfigured) ||
      (desired === 'auto' && isFirebaseConfigured && Boolean(auth.currentUser));

    if (useSupabase) {
      return await runSupabaseHybridSync(ownerId, trigger, ignoreBackoff, startedAt, startedMs);
    }

    if (useFirebase) {
      if (!auth.currentUser) {
        const message =
          'Connectez-vous avec votre compte Google (Firebase) pour synchroniser vos données.';
        if (trigger === 'manual') {
          await recordSyncHistory(
            makeHistoryEntry(
              ownerId,
              'firebase',
              trigger,
              'unauthenticated',
              startedAt,
              startedMs,
              {pushed: 0, pulled: 0, deleted: 0, conflicts: 0, failed: 0},
              message
            )
          );
        }
        return {
          status: 'unauthenticated',
          target: 'firebase',
          pushed: 0,
          pulled: 0,
          deleted: 0,
          conflicts: 0,
          failed: 0,
          durationMs: Date.now() - startedMs,
          message,
        };
      }

      const {pushed, failed} = await pushQueueToFirestore(ownerId);
      let pulled = 0;
      try {
        pulled = await pullFromFirestore(ownerId);
      } catch {
        // Conservation locale intacte si la récupération distante échoue
      }

      const status: SyncRunResult['status'] = failed > 0 ? 'partial_error' : 'completed';
      const message =
        failed > 0
          ? `Firestore : ${pushed} envoyé(s), ${failed} en échec, ${pulled} récupéré(s).`
          : pushed === 0 && pulled === 0
          ? 'Toutes vos données sont déjà synchronisées avec Firebase Firestore.'
          : `Synchronisation Firestore réussie : ${pushed} envoyé(s), ${pulled} récupéré(s).`;

      const entry = makeHistoryEntry(
        ownerId,
        'firebase',
        trigger,
        status,
        startedAt,
        startedMs,
        {pushed, pulled, deleted: 0, conflicts: 0, failed},
        message
      );
      await recordSyncHistory(entry);

      return {
        status,
        target: 'firebase',
        pushed,
        pulled,
        deleted: 0,
        conflicts: 0,
        failed,
        durationMs: entry.duration_ms,
        message,
      };
    }

    const message =
      'Aucun service cloud configuré. Toutes vos données restent sauvegardées automatiquement dans IndexedDB (Dexie).';
    if (trigger === 'manual') {
      await recordSyncHistory(
        makeHistoryEntry(
          ownerId,
          'local',
          trigger,
          'unconfigured',
          startedAt,
          startedMs,
          {pushed: 0, pulled: 0, deleted: 0, conflicts: 0, failed: 0},
          message
        )
      );
    }
    return {
      status: 'unconfigured',
      target: 'local',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      conflicts: 0,
      failed: 0,
      durationMs: Date.now() - startedMs,
      message,
    };
  } finally {
    syncInProgress = false;
  }
}

export async function resolveSyncConflict(
  ownerId: string,
  conflictId: string,
  choice: Exclude<SyncConflictResolution, 'open'>,
  mergedOverrides?: Record<string, unknown>
): Promise<{syncedNow: boolean; message: string}> {
  const conflict = await localDb.sync_conflicts.get(conflictId);
  if (!conflict || conflict.owner_id !== ownerId) {
    throw new Error('Conflit introuvable.');
  }

  const now = new Date().toISOString();
  const tableMap = getLocalTableMap();
  const resolvedRecord = applyConflictResolution(conflict, choice, mergedOverrides);
  const resolvedOwnerId =
    SHARED_ESTABLISHMENT_TABLES.has(conflict.entity_table) &&
    typeof resolvedRecord.owner_id === 'string' &&
    resolvedRecord.owner_id
      ? resolvedRecord.owner_id
      : ownerId;
  const localRecord = {
    ...resolvedRecord,
    id: conflict.entity_table === 'profiles' ? ownerId : conflict.entity_id,
    ...(conflict.entity_table !== 'profiles' ? {owner_id: resolvedOwnerId} : {}),
    sync_status: choice === 'resolved_remote' ? 'synced' : 'pending',
  };

  await localDb.transaction(
    'rw',
    [
      tableMap[conflict.entity_table],
      localDb.sync_conflicts,
      localDb.sync_queue,
      localDb.audit_logs,
    ],
    async () => {
      await tableMap[conflict.entity_table].put(localRecord);

      await localDb.sync_conflicts.update(conflict.id, {
        status: choice,
        resolved_at: now,
      });

      // Fermer l'ancienne entrée de file d'attente en conflit
      const linkedQueueItems = await localDb.sync_queue
        .where('owner_id')
        .equals(ownerId)
        .and(
          (q) =>
            q.entity_table === conflict.entity_table &&
            q.entity_id === conflict.entity_id &&
            q.status === 'conflict'
        )
        .toArray();
      for (const q of linkedQueueItems) {
        await localDb.sync_queue.update(q.id, {
          status: 'synced',
          synced_at: now,
          last_error: null,
          updated_at: now,
        });
      }

      if (choice !== 'resolved_remote') {
        const op = resolvedRecord.deleted_at ? 'delete' : 'update';
        await enqueueSync(ownerId, conflict.entity_table, conflict.entity_id, op, localRecord, {
          baseUpdatedAt: conflict.remote_updated_at,
          forceNew: true,
        });
      }

      const label =
        choice === 'resolved_local'
          ? 'version locale conservée'
          : choice === 'resolved_remote'
          ? 'version distante acceptée'
          : 'fusion manuelle appliquée';
      await appendAuditLog(
        ownerId,
        'CONFLICT_RESOLVED',
        conflict.entity_table,
        conflict.entity_id,
        `Conflit résolu (${label})`
      );
    }
  );

  if (choice !== 'resolved_remote' && typeof navigator !== 'undefined' && navigator.onLine) {
    const syncRes = await runCloudSync(ownerId, {
      trigger: 'conflict_resolution',
      ignoreBackoff: true,
    });
    return {syncedNow: syncRes.status === 'completed', message: syncRes.message};
  }

  return {
    syncedNow: choice === 'resolved_remote',
    message:
      choice === 'resolved_remote'
        ? 'Version distante appliquée localement.'
        : 'Décision enregistrée localement. Envoi prévu dès le retour du réseau.',
  };
}

export async function retryFailedQueueItem(
  ownerId: string,
  queueItemId: string
): Promise<SyncRunResult> {
  const item = await localDb.sync_queue.get(queueItemId);
  if (!item || item.owner_id !== ownerId) {
    throw new Error('Entrée de file introuvable.');
  }
  await localDb.sync_queue.update(queueItemId, {
    status: 'pending',
    next_retry_at: null,
    last_error: null,
    updated_at: new Date().toISOString(),
  });
  return runCloudSync(ownerId, {trigger: 'manual', ignoreBackoff: true});
}

export async function resetAllFailedBackoff(ownerId: string): Promise<number> {
  const failed = await localDb.sync_queue
    .where('owner_id')
    .equals(ownerId)
    .and((q) => q.status === 'failed')
    .toArray();
  const now = new Date().toISOString();
  for (const item of failed) {
    await localDb.sync_queue.update(item.id, {
      status: 'pending',
      next_retry_at: null,
      updated_at: now,
    });
  }
  return failed.length;
}
