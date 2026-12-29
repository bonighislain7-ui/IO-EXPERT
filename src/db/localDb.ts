import Dexie, {type Table} from 'dexie';
import {CI_CURRENCY, CI_TIMEZONE} from '../lib/ciReferentials';
import {getOrCreateDeviceId} from '../lib/crypto';
import {CI_REFERENCE_OCCUPATIONS, CI_REFERENCE_PROGRAMS} from '../lib/ciOrientationCatalog';
import type {
  AcademicYear,
  AppMetaRecord,
  Assignment,
  AuditLogEntry,
  AuthMode,
  DocumentChunk,
  Establishment,
  GeneratedReport,
  Guardian,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  LocalAuthRecord,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  PaymentTransaction,
  ProfessionalActivity,
  ProfessionalDocument,
  ReorientationRequest,
  ReportTemplate,
  SchoolClass,
  SchoolResult,
  Student,
  StudentProject,
  SubscriptionRecord,
  SyncConflict,
  SyncEntityTable,
  SyncHistoryEntry,
  SyncOperation,
  SyncQueueItem,
  TrainingProgram,
  UserAuthorization,
} from '../types/domain';
import {
  ALL_ADMIN_PERMISSIONS,
  BOOTSTRAP_ADMIN_EMAIL,
  canAccessEstablishment,
  normalizeEmail,
  resolveEffectiveAuthorization,
} from '../lib/rbac';

export class IoExpertLocalDB extends Dexie {
  profiles!: Table<InspectorProfile, string>;
  user_authorizations!: Table<UserAuthorization, string>;
  academic_years!: Table<AcademicYear, string>;
  establishments!: Table<Establishment, string>;
  classes!: Table<SchoolClass, string>;
  students!: Table<Student, string>;
  guardians!: Table<Guardian, string>;
  school_results!: Table<SchoolResult, string>;
  student_projects!: Table<StudentProject, string>;
  interviews!: Table<Interview, string>;
  interview_followups!: Table<InterviewFollowup, string>;
  orientation_choices!: Table<OrientationChoice, string>;
  orientation_decisions!: Table<OrientationDecision, string>;
  assignments!: Table<Assignment, string>;
  reorientations!: Table<ReorientationRequest, string>;
  occupations!: Table<Occupation, string>;
  training_programs!: Table<TrainingProgram, string>;
  activities!: Table<ProfessionalActivity, string>;
  reports!: Table<GeneratedReport, string>;
  report_templates!: Table<ReportTemplate, string>;
  documents!: Table<ProfessionalDocument, string>;
  document_chunks!: Table<DocumentChunk, string>;
  sync_queue!: Table<SyncQueueItem, string>;
  sync_conflicts!: Table<SyncConflict, string>;
  sync_history!: Table<SyncHistoryEntry, string>;
  subscriptions!: Table<SubscriptionRecord, string>;
  payments!: Table<PaymentTransaction, string>;
  audit_logs!: Table<AuditLogEntry, string>;
  local_auth!: Table<LocalAuthRecord, string>;
  app_meta!: Table<AppMetaRecord, string>;

  constructor() {
    super('io_expert_db_v1');
    this.version(1).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 2 : ajout des tables Élèves et Entretiens sans perdre les données Phase 1
    this.version(2).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 3 : ajout des tables Orientation scolaire et Métiers & formations
    this.version(3).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      orientation_choices: 'id, owner_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
      orientation_decisions: 'id, owner_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
      assignments: 'id, owner_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
      reorientations: 'id, owner_id, student_id, academic_year_id, status, deleted_at, sync_status',
      occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
      training_programs: 'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 4 : ajout des activités professionnelles, rapports et modèles personnalisés
    this.version(4).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      orientation_choices: 'id, owner_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
      orientation_decisions: 'id, owner_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
      assignments: 'id, owner_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
      reorientations: 'id, owner_id, student_id, academic_year_id, status, deleted_at, sync_status',
      occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
      training_programs: 'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
      activities: 'id, owner_id, academic_year_id, establishment_id, activity_type, activity_date, status, deleted_at, sync_status',
      reports: 'id, owner_id, academic_year_id, establishment_id, report_type, status, updated_at, deleted_at, sync_status',
      report_templates: 'id, owner_id, base_report_type, name, is_favorite, deleted_at, sync_status',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 5 : documentation officielle, documents PDF/Word importés et passages indexés (RAG)
    this.version(5).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      orientation_choices: 'id, owner_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
      orientation_decisions: 'id, owner_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
      assignments: 'id, owner_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
      reorientations: 'id, owner_id, student_id, academic_year_id, status, deleted_at, sync_status',
      occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
      training_programs: 'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
      activities: 'id, owner_id, academic_year_id, establishment_id, activity_type, activity_date, status, deleted_at, sync_status',
      reports: 'id, owner_id, academic_year_id, establishment_id, report_type, status, updated_at, deleted_at, sync_status',
      report_templates: 'id, owner_id, base_report_type, name, is_favorite, deleted_at, sync_status',
      documents: 'id, owner_id, category, source_type, file_format, is_indexed, updated_at, deleted_at, sync_status',
      document_chunks: 'id, owner_id, document_id, chunk_index',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 6 : stockage hybride avancé (conflits multi-appareils & historique des synchronisations)
    this.version(6).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      orientation_choices: 'id, owner_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
      orientation_decisions: 'id, owner_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
      assignments: 'id, owner_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
      reorientations: 'id, owner_id, student_id, academic_year_id, status, deleted_at, sync_status',
      occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
      training_programs: 'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
      activities: 'id, owner_id, academic_year_id, establishment_id, activity_type, activity_date, status, deleted_at, sync_status',
      reports: 'id, owner_id, academic_year_id, establishment_id, report_type, status, updated_at, deleted_at, sync_status',
      report_templates: 'id, owner_id, base_report_type, name, is_favorite, deleted_at, sync_status',
      documents: 'id, owner_id, category, source_type, file_format, is_indexed, updated_at, deleted_at, sync_status',
      document_chunks: 'id, owner_id, document_id, chunk_index',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at, updated_at',
      sync_conflicts: 'id, owner_id, entity_table, entity_id, status, created_at',
      sync_history: 'id, owner_id, target, status, started_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 7 : abonnements, licences et historique des transactions Wave
    this.version(7).stores({
      profiles: 'id, email, updated_at',
      academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
      establishments: 'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
      classes: 'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
      students: 'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
      guardians: 'id, owner_id, student_id, deleted_at, sync_status',
      school_results: 'id, owner_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
      student_projects: 'id, owner_id, student_id, status, deleted_at, sync_status',
      interviews: 'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
      interview_followups: 'id, owner_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
      orientation_choices: 'id, owner_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
      orientation_decisions: 'id, owner_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
      assignments: 'id, owner_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
      reorientations: 'id, owner_id, student_id, academic_year_id, status, deleted_at, sync_status',
      occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
      training_programs: 'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
      activities: 'id, owner_id, academic_year_id, establishment_id, activity_type, activity_date, status, deleted_at, sync_status',
      reports: 'id, owner_id, academic_year_id, establishment_id, report_type, status, updated_at, deleted_at, sync_status',
      report_templates: 'id, owner_id, base_report_type, name, is_favorite, deleted_at, sync_status',
      documents: 'id, owner_id, category, source_type, file_format, is_indexed, updated_at, deleted_at, sync_status',
      document_chunks: 'id, owner_id, document_id, chunk_index',
      sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at, updated_at',
      sync_conflicts: 'id, owner_id, entity_table, entity_id, status, created_at',
      sync_history: 'id, owner_id, target, status, started_at',
      subscriptions: 'id, owner_id, plan_code, status, updated_at',
      payments: 'id, owner_id, provider_checkout_id, client_reference, status, created_at',
      audit_logs: 'id, owner_id, entity_table, created_at',
      local_auth: 'id, email',
      app_meta: 'key',
    });
    // Version 8 : isolation par établissement affecté, rôle Administrateur National et index establishment_id
    this.version(8)
      .stores({
        profiles: 'id, email, role, updated_at',
        user_authorizations:
          'id, owner_id, user_id, email, role, is_active, updated_at, deleted_at, sync_status',
        academic_years: 'id, owner_id, label, is_active, updated_at, deleted_at, sync_status',
        establishments:
          'id, owner_id, drena, name, establishment_type, sector, updated_at, deleted_at, sync_status',
        classes:
          'id, owner_id, establishment_id, academic_year_id, level, updated_at, deleted_at, sync_status',
        students:
          'id, owner_id, establishment_id, class_id, academic_year_id, matricule, enrollment_status, updated_at, deleted_at, sync_status',
        guardians: 'id, owner_id, establishment_id, student_id, deleted_at, sync_status',
        school_results:
          'id, owner_id, establishment_id, student_id, academic_year_id, period_label, deleted_at, sync_status',
        student_projects:
          'id, owner_id, establishment_id, student_id, status, deleted_at, sync_status',
        interviews:
          'id, owner_id, establishment_id, academic_year_id, student_id, class_id, interview_type, interview_date, status, deleted_at, sync_status',
        interview_followups:
          'id, owner_id, establishment_id, interview_id, next_due_date, is_resolved, deleted_at, sync_status',
        orientation_choices:
          'id, owner_id, establishment_id, student_id, academic_year_id, choice_rank, status, deleted_at, sync_status',
        orientation_decisions:
          'id, owner_id, establishment_id, student_id, academic_year_id, decision_stage, decision_status, deleted_at, sync_status',
        assignments:
          'id, owner_id, establishment_id, student_id, academic_year_id, decision_id, assignment_status, deleted_at, sync_status',
        reorientations:
          'id, owner_id, establishment_id, student_id, academic_year_id, status, deleted_at, sync_status',
        occupations: 'id, owner_id, sector, title, is_priority_sector, deleted_at, sync_status',
        training_programs:
          'id, owner_id, sector, program_type, institution_name, deleted_at, sync_status',
        activities:
          'id, owner_id, academic_year_id, establishment_id, activity_type, activity_date, status, deleted_at, sync_status',
        reports:
          'id, owner_id, academic_year_id, establishment_id, report_type, status, updated_at, deleted_at, sync_status',
        report_templates: 'id, owner_id, base_report_type, name, is_favorite, deleted_at, sync_status',
        documents:
          'id, owner_id, category, source_type, file_format, is_indexed, updated_at, deleted_at, sync_status',
        document_chunks: 'id, owner_id, document_id, chunk_index',
        sync_queue: 'id, owner_id, entity_table, entity_id, status, created_at, updated_at',
        sync_conflicts: 'id, owner_id, entity_table, entity_id, status, created_at',
        sync_history: 'id, owner_id, target, status, started_at',
        subscriptions: 'id, owner_id, plan_code, status, updated_at',
        payments: 'id, owner_id, provider_checkout_id, client_reference, status, created_at',
        audit_logs: 'id, owner_id, entity_table, created_at',
        local_auth: 'id, email',
        app_meta: 'key',
      })
      .upgrade(async (tx) => {
        const students = await tx.table('students').toArray();
        const estByStudent = new Map<string, string>();
        for (const s of students as {id: string; establishment_id?: string}[]) {
          if (s.establishment_id) estByStudent.set(s.id, s.establishment_id);
        }
        const interviews = await tx.table('interviews').toArray();
        const estByInterview = new Map<string, string>();
        for (const iv of interviews as {id: string; establishment_id?: string}[]) {
          if (iv.establishment_id) estByInterview.set(iv.id, iv.establishment_id);
        }
        const studentChildTables = [
          'guardians',
          'school_results',
          'student_projects',
          'orientation_choices',
          'orientation_decisions',
          'assignments',
          'reorientations',
        ];
        for (const tbl of studentChildTables) {
          await tx
            .table(tbl)
            .toCollection()
            .modify((row: {student_id?: string; establishment_id?: string | null}) => {
              if (!row.establishment_id && row.student_id) {
                row.establishment_id = estByStudent.get(row.student_id) ?? null;
              }
            });
        }
        await tx
          .table('interview_followups')
          .toCollection()
          .modify((row: {interview_id?: string; establishment_id?: string | null}) => {
            if (!row.establishment_id && row.interview_id) {
              row.establishment_id = estByInterview.get(row.interview_id) ?? null;
            }
          });
      });
  }
}

export const localDb = new IoExpertLocalDB();

function nowIso(): string {
  return new Date().toISOString();
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Serveur';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Smartphone Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'Mobile iOS';
  if (/Windows/i.test(ua)) return 'Ordinateur Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Ordinateur macOS';
  if (/Linux/i.test(ua)) return 'Ordinateur Linux';
  return 'Navigateur Web';
}

export async function recordSyncHistory(entry: SyncHistoryEntry): Promise<void> {
  await localDb.sync_history.put(entry);
  // Conserver les 200 entrées d’historique les plus récentes par compte
  const all = await localDb.sync_history
    .where('owner_id')
    .equals(entry.owner_id)
    .reverse()
    .sortBy('started_at');
  if (all.length > 200) {
    const staleIds = all.slice(200).map((e) => e.id);
    await localDb.sync_history.bulkDelete(staleIds);
  }
}

export async function getSyncCursor(
  ownerId: string,
  target: 'supabase' | 'firebase',
  entityTable: SyncEntityTable
): Promise<string | null> {
  const row = await localDb.app_meta.get(`sync_cursor:${ownerId}:${target}:${entityTable}`);
  return row?.value || null;
}

export async function setSyncCursor(
  ownerId: string,
  target: 'supabase' | 'firebase',
  entityTable: SyncEntityTable,
  isoTimestamp: string
): Promise<void> {
  await localDb.app_meta.put({
    key: `sync_cursor:${ownerId}:${target}:${entityTable}`,
    value: isoTimestamp,
  });
}

export async function requestPersistentLocalStorage(): Promise<{
  persisted: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  let persisted = false;
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
      if (!persisted && navigator.storage.persist) {
        persisted = await navigator.storage.persist();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      }
    } catch {
      // Silencieux si le navigateur refuse l’API storage
    }
  }
  return {persisted, usageBytes, quotaBytes};
}

export async function enqueueSync(
  ownerId: string,
  entityTable: SyncEntityTable,
  entityId: string,
  operation: SyncOperation,
  payload: Record<string, unknown>,
  options?: {baseUpdatedAt?: string | null; forceNew?: boolean}
): Promise<void> {
  const timestamp = nowIso();
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  if (!options?.forceNew) {
    const existingCandidates = await localDb.sync_queue
      .where('owner_id')
      .equals(ownerId)
      .and(
        (item) =>
          item.entity_table === entityTable &&
          item.entity_id === entityId &&
          (item.status === 'pending' || item.status === 'failed')
      )
      .toArray();

    if (existingCandidates.length > 0) {
      // Coalescence : conserve la plus ancienne base_updated_at et fusionne les modifications
      existingCandidates.sort((a, b) => a.created_at.localeCompare(b.created_at));
      const oldest = existingCandidates[0];
      const extras = existingCandidates.slice(1);
      if (extras.length > 0) {
        await localDb.sync_queue.bulkDelete(extras.map((e) => e.id));
      }

      // Suppression locale d’un enregistrement jamais encore envoyé au serveur
      if (oldest.operation === 'create' && operation === 'delete' && oldest.attempts === 0) {
        await localDb.sync_queue.delete(oldest.id);
        return;
      }

      const nextOp: SyncOperation =
        oldest.operation === 'create' && operation === 'update' ? 'create' : operation;

      const updated: SyncQueueItem = {
        ...oldest,
        device_id: deviceId,
        device_label: deviceLabel,
        operation: nextOp,
        payload: {...payload},
        base_updated_at: oldest.base_updated_at ?? options?.baseUpdatedAt ?? null,
        status: 'pending',
        next_retry_at: null,
        last_error: null,
        updated_at: timestamp,
      };
      await localDb.sync_queue.put(updated);
      return;
    }
  }

  // Détermine base_updated_at depuis la dernière entrée synchronisée si non fourni
  let baseUpdatedAt = options?.baseUpdatedAt ?? null;
  if (baseUpdatedAt === null && operation !== 'create') {
    const lastSynced = await localDb.sync_queue
      .where('owner_id')
      .equals(ownerId)
      .and(
        (item) =>
          item.entity_table === entityTable &&
          item.entity_id === entityId &&
          item.status === 'synced'
      )
      .toArray();
    if (lastSynced.length > 0) {
      lastSynced.sort((a, b) => (b.synced_at ?? b.updated_at).localeCompare(a.synced_at ?? a.updated_at));
      baseUpdatedAt =
        (lastSynced[0].payload?.updated_at as string | undefined) ?? lastSynced[0].synced_at ?? null;
    }
  }

  const item: SyncQueueItem = {
    id: crypto.randomUUID(),
    owner_id: ownerId,
    device_id: deviceId,
    device_label: deviceLabel,
    entity_table: entityTable,
    entity_id: entityId,
    operation,
    payload: {...payload},
    base_updated_at: baseUpdatedAt,
    status: 'pending',
    attempts: 0,
    next_retry_at: null,
    conflict_id: null,
    last_error: null,
    created_at: timestamp,
    updated_at: timestamp,
    synced_at: null,
  };
  await localDb.sync_queue.put(item);
}

export async function appendAuditLog(
  ownerId: string,
  action: string,
  entityTable: string,
  entityId: string | null,
  summary: string
): Promise<void> {
  await localDb.audit_logs.put({
    id: crypto.randomUUID(),
    owner_id: ownerId,
    action,
    entity_table: entityTable,
    entity_id: entityId,
    summary,
    created_at: nowIso(),
  });
}

// -----------------------------------------------------------------------------
// Métadonnées du code confidentiel (hash PBKDF2 + sel, jamais en clair)
// -----------------------------------------------------------------------------
export interface ConfidentialVaultMeta {
  hash: string;
  salt: string;
  iterations: number;
  updated_at: string;
}

export async function getConfidentialVaultMeta(ownerId: string): Promise<ConfidentialVaultMeta | null> {
  const record = await localDb.app_meta.get(`confidential_vault:${ownerId}`);
  if (!record?.value) return null;
  try {
    return JSON.parse(record.value) as ConfidentialVaultMeta;
  } catch {
    return null;
  }
}

export async function saveConfidentialVaultMeta(
  ownerId: string,
  meta: ConfidentialVaultMeta
): Promise<void> {
  await localDb.app_meta.put({
    key: `confidential_vault:${ownerId}`,
    value: JSON.stringify(meta),
  });
  await appendAuditLog(
    ownerId,
    'SECURITY',
    'confidential_vault',
    null,
    'Configuration ou mise à jour du code d’accès confidentiel'
  );
}

// -----------------------------------------------------------------------------
// Profil Inspecteur
// -----------------------------------------------------------------------------
export async function findAuthorizationForUser(
  userId: string,
  email: string
): Promise<UserAuthorization | null> {
  const emailNorm = normalizeEmail(email);
  const all = await localDb.user_authorizations.filter((a) => !a.deleted_at).toArray();
  return (
    all.find((a) => a.user_id === userId) ??
    all.find((a) => normalizeEmail(a.email) === emailNorm && Boolean(emailNorm)) ??
    null
  );
}

async function assertEstablishmentWriteAllowed(
  actorOwnerId: string,
  establishmentId: string | null | undefined,
  existingRecordOwnerId?: string,
  scope: 'data' | 'establishment' = 'data'
): Promise<void> {
  const profile = await localDb.profiles.get(actorOwnerId);
  const emailNorm = normalizeEmail(profile?.email);
  if (emailNorm === BOOTSTRAP_ADMIN_EMAIL) return;

  const authz = await findAuthorizationForUser(actorOwnerId, emailNorm);
  if (authz) {
    if (!authz.is_active) {
      throw new Error('Votre compte est désactivé. Contactez l’Administrateur National.');
    }
    if (authz.role === 'national_admin') {
      if (scope === 'establishment') {
        if (!authz.permissions.includes('gestion_etablissements')) {
          throw new Error(
            'Accès refusé : votre rôle d’administrateur ne permet pas la gestion des établissements.'
          );
        }
      } else if (!authz.permissions.includes('edition_donnees')) {
        throw new Error(
          'Accès en lecture seule : votre rôle d’administrateur n’inclut pas la modification des données.'
        );
      }
      if (
        establishmentId &&
        !authz.permissions.includes('supervision_nationale') &&
        !authz.assigned_establishment_ids.includes(establishmentId)
      ) {
        const est = await localDb.establishments.get(establishmentId);
        if (
          !est ||
          !authz.permissions.includes('supervision_drena') ||
          !authz.supervised_drenas.includes(est.drena)
        ) {
          throw new Error('Établissement hors de votre périmètre de supervision.');
        }
      }
      return;
    }

    if (scope === 'establishment') {
      throw new Error(
        'Seul un Administrateur National habilité peut créer, modifier ou supprimer un établissement.'
      );
    }
    if (!authz.can_edit_students) {
      throw new Error('Votre compte inspecteur est actuellement en consultation seule.');
    }
    if (establishmentId) {
      if (!authz.assigned_establishment_ids.includes(establishmentId)) {
        throw new Error(
          'Accès refusé : cet établissement ne fait pas partie de vos établissements affectés.'
        );
      }
    } else if (authz.assigned_establishment_ids.length === 0) {
      throw new Error(
        'Aucun établissement n’est encore affecté à votre compte. Contactez l’Administrateur National.'
      );
    }
    return;
  }

  // Fallback coffre local hors affectation cloud
  const isLocalSession = actorOwnerId.startsWith('local-');
  if (!isLocalSession) {
    throw new Error(
      'Aucun établissement affecté à votre compte cloud. Demandez une affectation à l’Administrateur National.'
    );
  }
  if (existingRecordOwnerId && existingRecordOwnerId !== actorOwnerId) {
    throw new Error('Accès refusé : vous n’êtes pas habilité à modifier cet enregistrement.');
  }
  if (establishmentId) {
    const est = await localDb.establishments.get(establishmentId);
    if (!est || est.deleted_at || est.owner_id !== actorOwnerId) {
      throw new Error('Établissement sélectionné invalide ou non affecté.');
    }
  }
}

export async function ensureProfileExists(
  id: string,
  email: string,
  defaults?: Partial<InspectorProfile>
): Promise<InspectorProfile> {
  const emailNorm = normalizeEmail(email);
  const isBootstrap = emailNorm === BOOTSTRAP_ADMIN_EMAIL;
  const existing = await localDb.profiles.get(id);
  if (existing) {
    if (isBootstrap && existing.role !== 'national_admin') {
      const promoted: InspectorProfile = {
        ...existing,
        role: 'national_admin',
        title: existing.title === "Inspecteur d'Orientation" ? 'Administrateur National' : existing.title,
        updated_at: nowIso(),
        sync_status: 'pending',
      };
      await localDb.profiles.put(promoted);
      return promoted;
    }
    return existing;
  }

  const timestamp = nowIso();
  const profile: InspectorProfile = {
    id,
    email: emailNorm,
    first_name: defaults?.first_name?.trim() ?? '',
    last_name: defaults?.last_name?.trim() ?? '',
    matricule: defaults?.matricule?.trim() ?? '',
    phone: defaults?.phone?.trim() ?? '',
    title: defaults?.title?.trim() || (isBootstrap ? 'Administrateur National' : "Inspecteur d'Orientation"),
    drena: defaults?.drena?.trim() ?? '',
    cio_antenna: defaults?.cio_antenna?.trim() ?? '',
    timezone: defaults?.timezone || CI_TIMEZONE,
    currency: defaults?.currency || CI_CURRENCY,
    avatar_url: defaults?.avatar_url ?? '',
    professional_notes: defaults?.professional_notes ?? '',
    role: isBootstrap ? 'national_admin' : 'inspector',
    onboarding_completed: false,
    created_at: timestamp,
    updated_at: timestamp,
    sync_status: 'pending',
  };

  await localDb.transaction('rw', localDb.profiles, localDb.sync_queue, localDb.audit_logs, async () => {
    await localDb.profiles.put(profile);
    await enqueueSync(id, 'profiles', id, 'create', {...profile});
    await appendAuditLog(
      id,
      'CREATE',
      'profiles',
      id,
      `Création du profil (${profile.role === 'national_admin' ? 'Administrateur National' : 'Inspecteur'} · ${profile.email})`
    );
  });

  return profile;
}

export async function updateProfile(
  ownerId: string,
  patch: Partial<Omit<InspectorProfile, 'id' | 'created_at' | 'updated_at' | 'sync_status'>>
): Promise<InspectorProfile> {
  const existing = await localDb.profiles.get(ownerId);
  if (!existing) throw new Error('Profil introuvable dans le stockage local.');

  const updated: InspectorProfile = {
    ...existing,
    ...patch,
    role:
      normalizeEmail(existing.email) === BOOTSTRAP_ADMIN_EMAIL
        ? 'national_admin'
        : existing.role,
    updated_at: nowIso(),
    sync_status: 'pending',
  };

  await localDb.transaction('rw', localDb.profiles, localDb.sync_queue, localDb.audit_logs, async () => {
    await localDb.profiles.put(updated);
    await enqueueSync(ownerId, 'profiles', ownerId, 'update', {...updated});
    await appendAuditLog(ownerId, 'UPDATE', 'profiles', ownerId, 'Mise à jour du profil utilisateur');
  });

  return updated;
}

export async function saveUserAuthorization(
  actorOwnerId: string,
  input: Omit<
    UserAuthorization,
    'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'
  >,
  existingId?: string
): Promise<UserAuthorization> {
  const actor = await localDb.profiles.get(actorOwnerId);
  const actorEmail = normalizeEmail(actor?.email);
  const actorAuthz = await findAuthorizationForUser(actorOwnerId, actorEmail);
  const isActorBootstrap = actorEmail === BOOTSTRAP_ADMIN_EMAIL;
  const canManageAssignments =
    isActorBootstrap ||
    (actorAuthz?.is_active &&
      actorAuthz.role === 'national_admin' &&
      (actorAuthz.permissions.includes('gestion_affectations') ||
        actorAuthz.permissions.includes('gestion_administrateurs')));

  if (!canManageAssignments) {
    throw new Error(
      'Accès refusé : seul un Administrateur National autorisé peut gérer les affectations et autorisations.'
    );
  }

  const targetEmail = normalizeEmail(input.email);
  if (!targetEmail || !targetEmail.includes('@')) {
    throw new Error('Une adresse e-mail valide est obligatoire pour l’affectation.');
  }

  const resolvedRole = targetEmail === BOOTSTRAP_ADMIN_EMAIL ? 'national_admin' : input.role;
  const uniqueEstIds = Array.from(new Set(input.assigned_establishment_ids.filter(Boolean)));
  if (resolvedRole === 'inspector' && uniqueEstIds.length > 1) {
    throw new Error(
      'Règle 1 compte = 1 établissement : un compte inspecteur ne peut être rattaché qu’à un seul établissement. Créez un second compte avec une adresse e-mail distincte pour suivre un autre établissement.'
    );
  }

  const canManageAdmins =
    isActorBootstrap ||
    (actorAuthz?.role === 'national_admin' &&
      actorAuthz.permissions.includes('gestion_administrateurs'));
  if (input.role === 'national_admin' && !canManageAdmins) {
    throw new Error(
      'Seul un Administrateur National habilité (« gestion_administrateurs ») peut nommer un administrateur.'
    );
  }

  const timestamp = nowIso();
  const docId =
    existingId ??
    (input.user_id?.trim() ||
      `authz_${targetEmail.replace(/[^a-z0-9]/g, '_').slice(0, 80)}`);

  const allExisting = await localDb.user_authorizations.filter((a) => !a.deleted_at).toArray();
  const duplicate = allExisting.find(
    (a) => normalizeEmail(a.email) === targetEmail && a.id !== docId
  );
  if (duplicate) {
    throw new Error(`Une fiche d’autorisation existe déjà pour ${targetEmail}.`);
  }

  let saved!: UserAuthorization;
  await localDb.transaction(
    'rw',
    [localDb.user_authorizations, localDb.profiles, localDb.sync_queue, localDb.audit_logs],
    async () => {
      const current = await localDb.user_authorizations.get(docId);
      const matchedProfile = await localDb.profiles
        .filter((p) => normalizeEmail(p.email) === targetEmail)
        .first();
      const resolvedUserId = input.user_id?.trim() || matchedProfile?.id || current?.user_id || null;

      saved = {
        id: docId,
        owner_id: current?.owner_id || actorOwnerId,
        user_id: resolvedUserId,
        email: targetEmail,
        display_name: input.display_name.trim() || matchedProfile?.first_name || targetEmail,
        role: resolvedRole,
        assigned_establishment_ids:
          resolvedRole === 'inspector' ? uniqueEstIds.slice(0, 1) : uniqueEstIds.slice(0, 50),
        supervised_drenas: Array.from(new Set(input.supervised_drenas)).slice(0, 45),
        permissions:
          targetEmail === BOOTSTRAP_ADMIN_EMAIL
            ? [...ALL_ADMIN_PERMISSIONS]
            : resolvedRole === 'national_admin'
            ? Array.from(new Set(input.permissions))
            : [],
        can_edit_students: input.can_edit_students,
        is_active: targetEmail === BOOTSTRAP_ADMIN_EMAIL ? true : input.is_active,
        granted_by: actorEmail || actorOwnerId,
        notes: input.notes.trim(),
        created_at: current?.created_at ?? timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };

      await localDb.user_authorizations.put(saved);
      await enqueueSync(
        actorOwnerId,
        'user_authorizations',
        saved.id,
        current ? 'update' : 'create',
        {...saved}
      );
      await appendAuditLog(
        actorOwnerId,
        current ? 'UPDATE' : 'CREATE',
        'user_authorizations',
        saved.id,
        `Autorisation ${saved.role === 'national_admin' ? 'Admin National' : 'Inspecteur'} pour ${saved.email} (${saved.assigned_establishment_ids.length} étab.)`
      );
    }
  );

  return saved;
}

export async function softDeleteUserAuthorization(
  actorOwnerId: string,
  authzId: string
): Promise<void> {
  const actor = await localDb.profiles.get(actorOwnerId);
  const actorEmail = normalizeEmail(actor?.email);
  const actorAuthz = await findAuthorizationForUser(actorOwnerId, actorEmail);
  const canManage =
    actorEmail === BOOTSTRAP_ADMIN_EMAIL ||
    (actorAuthz?.is_active &&
      actorAuthz.role === 'national_admin' &&
      actorAuthz.permissions.includes('gestion_affectations'));
  if (!canManage) {
    throw new Error('Seul un Administrateur National autorisé peut révoquer une affectation.');
  }

  const timestamp = nowIso();
  await localDb.transaction(
    'rw',
    [localDb.user_authorizations, localDb.sync_queue, localDb.audit_logs],
    async () => {
      const current = await localDb.user_authorizations.get(authzId);
      if (!current) throw new Error('Autorisation introuvable.');
      if (normalizeEmail(current.email) === BOOTSTRAP_ADMIN_EMAIL) {
        throw new Error('Le compte administrateur principal ne peut pas être révoqué.');
      }
      const deleted: UserAuthorization = {
        ...current,
        is_active: false,
        assigned_establishment_ids: [],
        deleted_at: timestamp,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.user_authorizations.put(deleted);
      await enqueueSync(actorOwnerId, 'user_authorizations', authzId, 'delete', {...deleted});
      await appendAuditLog(
        actorOwnerId,
        'DELETE',
        'user_authorizations',
        authzId,
        `Révocation des accès pour ${current.email}`
      );
    }
  );
}

// -----------------------------------------------------------------------------
// Années scolaires
// -----------------------------------------------------------------------------
export async function saveAcademicYear(
  ownerId: string,
  input: Omit<AcademicYear, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<AcademicYear> {
  const timestamp = nowIso();
  const labelNormalized = input.label.trim();

  const siblings = await localDb.academic_years
    .where('owner_id')
    .equals(ownerId)
    .and((y) => !y.deleted_at)
    .toArray();

  const duplicate = siblings.find((y) => y.label === labelNormalized && y.id !== existingId);
  if (duplicate) {
    throw new Error(`L'année scolaire « ${labelNormalized} » existe déjà.`);
  }

  let saved!: AcademicYear;

  await localDb.transaction('rw', localDb.academic_years, localDb.sync_queue, localDb.audit_logs, async () => {
    if (input.is_active) {
      for (const s of siblings) {
        if (s.is_active && s.id !== existingId) {
          const deactivated: AcademicYear = {
            ...s,
            is_active: false,
            updated_at: timestamp,
            sync_status: 'pending',
          };
          await localDb.academic_years.put(deactivated);
          await enqueueSync(ownerId, 'academic_years', s.id, 'update', {...deactivated});
        }
      }
    }

    if (existingId) {
      const current = await localDb.academic_years.get(existingId);
      if (!current || current.owner_id !== ownerId) throw new Error('Année scolaire introuvable.');
      saved = {
        ...current,
        ...input,
        label: labelNormalized,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.academic_years.put(saved);
      await enqueueSync(ownerId, 'academic_years', saved.id, 'update', {...saved});
      await appendAuditLog(ownerId, 'UPDATE', 'academic_years', saved.id, `Modification de l'année ${saved.label}`);
    } else {
      const shouldActivate = input.is_active || siblings.length === 0;
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        label: labelNormalized,
        is_active: shouldActivate,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.academic_years.put(saved);
      await enqueueSync(ownerId, 'academic_years', saved.id, 'create', {...saved});
      await appendAuditLog(ownerId, 'CREATE', 'academic_years', saved.id, `Ajout de l'année scolaire ${saved.label}`);
    }
  });

  return saved;
}

export async function activateAcademicYear(ownerId: string, yearId: string): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.academic_years, localDb.sync_queue, localDb.audit_logs, async () => {
    const years = await localDb.academic_years
      .where('owner_id')
      .equals(ownerId)
      .and((y) => !y.deleted_at)
      .toArray();
    const target = years.find((y) => y.id === yearId);
    if (!target) throw new Error('Année scolaire introuvable.');

    for (const y of years) {
      const nextActive = y.id === yearId;
      if (y.is_active !== nextActive) {
        const updated: AcademicYear = {
          ...y,
          is_active: nextActive,
          updated_at: timestamp,
          sync_status: 'pending',
        };
        await localDb.academic_years.put(updated);
        await enqueueSync(ownerId, 'academic_years', y.id, 'update', {...updated});
      }
    }
    await appendAuditLog(ownerId, 'UPDATE', 'academic_years', yearId, `Activation de l'année scolaire ${target.label}`);
  });
}

export async function softDeleteAcademicYear(ownerId: string, yearId: string): Promise<void> {
  const linkedClasses = await localDb.classes
    .where('academic_year_id')
    .equals(yearId)
    .and((c) => c.owner_id === ownerId && !c.deleted_at)
    .count();
  if (linkedClasses > 0) {
    throw new Error(
      `Suppression impossible : ${linkedClasses} classe(s) sont rattachées à cette année scolaire.`
    );
  }
  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.academic_years, localDb.sync_queue, localDb.audit_logs, async () => {
    const current = await localDb.academic_years.get(yearId);
    if (!current || current.owner_id !== ownerId) throw new Error('Année scolaire introuvable.');
    const deleted: AcademicYear = {
      ...current,
      is_active: false,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: 'pending',
    };
    await localDb.academic_years.put(deleted);
    await enqueueSync(ownerId, 'academic_years', yearId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'academic_years', yearId, `Suppression de l'année scolaire ${current.label}`);
  });
}

// -----------------------------------------------------------------------------
// Établissements & DRENA
// -----------------------------------------------------------------------------
export async function saveEstablishment(
  ownerId: string,
  input: Omit<Establishment, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Establishment> {
  const timestamp = nowIso();
  const current = existingId ? await localDb.establishments.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) {
    throw new Error('Établissement introuvable.');
  }
  await assertEstablishmentWriteAllowed(ownerId, existingId ?? null, current?.owner_id, 'establishment');

  let saved!: Establishment;
  await localDb.transaction('rw', localDb.establishments, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        name: input.name.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.establishments.put(saved);
      await enqueueSync(ownerId, 'establishments', saved.id, 'update', {...saved});
      await appendAuditLog(ownerId, 'UPDATE', 'establishments', saved.id, `Modification de ${saved.name}`);
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        name: input.name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.establishments.put(saved);
      await enqueueSync(ownerId, 'establishments', saved.id, 'create', {...saved});
      await appendAuditLog(ownerId, 'CREATE', 'establishments', saved.id, `Ajout de l'établissement ${saved.name} (${saved.drena})`);
    }
  });

  return saved;
}

export async function softDeleteEstablishment(ownerId: string, establishmentId: string): Promise<void> {
  const current = await localDb.establishments.get(establishmentId);
  if (!current || current.deleted_at) throw new Error('Établissement introuvable.');
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'establishment');

  const linkedClasses = await localDb.classes
    .where('establishment_id')
    .equals(establishmentId)
    .and((c) => !c.deleted_at)
    .count();
  if (linkedClasses > 0) {
    throw new Error(
      `Suppression impossible : ${linkedClasses} classe(s) dépendent de cet établissement. Supprimez-les d'abord.`
    );
  }
  const linkedStudents = await localDb.students
    .where('establishment_id')
    .equals(establishmentId)
    .and((s) => !s.deleted_at)
    .count();
  if (linkedStudents > 0) {
    throw new Error(
      `Suppression impossible : ${linkedStudents} élève(s) sont rattachés à cet établissement.`
    );
  }
  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.establishments, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: Establishment = {
      ...current,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: 'pending',
    };
    await localDb.establishments.put(deleted);
    await enqueueSync(ownerId, 'establishments', establishmentId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'establishments', establishmentId, `Suppression de l'établissement ${current.name}`);
  });
}

// -----------------------------------------------------------------------------
// Classes & Niveaux
// -----------------------------------------------------------------------------
export async function saveSchoolClass(
  ownerId: string,
  input: Omit<SchoolClass, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<SchoolClass> {
  const timestamp = nowIso();
  let saved!: SchoolClass;

  const est = await localDb.establishments.get(input.establishment_id);
  if (!est || est.deleted_at) {
    throw new Error('Établissement sélectionné invalide.');
  }
  const current = existingId ? await localDb.classes.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) {
    throw new Error('Classe introuvable.');
  }
  await assertEstablishmentWriteAllowed(ownerId, input.establishment_id, current?.owner_id, 'data');

  const yr = await localDb.academic_years.get(input.academic_year_id);
  if (!yr || yr.deleted_at) {
    throw new Error('Année scolaire sélectionnée invalide.');
  }

  await localDb.transaction('rw', localDb.classes, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        name: input.name.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.classes.put(saved);
      await enqueueSync(ownerId, 'classes', saved.id, 'update', {...saved});
      await appendAuditLog(ownerId, 'UPDATE', 'classes', saved.id, `Modification de la classe ${saved.name} (${est.name})`);
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        name: input.name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.classes.put(saved);
      await enqueueSync(ownerId, 'classes', saved.id, 'create', {...saved});
      await appendAuditLog(ownerId, 'CREATE', 'classes', saved.id, `Ajout de la classe ${saved.name} (${est.name})`);
    }
  });

  return saved;
}

export async function softDeleteSchoolClass(ownerId: string, classId: string): Promise<void> {
  const current = await localDb.classes.get(classId);
  if (!current || current.deleted_at) throw new Error('Classe introuvable.');
  await assertEstablishmentWriteAllowed(ownerId, current.establishment_id, current.owner_id, 'data');

  const linkedStudents = await localDb.students
    .where('class_id')
    .equals(classId)
    .and((s) => !s.deleted_at)
    .count();
  if (linkedStudents > 0) {
    throw new Error(
      `Suppression impossible : ${linkedStudents} élève(s) sont inscrits dans cette classe.`
    );
  }
  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.classes, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: SchoolClass = {
      ...current,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: 'pending',
    };
    await localDb.classes.put(deleted);
    await enqueueSync(ownerId, 'classes', classId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'classes', classId, `Suppression de la classe ${current.name}`);
  });
}

// -----------------------------------------------------------------------------
// Élèves (Phase 2) — journaux d'audit sans données nominatives de mineurs
// -----------------------------------------------------------------------------
export async function saveStudent(
  ownerId: string,
  input: Omit<Student, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Student> {
  const timestamp = nowIso();
  const matriculeNorm = input.matricule.trim().toUpperCase();
  if (!matriculeNorm) throw new Error('Le matricule élève est obligatoire.');
  if (!input.last_name.trim() || !input.first_name.trim()) {
    throw new Error('Les nom et prénoms de l’élève sont obligatoires.');
  }

  const est = await localDb.establishments.get(input.establishment_id);
  if (!est || est.deleted_at) {
    throw new Error('Établissement sélectionné invalide.');
  }
  const current = existingId ? await localDb.students.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) {
    throw new Error('Fiche élève introuvable.');
  }
  await assertEstablishmentWriteAllowed(ownerId, input.establishment_id, current?.owner_id, 'data');

  const existingSameMatricule = await localDb.students
    .where('establishment_id')
    .equals(input.establishment_id)
    .and((s) => !s.deleted_at && s.matricule.toUpperCase() === matriculeNorm && s.id !== existingId)
    .first();

  if (existingSameMatricule) {
    throw new Error(`Un élève possède déjà le matricule « ${matriculeNorm} » dans cet établissement.`);
  }

  let saved!: Student;
  await localDb.transaction('rw', localDb.students, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        matricule: matriculeNorm,
        last_name: input.last_name.trim().toUpperCase(),
        first_name: input.first_name.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.students.put(saved);
      await enqueueSync(ownerId, 'students', saved.id, 'update', {...saved});
      await appendAuditLog(ownerId, 'UPDATE', 'students', saved.id, `Mise à jour dossier élève (${saved.id.slice(0, 8)})`);
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        matricule: matriculeNorm,
        last_name: input.last_name.trim().toUpperCase(),
        first_name: input.first_name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.students.put(saved);
      await enqueueSync(ownerId, 'students', saved.id, 'create', {...saved});
      await appendAuditLog(ownerId, 'CREATE', 'students', saved.id, `Création dossier élève (${saved.id.slice(0, 8)})`);
    }
  });
  return saved;
}

export async function softDeleteStudent(ownerId: string, studentId: string): Promise<void> {
  const current = await localDb.students.get(studentId);
  if (!current || current.deleted_at) throw new Error('Fiche élève introuvable.');
  await assertEstablishmentWriteAllowed(ownerId, current.establishment_id, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction(
    'rw',
    [
      localDb.students,
      localDb.guardians,
      localDb.school_results,
      localDb.student_projects,
      localDb.sync_queue,
      localDb.audit_logs,
    ],
    async () => {
      const deleted: Student = {
        ...current,
        deleted_at: timestamp,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.students.put(deleted);
      await enqueueSync(ownerId, 'students', studentId, 'delete', {...deleted});
      await appendAuditLog(ownerId, 'DELETE', 'students', studentId, `Suppression dossier élève (${studentId.slice(0, 8)})`);
    }
  );
}

export interface ImportedStudentRow {
  matricule: string;
  last_name: string;
  first_name: string;
  gender: 'F' | 'M';
  birth_date: string;
  birth_place: string;
  nationality: string;
  enrollment_status: Student['enrollment_status'];
  repeating_grade: boolean;
  scholarship_holder: boolean;
  guardian_name?: string;
  guardian_relationship?: string;
  guardian_phone?: string;
}

export async function importStudentsBatch(
  ownerId: string,
  establishmentId: string,
  academicYearId: string | null,
  classId: string | null,
  rows: ImportedStudentRow[],
  skipDuplicates = true
): Promise<{created: number; skipped: number; errors: string[]}> {
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, undefined, 'data');

  const existing = await localDb.students
    .where('establishment_id')
    .equals(establishmentId)
    .and((s) => !s.deleted_at)
    .toArray();
  const knownMatricules = new Set(existing.map((s) => s.matricule.toUpperCase()));

  let created = 0;
  let skipped = 0;
  const errors: string[] = [];
  const timestamp = nowIso();

  await localDb.transaction(
    'rw',
    localDb.students,
    localDb.guardians,
    localDb.sync_queue,
    localDb.audit_logs,
    async () => {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const mat = r.matricule.trim().toUpperCase();
        if (!mat || !r.last_name.trim() || !r.first_name.trim()) {
          errors.push(`Ligne ${i + 2} : matricule, nom ou prénom manquant.`);
          continue;
        }
        if (knownMatricules.has(mat)) {
          if (skipDuplicates) {
            skipped++;
            continue;
          }
          errors.push(`Ligne ${i + 2} : matricule ${mat} déjà existant.`);
          continue;
        }

        const student: Student = {
          id: crypto.randomUUID(),
          owner_id: ownerId,
          establishment_id: establishmentId,
          academic_year_id: academicYearId,
          class_id: classId,
          matricule: mat,
          last_name: r.last_name.trim().toUpperCase(),
          first_name: r.first_name.trim(),
          gender: r.gender,
          birth_date: r.birth_date || '',
          birth_place: r.birth_place || '',
          nationality: r.nationality || 'Ivoirienne',
          enrollment_status: r.enrollment_status || 'Actif',
          repeating_grade: Boolean(r.repeating_grade),
          scholarship_holder: Boolean(r.scholarship_holder),
          health_accessibility_notes: '',
          general_notes: '',
          created_at: timestamp,
          updated_at: timestamp,
          deleted_at: null,
          sync_status: 'pending',
        };
        await localDb.students.put(student);
        await enqueueSync(ownerId, 'students', student.id, 'create', {...student});
        knownMatricules.add(mat);
        created++;

        if (r.guardian_name?.trim()) {
          const guardian: Guardian = {
            id: crypto.randomUUID(),
            owner_id: ownerId,
            establishment_id: establishmentId,
            student_id: student.id,
            full_name: r.guardian_name.trim(),
            relationship: r.guardian_relationship?.trim() || 'Parent',
            phone: r.guardian_phone?.trim() || '',
            secondary_phone: '',
            email: '',
            profession: '',
            address: '',
            is_primary: true,
            created_at: timestamp,
            updated_at: timestamp,
            deleted_at: null,
            sync_status: 'pending',
          };
          await localDb.guardians.put(guardian);
          await enqueueSync(ownerId, 'guardians', guardian.id, 'create', {...guardian});
        }
      }

      if (created > 0) {
        await appendAuditLog(
          ownerId,
          'IMPORT',
          'students',
          null,
          `Import Excel : ${created} élève(s) ajouté(s), ${skipped} doublon(s) ignoré(s)`
        );
      }
    }
  );

  return {created, skipped, errors};
}

async function resolveStudentEstablishmentId(
  studentId: string,
  explicit?: string | null
): Promise<string | null> {
  if (explicit) return explicit;
  const student = await localDb.students.get(studentId);
  return student?.establishment_id ?? null;
}

async function resolveInterviewEstablishmentId(
  interviewId: string,
  explicit?: string | null
): Promise<string | null> {
  if (explicit) return explicit;
  const interview = await localDb.interviews.get(interviewId);
  if (interview?.establishment_id) return interview.establishment_id;
  if (interview?.student_id) {
    return resolveStudentEstablishmentId(interview.student_id, null);
  }
  return null;
}

// -----------------------------------------------------------------------------
// Responsables légaux (Guardians)
// -----------------------------------------------------------------------------
export async function saveGuardian(
  ownerId: string,
  input: Omit<Guardian, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Guardian> {
  const timestamp = nowIso();
  if (!input.full_name.trim()) throw new Error('Le nom du responsable légal est obligatoire.');
  const current = existingId ? await localDb.guardians.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Responsable introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: Guardian;
  await localDb.transaction('rw', localDb.guardians, localDb.sync_queue, localDb.audit_logs, async () => {
    if (input.is_primary) {
      const others = await localDb.guardians
        .where('student_id')
        .equals(input.student_id)
        .and((g) => !g.deleted_at && g.is_primary && g.id !== existingId)
        .toArray();
      for (const o of others) {
        const updated = {...o, is_primary: false, updated_at: timestamp, sync_status: 'pending' as const};
        await localDb.guardians.put(updated);
        await enqueueSync(ownerId, 'guardians', o.id, 'update', {...updated});
      }
    }

    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        full_name: input.full_name.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.guardians.put(saved);
      await enqueueSync(ownerId, 'guardians', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        full_name: input.full_name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.guardians.put(saved);
      await enqueueSync(ownerId, 'guardians', saved.id, 'create', {...saved});
    }
    await appendAuditLog(ownerId, existingId ? 'UPDATE' : 'CREATE', 'guardians', saved.id, `Mise à jour responsable (${saved.id.slice(0, 8)})`);
  });
  return saved;
}

export async function softDeleteGuardian(ownerId: string, guardianId: string): Promise<void> {
  const current = await localDb.guardians.get(guardianId);
  if (!current || current.deleted_at) throw new Error('Responsable introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.guardians, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: Guardian = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.guardians.put(deleted);
    await enqueueSync(ownerId, 'guardians', guardianId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'guardians', guardianId, `Suppression responsable (${guardianId.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Résultats scolaires
// -----------------------------------------------------------------------------
export async function saveSchoolResult(
  ownerId: string,
  input: Omit<SchoolResult, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<SchoolResult> {
  const timestamp = nowIso();
  if (input.score !== null && (input.score < 0 || input.score > 20)) {
    throw new Error('La note doit être comprise entre 0 et 20.');
  }
  if (input.general_average !== null && (input.general_average < 0 || input.general_average > 20)) {
    throw new Error('La moyenne générale doit être comprise entre 0 et 20.');
  }
  const current = existingId ? await localDb.school_results.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Résultat introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: SchoolResult;
  await localDb.transaction('rw', localDb.school_results, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.school_results.put(saved);
      await enqueueSync(ownerId, 'school_results', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.school_results.put(saved);
      await enqueueSync(ownerId, 'school_results', saved.id, 'create', {...saved});
    }
    await appendAuditLog(ownerId, existingId ? 'UPDATE' : 'CREATE', 'school_results', saved.id, `Saisie résultat ${saved.period_label}`);
  });
  return saved;
}

export async function softDeleteSchoolResult(ownerId: string, resultId: string): Promise<void> {
  const current = await localDb.school_results.get(resultId);
  if (!current || current.deleted_at) throw new Error('Résultat introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.school_results, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: SchoolResult = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.school_results.put(deleted);
    await enqueueSync(ownerId, 'school_results', resultId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'school_results', resultId, `Suppression résultat (${resultId.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Projets personnels & professionnels
// -----------------------------------------------------------------------------
export async function saveStudentProject(
  ownerId: string,
  input: Omit<StudentProject, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<StudentProject> {
  const timestamp = nowIso();
  if (!input.title.trim()) throw new Error('L’intitulé du projet est obligatoire.');
  const current = existingId ? await localDb.student_projects.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Projet introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: StudentProject;
  await localDb.transaction('rw', localDb.student_projects, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        title: input.title.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.student_projects.put(saved);
      await enqueueSync(ownerId, 'student_projects', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        title: input.title.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.student_projects.put(saved);
      await enqueueSync(ownerId, 'student_projects', saved.id, 'create', {...saved});
    }
    await appendAuditLog(ownerId, existingId ? 'UPDATE' : 'CREATE', 'student_projects', saved.id, `Projet élève (${saved.status})`);
  });
  return saved;
}

export async function softDeleteStudentProject(ownerId: string, projectId: string): Promise<void> {
  const current = await localDb.student_projects.get(projectId);
  if (!current || current.deleted_at) throw new Error('Projet introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.student_projects, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: StudentProject = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.student_projects.put(deleted);
    await enqueueSync(ownerId, 'student_projects', projectId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'student_projects', projectId, `Suppression projet (${projectId.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Entretiens (individuels, collectifs, parents, téléphoniques)
// -----------------------------------------------------------------------------
export async function saveInterview(
  ownerId: string,
  input: Omit<Interview, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Interview> {
  const timestamp = nowIso();
  if (!input.theme.trim()) throw new Error('Le thème de l’entretien est obligatoire.');
  const current = existingId ? await localDb.interviews.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Entretien introuvable.');
  const establishmentId =
    input.establishment_id ||
    (input.student_id ? await resolveStudentEstablishmentId(input.student_id, null) : null) ||
    current?.establishment_id ||
    '';
  if (!establishmentId) {
    throw new Error('Veuillez sélectionner un établissement pour enregistrer l’entretien.');
  }
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: Interview;
  await localDb.transaction('rw', localDb.interviews, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        theme: input.theme.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.interviews.put(saved);
      await enqueueSync(ownerId, 'interviews', saved.id, 'update', {...saved});
      await appendAuditLog(
        ownerId,
        'UPDATE',
        'interviews',
        saved.id,
        `Modification entretien ${saved.interview_type} (${saved.id.slice(0, 8)})`
      );
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        theme: input.theme.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.interviews.put(saved);
      await enqueueSync(ownerId, 'interviews', saved.id, 'create', {...saved});
      await appendAuditLog(
        ownerId,
        'CREATE',
        'interviews',
        saved.id,
        `Enregistrement entretien ${saved.interview_type} (${saved.id.slice(0, 8)})`
      );
    }
  });
  return saved;
}

export async function softDeleteInterview(ownerId: string, interviewId: string): Promise<void> {
  const current = await localDb.interviews.get(interviewId);
  if (!current || current.deleted_at) throw new Error('Entretien introuvable.');
  const establishmentId =
    current.establishment_id ||
    (current.student_id ? await resolveStudentEstablishmentId(current.student_id, null) : null);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.interviews, localDb.interview_followups, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: Interview = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.interviews.put(deleted);
    await enqueueSync(ownerId, 'interviews', interviewId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'interviews', interviewId, `Suppression entretien (${interviewId.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Suivis d'entretien
// -----------------------------------------------------------------------------
export async function saveInterviewFollowup(
  ownerId: string,
  input: Omit<InterviewFollowup, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<InterviewFollowup> {
  const timestamp = nowIso();
  if (!input.action_taken.trim()) throw new Error('L’action réalisée est obligatoire.');
  const current = existingId ? await localDb.interview_followups.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Suivi introuvable.');
  const establishmentId = await resolveInterviewEstablishmentId(
    input.interview_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: InterviewFollowup;
  await localDb.transaction('rw', localDb.interview_followups, localDb.sync_queue, localDb.audit_logs, async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        action_taken: input.action_taken.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.interview_followups.put(saved);
      await enqueueSync(ownerId, 'interview_followups', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        action_taken: input.action_taken.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.interview_followups.put(saved);
      await enqueueSync(ownerId, 'interview_followups', saved.id, 'create', {...saved});
    }
    await appendAuditLog(ownerId, existingId ? 'UPDATE' : 'CREATE', 'interview_followups', saved.id, `Suivi entretien (${saved.is_resolved ? 'résolu' : 'en cours'})`);
  });
  return saved;
}

export async function softDeleteInterviewFollowup(ownerId: string, followupId: string): Promise<void> {
  const current = await localDb.interview_followups.get(followupId);
  if (!current || current.deleted_at) throw new Error('Suivi introuvable.');
  const establishmentId = await resolveInterviewEstablishmentId(current.interview_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', localDb.interview_followups, localDb.sync_queue, localDb.audit_logs, async () => {
    const deleted: InterviewFollowup = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.interview_followups.put(deleted);
    await enqueueSync(ownerId, 'interview_followups', followupId, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'interview_followups', followupId, `Suppression suivi (${followupId.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Orientation scolaire (Phase 3) — journaux d'audit sans données nominatives
// -----------------------------------------------------------------------------
export async function saveOrientationChoice(
  ownerId: string,
  input: Omit<OrientationChoice, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<OrientationChoice> {
  const timestamp = nowIso();
  if (!input.target_series_or_program.trim()) {
    throw new Error('La série ou filière visée est obligatoire.');
  }
  const current = existingId ? await localDb.orientation_choices.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Vœu introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: OrientationChoice;
  await localDb.transaction('rw', [localDb.orientation_choices, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.orientation_choices.put(saved);
      await enqueueSync(ownerId, 'orientation_choices', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.orientation_choices.put(saved);
      await enqueueSync(ownerId, 'orientation_choices', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'orientation_choices',
      saved.id,
      `Vœu d’orientation rang ${saved.choice_rank} (${saved.status})`
    );
  });
  return saved;
}

export async function softDeleteOrientationChoice(ownerId: string, id: string): Promise<void> {
  const current = await localDb.orientation_choices.get(id);
  if (!current || current.deleted_at) throw new Error('Vœu introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.orientation_choices, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: OrientationChoice = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.orientation_choices.put(deleted);
    await enqueueSync(ownerId, 'orientation_choices', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'orientation_choices', id, `Suppression vœu (${id.slice(0, 8)})`);
  });
}

export async function saveOrientationDecision(
  ownerId: string,
  input: Omit<OrientationDecision, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<OrientationDecision> {
  const timestamp = nowIso();
  if (!input.proposed_series_or_program.trim()) {
    throw new Error('La série ou filière proposée/décidée est obligatoire.');
  }
  const current = existingId ? await localDb.orientation_decisions.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Proposition/décision introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: OrientationDecision;
  await localDb.transaction('rw', [localDb.orientation_decisions, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.orientation_decisions.put(saved);
      await enqueueSync(ownerId, 'orientation_decisions', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.orientation_decisions.put(saved);
      await enqueueSync(ownerId, 'orientation_decisions', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'orientation_decisions',
      saved.id,
      `${saved.decision_stage} (${saved.decision_status})`
    );
  });
  return saved;
}

export async function softDeleteOrientationDecision(ownerId: string, id: string): Promise<void> {
  const current = await localDb.orientation_decisions.get(id);
  if (!current || current.deleted_at) throw new Error('Décision introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.orientation_decisions, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: OrientationDecision = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.orientation_decisions.put(deleted);
    await enqueueSync(ownerId, 'orientation_decisions', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'orientation_decisions', id, `Suppression décision (${id.slice(0, 8)})`);
  });
}

export async function saveAssignment(
  ownerId: string,
  input: Omit<Assignment, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Assignment> {
  const timestamp = nowIso();
  if (!input.assigned_establishment.trim()) {
    throw new Error('L’établissement d’affectation est obligatoire.');
  }
  const current = existingId ? await localDb.assignments.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Affectation introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: Assignment;
  await localDb.transaction('rw', [localDb.assignments, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.assignments.put(saved);
      await enqueueSync(ownerId, 'assignments', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.assignments.put(saved);
      await enqueueSync(ownerId, 'assignments', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'assignments',
      saved.id,
      `Affectation (${saved.assignment_status})`
    );
  });
  return saved;
}

export async function softDeleteAssignment(ownerId: string, id: string): Promise<void> {
  const current = await localDb.assignments.get(id);
  if (!current || current.deleted_at) throw new Error('Affectation introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.assignments, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: Assignment = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.assignments.put(deleted);
    await enqueueSync(ownerId, 'assignments', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'assignments', id, `Suppression affectation (${id.slice(0, 8)})`);
  });
}

export async function saveReorientation(
  ownerId: string,
  input: Omit<ReorientationRequest, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<ReorientationRequest> {
  const timestamp = nowIso();
  if (!input.requested_track_series.trim()) {
    throw new Error('La nouvelle série ou filière demandée est obligatoire.');
  }
  const current = existingId ? await localDb.reorientations.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Demande de réorientation introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(
    input.student_id,
    input.establishment_id ?? current?.establishment_id
  );
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current?.owner_id, 'data');

  let saved!: ReorientationRequest;
  await localDb.transaction('rw', [localDb.reorientations, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {
        ...current,
        ...input,
        establishment_id: establishmentId,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.reorientations.put(saved);
      await enqueueSync(ownerId, 'reorientations', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        establishment_id: establishmentId,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.reorientations.put(saved);
      await enqueueSync(ownerId, 'reorientations', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'reorientations',
      saved.id,
      `Demande de réorientation (${saved.status})`
    );
  });
  return saved;
}

export async function softDeleteReorientation(ownerId: string, id: string): Promise<void> {
  const current = await localDb.reorientations.get(id);
  if (!current || current.deleted_at) throw new Error('Demande introuvable.');
  const establishmentId = await resolveStudentEstablishmentId(current.student_id, current.establishment_id);
  await assertEstablishmentWriteAllowed(ownerId, establishmentId, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.reorientations, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: ReorientationRequest = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.reorientations.put(deleted);
    await enqueueSync(ownerId, 'reorientations', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'reorientations', id, `Suppression réorientation (${id.slice(0, 8)})`);
  });
}

// -----------------------------------------------------------------------------
// Métiers & Filières de formation (Phase 3)
// -----------------------------------------------------------------------------
export async function saveOccupation(
  ownerId: string,
  input: Omit<Occupation, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<Occupation> {
  const timestamp = nowIso();
  if (!input.title.trim()) throw new Error('L’intitulé du métier est obligatoire.');
  let saved!: Occupation;

  await localDb.transaction('rw', [localDb.occupations, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId) {
      const current = await localDb.occupations.get(existingId);
      if (!current || current.owner_id !== ownerId) throw new Error('Métier introuvable.');
      saved = {...current, ...input, title: input.title.trim(), updated_at: timestamp, sync_status: 'pending'};
      await localDb.occupations.put(saved);
      await enqueueSync(ownerId, 'occupations', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        title: input.title.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.occupations.put(saved);
      await enqueueSync(ownerId, 'occupations', saved.id, 'create', {...saved});
    }
    await appendAuditLog(ownerId, existingId ? 'UPDATE' : 'CREATE', 'occupations', saved.id, `Fiche métier : ${saved.title}`);
  });
  return saved;
}

export async function softDeleteOccupation(ownerId: string, id: string): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.occupations, localDb.sync_queue, localDb.audit_logs], async () => {
    const current = await localDb.occupations.get(id);
    if (!current || current.owner_id !== ownerId) throw new Error('Métier introuvable.');
    const deleted: Occupation = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.occupations.put(deleted);
    await enqueueSync(ownerId, 'occupations', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'occupations', id, `Suppression métier (${current.title})`);
  });
}

export async function saveTrainingProgram(
  ownerId: string,
  input: Omit<TrainingProgram, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<TrainingProgram> {
  const timestamp = nowIso();
  if (!input.program_name.trim() || !input.institution_name.trim()) {
    throw new Error('Le nom de la filière et l’établissement sont obligatoires.');
  }
  let saved!: TrainingProgram;

  await localDb.transaction('rw', [localDb.training_programs, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId) {
      const current = await localDb.training_programs.get(existingId);
      if (!current || current.owner_id !== ownerId) throw new Error('Filière introuvable.');
      saved = {
        ...current,
        ...input,
        program_name: input.program_name.trim(),
        institution_name: input.institution_name.trim(),
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.training_programs.put(saved);
      await enqueueSync(ownerId, 'training_programs', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        program_name: input.program_name.trim(),
        institution_name: input.institution_name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.training_programs.put(saved);
      await enqueueSync(ownerId, 'training_programs', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'training_programs',
      saved.id,
      `Filière de formation : ${saved.program_name}`
    );
  });
  return saved;
}

export async function softDeleteTrainingProgram(ownerId: string, id: string): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.training_programs, localDb.sync_queue, localDb.audit_logs], async () => {
    const current = await localDb.training_programs.get(id);
    if (!current || current.owner_id !== ownerId) throw new Error('Filière introuvable.');
    const deleted: TrainingProgram = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.training_programs.put(deleted);
    await enqueueSync(ownerId, 'training_programs', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'training_programs', id, `Suppression filière (${current.program_name})`);
  });
}

/** Import explicite (action utilisateur) du référentiel indicatif Métiers & Formations Côte d'Ivoire */
export async function importReferenceCatalog(
  ownerId: string
): Promise<{occupationsAdded: number; programsAdded: number}> {
  const existingOcc = await localDb.occupations
    .where('owner_id')
    .equals(ownerId)
    .and((o) => !o.deleted_at)
    .toArray();
  const existingProg = await localDb.training_programs
    .where('owner_id')
    .equals(ownerId)
    .and((p) => !p.deleted_at)
    .toArray();

  const knownOcc = new Set(existingOcc.map((o) => o.title.toLowerCase()));
  const knownProg = new Set(
    existingProg.map((p) => `${p.program_name.toLowerCase()}::${p.institution_name.toLowerCase()}`)
  );

  let occupationsAdded = 0;
  let programsAdded = 0;
  const timestamp = nowIso();

  await localDb.transaction(
    'rw',
    [localDb.occupations, localDb.training_programs, localDb.sync_queue, localDb.audit_logs],
    async () => {
      for (const seed of CI_REFERENCE_OCCUPATIONS) {
        if (knownOcc.has(seed.title.toLowerCase())) continue;
        const rec: Occupation = {
          id: crypto.randomUUID(),
          owner_id: ownerId,
          ...seed,
          created_at: timestamp,
          updated_at: timestamp,
          deleted_at: null,
          sync_status: 'pending',
        };
        await localDb.occupations.put(rec);
        await enqueueSync(ownerId, 'occupations', rec.id, 'create', {...rec});
        occupationsAdded++;
      }

      for (const seed of CI_REFERENCE_PROGRAMS) {
        const key = `${seed.program_name.toLowerCase()}::${seed.institution_name.toLowerCase()}`;
        if (knownProg.has(key)) continue;
        const rec: TrainingProgram = {
          id: crypto.randomUUID(),
          owner_id: ownerId,
          ...seed,
          created_at: timestamp,
          updated_at: timestamp,
          deleted_at: null,
          sync_status: 'pending',
        };
        await localDb.training_programs.put(rec);
        await enqueueSync(ownerId, 'training_programs', rec.id, 'create', {...rec});
        programsAdded++;
      }

      if (occupationsAdded > 0 || programsAdded > 0) {
        await appendAuditLog(
          ownerId,
          'IMPORT',
          'reference_catalog',
          null,
          `Import référentiel CI : ${occupationsAdded} métier(s), ${programsAdded} filière(s)`
        );
      }
    }
  );

  return {occupationsAdded, programsAdded};
}

// -----------------------------------------------------------------------------
// Activités professionnelles, Rapports & Modèles personnalisés (Phase 4)
// -----------------------------------------------------------------------------
export async function saveActivity(
  ownerId: string,
  input: Omit<ProfessionalActivity, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<ProfessionalActivity> {
  const timestamp = nowIso();
  if (!input.title.trim()) throw new Error('L’intitulé de l’activité est obligatoire.');
  const current = existingId ? await localDb.activities.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Activité introuvable.');
  await assertEstablishmentWriteAllowed(
    ownerId,
    input.establishment_id ?? current?.establishment_id ?? null,
    current?.owner_id,
    'data'
  );

  let saved!: ProfessionalActivity;
  await localDb.transaction('rw', [localDb.activities, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {...current, ...input, title: input.title.trim(), updated_at: timestamp, sync_status: 'pending'};
      await localDb.activities.put(saved);
      await enqueueSync(ownerId, 'activities', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        title: input.title.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.activities.put(saved);
      await enqueueSync(ownerId, 'activities', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'activities',
      saved.id,
      `Activité ${saved.activity_type} (${saved.status})`
    );
  });
  return saved;
}

export async function softDeleteActivity(ownerId: string, id: string): Promise<void> {
  const current = await localDb.activities.get(id);
  if (!current || current.deleted_at) throw new Error('Activité introuvable.');
  await assertEstablishmentWriteAllowed(ownerId, current.establishment_id ?? null, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.activities, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: ProfessionalActivity = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.activities.put(deleted);
    await enqueueSync(ownerId, 'activities', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'activities', id, `Suppression activité (${id.slice(0, 8)})`);
  });
}

export async function saveReport(
  ownerId: string,
  input: Omit<GeneratedReport, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<GeneratedReport> {
  const timestamp = nowIso();
  if (!input.title.trim()) throw new Error('Le titre du rapport est obligatoire.');
  const current = existingId ? await localDb.reports.get(existingId) : undefined;
  if (existingId && (!current || current.deleted_at)) throw new Error('Rapport introuvable.');
  await assertEstablishmentWriteAllowed(
    ownerId,
    input.establishment_id ?? current?.establishment_id ?? null,
    current?.owner_id,
    'data'
  );

  let saved!: GeneratedReport;
  await localDb.transaction('rw', [localDb.reports, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId && current) {
      saved = {...current, ...input, title: input.title.trim(), updated_at: timestamp, sync_status: 'pending'};
      await localDb.reports.put(saved);
      await enqueueSync(ownerId, 'reports', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        title: input.title.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.reports.put(saved);
      await enqueueSync(ownerId, 'reports', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'reports',
      saved.id,
      `Rapport ${saved.report_type} (${saved.status})`
    );
  });
  return saved;
}

export async function softDeleteReport(ownerId: string, id: string): Promise<void> {
  const current = await localDb.reports.get(id);
  if (!current || current.deleted_at) throw new Error('Rapport introuvable.');
  await assertEstablishmentWriteAllowed(ownerId, current.establishment_id ?? null, current.owner_id, 'data');

  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.reports, localDb.sync_queue, localDb.audit_logs], async () => {
    const deleted: GeneratedReport = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.reports.put(deleted);
    await enqueueSync(ownerId, 'reports', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'reports', id, `Suppression rapport (${id.slice(0, 8)})`);
  });
}

export async function saveReportTemplate(
  ownerId: string,
  input: Omit<ReportTemplate, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'>,
  existingId?: string
): Promise<ReportTemplate> {
  const timestamp = nowIso();
  if (!input.name.trim()) throw new Error('Le nom du modèle est obligatoire.');
  let saved!: ReportTemplate;

  await localDb.transaction('rw', [localDb.report_templates, localDb.sync_queue, localDb.audit_logs], async () => {
    if (existingId) {
      const current = await localDb.report_templates.get(existingId);
      if (!current || current.owner_id !== ownerId) throw new Error('Modèle introuvable.');
      saved = {...current, ...input, name: input.name.trim(), updated_at: timestamp, sync_status: 'pending'};
      await localDb.report_templates.put(saved);
      await enqueueSync(ownerId, 'report_templates', saved.id, 'update', {...saved});
    } else {
      saved = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        ...input,
        name: input.name.trim(),
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'pending',
      };
      await localDb.report_templates.put(saved);
      await enqueueSync(ownerId, 'report_templates', saved.id, 'create', {...saved});
    }
    await appendAuditLog(
      ownerId,
      existingId ? 'UPDATE' : 'CREATE',
      'report_templates',
      saved.id,
      `Modèle de rapport : ${saved.name}`
    );
  });
  return saved;
}

export async function softDeleteReportTemplate(ownerId: string, id: string): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction('rw', [localDb.report_templates, localDb.sync_queue, localDb.audit_logs], async () => {
    const current = await localDb.report_templates.get(id);
    if (!current || current.owner_id !== ownerId) throw new Error('Modèle introuvable.');
    const deleted: ReportTemplate = {...current, deleted_at: timestamp, updated_at: timestamp, sync_status: 'pending'};
    await localDb.report_templates.put(deleted);
    await enqueueSync(ownerId, 'report_templates', id, 'delete', {...deleted});
    await appendAuditLog(ownerId, 'DELETE', 'report_templates', id, `Suppression modèle (${id.slice(0, 8)})`);
  });
}

export async function saveDocumentWithChunks(
  ownerId: string,
  docInput: Omit<
    ProfessionalDocument,
    'id' | 'owner_id' | 'created_at' | 'updated_at' | 'deleted_at' | 'sync_status'
  >,
  chunks: {page_label: string; content: string; embedding?: number[] | null}[],
  existingId?: string
): Promise<ProfessionalDocument> {
  const timestamp = nowIso();
  if (!docInput.title.trim()) throw new Error('Le titre du document est obligatoire.');

  let saved!: ProfessionalDocument;

  await localDb.transaction(
    'rw',
    [localDb.documents, localDb.document_chunks, localDb.sync_queue, localDb.audit_logs],
    async () => {
      if (existingId) {
        const current = await localDb.documents.get(existingId);
        if (!current || current.owner_id !== ownerId) throw new Error('Document introuvable.');
        saved = {
          ...current,
          ...docInput,
          title: docInput.title.trim(),
          chunk_count: chunks.length > 0 ? chunks.length : current.chunk_count,
          updated_at: timestamp,
          sync_status: 'pending',
        };
        await localDb.documents.put(saved);
        if (chunks.length > 0) {
          await localDb.document_chunks.where('document_id').equals(existingId).delete();
        }
        await enqueueSync(ownerId, 'documents', saved.id, 'update', {...saved});
      } else {
        saved = {
          id: crypto.randomUUID(),
          owner_id: ownerId,
          ...docInput,
          title: docInput.title.trim(),
          chunk_count: chunks.length,
          created_at: timestamp,
          updated_at: timestamp,
          deleted_at: null,
          sync_status: 'pending',
        };
        await localDb.documents.put(saved);
        await enqueueSync(ownerId, 'documents', saved.id, 'create', {...saved});
      }

      if (chunks.length > 0) {
        const chunkRecords: DocumentChunk[] = chunks.map((ch, idx) => ({
          id: crypto.randomUUID(),
          owner_id: ownerId,
          document_id: saved.id,
          document_title: saved.title,
          reference_code: saved.reference_code,
          page_label: ch.page_label,
          chunk_index: idx,
          content: ch.content,
          embedding: ch.embedding ?? null,
          created_at: timestamp,
        }));
        await localDb.document_chunks.bulkPut(chunkRecords);
      }

      await appendAuditLog(
        ownerId,
        existingId ? 'UPDATE' : 'CREATE',
        'documents',
        saved.id,
        `Document ${saved.file_format.toUpperCase()} : ${saved.title} (${saved.chunk_count} passages)`
      );
    }
  );
  return saved;
}

export async function updateDocumentChunkEmbeddings(
  ownerId: string,
  documentId: string,
  updates: {id: string; embedding: number[]}[]
): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction(
    'rw',
    [localDb.documents, localDb.document_chunks, localDb.sync_queue],
    async () => {
      const current = await localDb.documents.get(documentId);
      if (!current || current.owner_id !== ownerId) throw new Error('Document introuvable.');
      for (const u of updates) {
        await localDb.document_chunks.update(u.id, {embedding: u.embedding});
      }
      const updatedDoc: ProfessionalDocument = {
        ...current,
        has_embeddings: true,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.documents.put(updatedDoc);
      await enqueueSync(ownerId, 'documents', documentId, 'update', {...updatedDoc});
    }
  );
}

export async function softDeleteDocument(ownerId: string, id: string): Promise<void> {
  const timestamp = nowIso();
  await localDb.transaction(
    'rw',
    [localDb.documents, localDb.document_chunks, localDb.sync_queue, localDb.audit_logs],
    async () => {
      const current = await localDb.documents.get(id);
      if (!current || current.owner_id !== ownerId) throw new Error('Document introuvable.');
      const deleted: ProfessionalDocument = {
        ...current,
        deleted_at: timestamp,
        updated_at: timestamp,
        sync_status: 'pending',
      };
      await localDb.documents.put(deleted);
      await localDb.document_chunks.where('document_id').equals(id).delete();
      await enqueueSync(ownerId, 'documents', id, 'delete', {...deleted});
      await appendAuditLog(ownerId, 'DELETE', 'documents', id, `Suppression document (${id.slice(0, 8)})`);
    }
  );
}

// -----------------------------------------------------------------------------
// Abonnements, licences & paiements Wave (lecture/cache local — activation serveur)
// -----------------------------------------------------------------------------
export async function ensureSubscriptionExists(
  ownerId: string,
  fallback: SubscriptionRecord
): Promise<SubscriptionRecord> {
  const existing = await localDb.subscriptions.where('owner_id').equals(ownerId).first();
  if (existing) return existing;
  await localDb.subscriptions.put(fallback);
  return fallback;
}

export async function recordVerifiedSubscriptionLocal(sub: SubscriptionRecord): Promise<void> {
  await localDb.subscriptions.put(sub);
}

export async function upsertPaymentTransactionLocal(tx: PaymentTransaction): Promise<void> {
  await localDb.payments.put(tx);
}

// -----------------------------------------------------------------------------
// Sauvegarde & Restauration JSON locale (compatible v1 à v8)
// -----------------------------------------------------------------------------
export interface BackupBundle {
  app: 'IO EXPERT';
  schema_version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  exported_at: string;
  owner_id: string;
  profile: InspectorProfile | null;
  user_authorizations?: UserAuthorization[];
  academic_years: AcademicYear[];
  establishments: Establishment[];
  classes: SchoolClass[];
  students?: Student[];
  guardians?: Guardian[];
  school_results?: SchoolResult[];
  student_projects?: StudentProject[];
  interviews?: Interview[];
  interview_followups?: InterviewFollowup[];
  orientation_choices?: OrientationChoice[];
  orientation_decisions?: OrientationDecision[];
  assignments?: Assignment[];
  reorientations?: ReorientationRequest[];
  occupations?: Occupation[];
  training_programs?: TrainingProgram[];
  activities?: ProfessionalActivity[];
  reports?: GeneratedReport[];
  report_templates?: ReportTemplate[];
  documents?: ProfessionalDocument[];
  document_chunks?: DocumentChunk[];
  sync_conflicts?: SyncConflict[];
  sync_history?: SyncHistoryEntry[];
  subscriptions?: SubscriptionRecord[];
  payments?: PaymentTransaction[];
  audit_logs: AuditLogEntry[];
}

export async function exportLocalBackup(ownerId: string): Promise<BackupBundle> {
  const [
    profile,
    user_authorizations,
    academic_years,
    establishments,
    classes,
    students,
    guardians,
    school_results,
    student_projects,
    interviews,
    interview_followups,
    orientation_choices,
    orientation_decisions,
    assignments,
    reorientations,
    occupations,
    training_programs,
    activities,
    reports,
    report_templates,
    documents,
    document_chunks,
    sync_conflicts,
    sync_history,
    subscriptions,
    payments,
    audit_logs,
  ] = await Promise.all([
    localDb.profiles.get(ownerId),
    localDb.user_authorizations.toArray(),
    localDb.academic_years.where('owner_id').equals(ownerId).toArray(),
    localDb.establishments.toArray(),
    localDb.classes.toArray(),
    localDb.students.toArray(),
    localDb.guardians.toArray(),
    localDb.school_results.toArray(),
    localDb.student_projects.toArray(),
    localDb.interviews.toArray(),
    localDb.interview_followups.toArray(),
    localDb.orientation_choices.toArray(),
    localDb.orientation_decisions.toArray(),
    localDb.assignments.toArray(),
    localDb.reorientations.toArray(),
    localDb.occupations.where('owner_id').equals(ownerId).toArray(),
    localDb.training_programs.where('owner_id').equals(ownerId).toArray(),
    localDb.activities.toArray(),
    localDb.reports.toArray(),
    localDb.report_templates.where('owner_id').equals(ownerId).toArray(),
    localDb.documents.where('owner_id').equals(ownerId).toArray(),
    localDb.document_chunks.where('owner_id').equals(ownerId).toArray(),
    localDb.sync_conflicts.where('owner_id').equals(ownerId).toArray(),
    localDb.sync_history.where('owner_id').equals(ownerId).toArray(),
    localDb.subscriptions.where('owner_id').equals(ownerId).toArray(),
    localDb.payments.where('owner_id').equals(ownerId).toArray(),
    localDb.audit_logs.where('owner_id').equals(ownerId).toArray(),
  ]);

  const emailNorm = normalizeEmail(profile?.email);
  const authz = await findAuthorizationForUser(ownerId, emailNorm);
  const authModeGuess: AuthMode = ownerId.startsWith('local-') ? 'local' : 'firebase';
  const effective = resolveEffectiveAuthorization(profile ?? null, authModeGuess, authz);
  const visibleEstIds = new Set(
    establishments
      .filter((e) => canAccessEstablishment(effective, e, authModeGuess, ownerId))
      .map((e) => e.id)
  );

  const scopedEstablishments = establishments.filter((e) => visibleEstIds.has(e.id));
  const scopedClasses = classes.filter((c) => visibleEstIds.has(c.establishment_id));
  const scopedStudents = students.filter((s) => visibleEstIds.has(s.establishment_id));
  const visibleStudentIds = new Set(scopedStudents.map((s) => s.id));
  const scopedInterviews = interviews.filter(
    (i) =>
      (i.establishment_id && visibleEstIds.has(i.establishment_id)) ||
      (i.student_id && visibleStudentIds.has(i.student_id)) ||
      (!i.establishment_id && !i.student_id && i.owner_id === ownerId)
  );
  const visibleInterviewIds = new Set(scopedInterviews.map((i) => i.id));

  return {
    app: 'IO EXPERT',
    schema_version: 8,
    exported_at: nowIso(),
    owner_id: ownerId,
    profile: profile ?? null,
    user_authorizations: effective.isNationalAdmin ? user_authorizations : [],
    academic_years,
    establishments: scopedEstablishments,
    classes: scopedClasses,
    students: scopedStudents,
    guardians: guardians.filter((g) => visibleStudentIds.has(g.student_id)),
    school_results: school_results.filter((r) => visibleStudentIds.has(r.student_id)),
    student_projects: student_projects.filter((p) => visibleStudentIds.has(p.student_id)),
    interviews: scopedInterviews,
    interview_followups: interview_followups.filter((f) => visibleInterviewIds.has(f.interview_id)),
    orientation_choices: orientation_choices.filter((c) => visibleStudentIds.has(c.student_id)),
    orientation_decisions: orientation_decisions.filter((d) => visibleStudentIds.has(d.student_id)),
    assignments: assignments.filter((a) => visibleStudentIds.has(a.student_id)),
    reorientations: reorientations.filter((r) => visibleStudentIds.has(r.student_id)),
    occupations,
    training_programs,
    activities: activities.filter(
      (a) =>
        (a.establishment_id && visibleEstIds.has(a.establishment_id)) ||
        (!a.establishment_id && a.owner_id === ownerId)
    ),
    reports: reports.filter(
      (r) =>
        (r.establishment_id && visibleEstIds.has(r.establishment_id)) ||
        (!r.establishment_id && r.owner_id === ownerId)
    ),
    report_templates,
    documents,
    document_chunks,
    sync_conflicts,
    sync_history,
    subscriptions,
    payments,
    audit_logs,
  };
}

export async function saveAutoLocalSnapshot(ownerId: string): Promise<{savedAt: string; totalRecords: number}> {
  const bundle = await exportLocalBackup(ownerId);
  const totalRecords =
    bundle.academic_years.length +
    bundle.establishments.length +
    bundle.classes.length +
    (bundle.students?.length ?? 0) +
    (bundle.interviews?.length ?? 0) +
    (bundle.orientation_decisions?.length ?? 0) +
    (bundle.activities?.length ?? 0) +
    (bundle.reports?.length ?? 0) +
    (bundle.documents?.length ?? 0);

  const savedAt = nowIso();
  // On stocke uniquement un snapshot compact (métadonnées hors chunks volumineux) dans app_meta
  const compactMeta = {
    savedAt,
    totalRecords,
    deviceLabel: getDeviceLabel(),
    counts: {
      establishments: bundle.establishments.length,
      classes: bundle.classes.length,
      students: bundle.students?.length ?? 0,
      interviews: bundle.interviews?.length ?? 0,
      activities: bundle.activities?.length ?? 0,
      reports: bundle.reports?.length ?? 0,
      documents: bundle.documents?.length ?? 0,
    },
  };
  await localDb.app_meta.put({
    key: `auto_local_snapshot:${ownerId}`,
    value: JSON.stringify(compactMeta),
  });
  return {savedAt, totalRecords};
}

export async function getLastAutoLocalSnapshot(
  ownerId: string
): Promise<{savedAt: string; totalRecords: number; deviceLabel: string} | null> {
  const row = await localDb.app_meta.get(`auto_local_snapshot:${ownerId}`);
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as {savedAt: string; totalRecords: number; deviceLabel: string};
  } catch {
    return null;
  }
}

export async function importLocalBackup(ownerId: string, bundle: BackupBundle): Promise<number> {
  if (
    bundle?.app !== 'IO EXPERT' ||
    ![1, 2, 3, 4, 5, 6, 7, 8].includes(bundle?.schema_version)
  ) {
    throw new Error('Format de sauvegarde IO EXPERT non reconnu.');
  }
  const actorProfile = await localDb.profiles.get(ownerId);
  const actorEmail = normalizeEmail(actorProfile?.email);
  const actorAuthz = await findAuthorizationForUser(ownerId, actorEmail);
  const actorEffective = resolveEffectiveAuthorization(
    actorProfile ?? null,
    ownerId.startsWith('local-') ? 'local' : 'firebase',
    actorAuthz
  );

  let importedCount = 0;
  await localDb.transaction(
    'rw',
    [
      localDb.user_authorizations,
      localDb.academic_years,
      localDb.establishments,
      localDb.classes,
      localDb.students,
      localDb.guardians,
      localDb.school_results,
      localDb.student_projects,
      localDb.interviews,
      localDb.interview_followups,
      localDb.orientation_choices,
      localDb.orientation_decisions,
      localDb.assignments,
      localDb.reorientations,
      localDb.occupations,
      localDb.training_programs,
      localDb.activities,
      localDb.reports,
      localDb.report_templates,
      localDb.documents,
      localDb.document_chunks,
      localDb.sync_conflicts,
      localDb.sync_history,
      localDb.sync_queue,
      localDb.audit_logs,
    ],
    async () => {
      const importTable = async <T extends {id: string; owner_id: string; sync_status: 'pending' | 'synced' | 'conflict' | 'failed'}>(
        rows: T[] | undefined,
        table: Table<T, string>,
        tableName: SyncEntityTable
      ) => {
        for (const row of rows ?? []) {
          const rec = {...row, owner_id: row.owner_id || ownerId, sync_status: 'pending' as const};
          await table.put(rec);
          await enqueueSync(ownerId, tableName, rec.id, 'update', {...rec});
          importedCount++;
        }
      };

      if (actorEffective.canManageAssignments && bundle.user_authorizations?.length) {
        await importTable(bundle.user_authorizations, localDb.user_authorizations, 'user_authorizations');
      }
      await importTable(bundle.academic_years, localDb.academic_years, 'academic_years');
      if (actorEffective.canManageEstablishments) {
        await importTable(bundle.establishments, localDb.establishments, 'establishments');
      }
      await importTable(bundle.classes, localDb.classes, 'classes');
      await importTable(bundle.students, localDb.students, 'students');
      await importTable(bundle.guardians, localDb.guardians, 'guardians');
      await importTable(bundle.school_results, localDb.school_results, 'school_results');
      await importTable(bundle.student_projects, localDb.student_projects, 'student_projects');
      await importTable(bundle.interviews, localDb.interviews, 'interviews');
      await importTable(bundle.interview_followups, localDb.interview_followups, 'interview_followups');
      await importTable(bundle.orientation_choices, localDb.orientation_choices, 'orientation_choices');
      await importTable(bundle.orientation_decisions, localDb.orientation_decisions, 'orientation_decisions');
      await importTable(bundle.assignments, localDb.assignments, 'assignments');
      await importTable(bundle.reorientations, localDb.reorientations, 'reorientations');
      await importTable(bundle.occupations, localDb.occupations, 'occupations');
      await importTable(bundle.training_programs, localDb.training_programs, 'training_programs');
      await importTable(bundle.activities, localDb.activities, 'activities');
      await importTable(bundle.reports, localDb.reports, 'reports');
      await importTable(bundle.report_templates, localDb.report_templates, 'report_templates');
      await importTable(bundle.documents, localDb.documents, 'documents');

      for (const ch of bundle.document_chunks ?? []) {
        await localDb.document_chunks.put({...ch, owner_id: ownerId});
        importedCount++;
      }
      for (const cf of bundle.sync_conflicts ?? []) {
        await localDb.sync_conflicts.put({...cf, owner_id: ownerId});
      }
      for (const sh of bundle.sync_history ?? []) {
        await localDb.sync_history.put({...sh, owner_id: ownerId});
      }

      await appendAuditLog(
        ownerId,
        'IMPORT',
        'backup',
        null,
        `Restauration de ${importedCount} enregistrement(s) depuis une sauvegarde JSON`
      );
    }
  );
  return importedCount;
}
