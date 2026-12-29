import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import {auth, db, handleFirestoreError, OperationType} from './firebase';
import {appendAuditLog, findAuthorizationForUser, localDb} from '../db/localDb';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  canAdminViewStudents,
  normalizeEmail,
  resolveEffectiveAuthorization,
} from './rbac';
import type {
  AcademicYear,
  Assignment,
  Establishment,
  GeneratedReport,
  Guardian,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  ProfessionalDocument,
  ReorientationRequest,
  ReportTemplate,
  SchoolClass,
  SchoolResult,
  Student,
  StudentProject,
  SyncEntityTable,
  SyncQueueItem,
  TrainingProgram,
  UserAuthorization,
} from '../types/domain';

const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

const TABLE_ORDER: Record<SyncEntityTable, number> = {
  profiles: 0,
  user_authorizations: 1,
  academic_years: 1,
  establishments: 2,
  occupations: 2,
  training_programs: 2,
  report_templates: 2,
  documents: 2,
  classes: 3,
  students: 4,
  guardians: 5,
  school_results: 5,
  student_projects: 5,
  orientation_choices: 5,
  orientation_decisions: 5,
  reorientations: 5,
  interviews: 6,
  assignments: 6,
  activities: 6,
  reports: 7,
  interview_followups: 7,
};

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

function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function clampOptStr(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string') return null;
  return val.slice(0, maxLen);
}

function clampOptId(val: unknown): string | null {
  if (typeof val !== 'string' || !val) return null;
  return ID_REGEX.test(val) && val.length <= 128 ? val : null;
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, n));
}

function clampOptNum(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.min(max, Math.max(min, val));
}

function clampStrArray(val: unknown, maxItems: number, maxItemLen = 128): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of val) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function assertValidId(id: string): string {
  if (!ID_REGEX.test(id) || id.length < 1 || id.length > 128) {
    throw new Error(`Identifiant invalide pour Firestore : ${id}`);
  }
  return id;
}

async function resolveChildEstablishmentId(
  table: SyncEntityTable,
  raw: Record<string, unknown>
): Promise<string> {
  const direct = clampOptId(raw.establishment_id);
  if (direct) return direct;

  if (table === 'interview_followups') {
    const interviewId = clampOptId(raw.interview_id);
    if (interviewId) {
      const iv = await localDb.interviews.get(interviewId);
      if (iv?.establishment_id) return assertValidId(iv.establishment_id);
    }
  } else {
    const studentId = clampOptId(raw.student_id);
    if (studentId) {
      const st = await localDb.students.get(studentId);
      if (st?.establishment_id) return assertValidId(st.establishment_id);
    }
  }

  throw new Error(`Établissement parent manquant pour la synchronisation (${table}).`);
}

async function sanitizeForFirestore(
  table: SyncEntityTable,
  uid: string,
  entityId: string,
  raw: Record<string, unknown>,
  existingOwnerId?: string
): Promise<Record<string, unknown>> {
  const nowIso = new Date().toISOString().slice(0, 40);
  const createdAt = clampStr(raw.created_at, 40) || nowIso;
  const updatedAt = clampStr(raw.updated_at, 40) || nowIso;
  const deletedAt = clampOptStr(raw.deleted_at, 40);
  const resolvedOwnerId = SHARED_ESTABLISHMENT_TABLES.has(table)
    ? clampOptId(existingOwnerId) || clampOptId(raw.owner_id) || uid
    : uid;

  switch (table) {
    case 'profiles': {
      const avatarRaw = typeof raw.avatar_url === 'string' ? raw.avatar_url : '';
      const emailClean = clampStr(normalizeEmail(String(raw.email || auth.currentUser?.email || '')), 160);
      const isBootstrap = emailClean === BOOTSTRAP_ADMIN_EMAIL;
      return {
        id: uid,
        owner_id: uid,
        email: emailClean,
        first_name: clampStr(raw.first_name, 120),
        last_name: clampStr(raw.last_name, 120),
        matricule: clampStr(raw.matricule, 64),
        phone: clampStr(raw.phone, 40),
        title: clampStr(raw.title, 120),
        drena: clampStr(raw.drena, 120),
        cio_antenna: clampStr(raw.cio_antenna, 160),
        timezone: clampStr(raw.timezone || 'Africa/Abidjan', 64),
        currency: clampStr(raw.currency || 'XOF', 16),
        avatar_url: avatarRaw.length <= 200000 ? avatarRaw : '',
        professional_notes: clampStr(raw.professional_notes, 10000),
        role: isBootstrap ? 'national_admin' : 'inspector',
        onboarding_completed: Boolean(raw.onboarding_completed),
        created_at: createdAt,
        updated_at: updatedAt,
      };
    }
    case 'user_authorizations': {
      const emailClean = clampStr(normalizeEmail(String(raw.email ?? '')), 160);
      const isBootstrapTarget = emailClean === BOOTSTRAP_ADMIN_EMAIL;
      const role =
        isBootstrapTarget || raw.role === 'national_admin' ? 'national_admin' : 'inspector';
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        user_id: clampOptId(raw.user_id),
        email: emailClean,
        display_name: clampStr(raw.display_name, 160),
        role,
        assigned_establishment_ids: clampStrArray(
          raw.assigned_establishment_ids,
          role === 'inspector' ? 1 : 50,
          128
        ),
        supervised_drenas: clampStrArray(raw.supervised_drenas, 45, 120),
        permissions: role === 'national_admin' ? clampStrArray(raw.permissions, 10, 64) : [],
        can_edit_students: Boolean(raw.can_edit_students),
        is_active: isBootstrapTarget ? true : Boolean(raw.is_active ?? true),
        granted_by: clampStr(raw.granted_by, 160),
        notes: clampStr(raw.notes, 2000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    }
    case 'academic_years':
      return {
        id: entityId,
        owner_id: uid,
        label: clampStr(raw.label, 32),
        start_date: clampStr(raw.start_date, 32),
        end_date: clampStr(raw.end_date, 32),
        period_type: raw.period_type === 'semestres' ? 'semestres' : 'trimestres',
        is_active: Boolean(raw.is_active),
        is_archived: Boolean(raw.is_archived),
        notes: clampStr(raw.notes, 4000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'establishments':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        name: clampStr(raw.name, 200),
        code: clampStr(raw.code, 64),
        drena: clampStr(raw.drena, 120),
        city: clampStr(raw.city, 120),
        commune: clampStr(raw.commune, 120),
        establishment_type: clampStr(raw.establishment_type || 'Lycée Moderne', 64),
        sector: raw.sector === 'Privé' || raw.sector === 'Conventionné' ? raw.sector : 'Public',
        principal_name: clampStr(raw.principal_name, 160),
        phone: clampStr(raw.phone, 40),
        email: clampStr(raw.email, 160),
        address: clampStr(raw.address, 300),
        capacity: clampNum(raw.capacity, 0, 100000, 0),
        notes: clampStr(raw.notes, 4000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'classes':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: assertValidId(String(raw.establishment_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        name: clampStr(raw.name, 100),
        level: clampStr(raw.level, 64),
        series: clampStr(raw.series, 64),
        cycle:
          raw.cycle === 'Premier cycle' || raw.cycle === 'Technique et Professionnel'
            ? raw.cycle
            : 'Second cycle',
        capacity: clampNum(raw.capacity, 0, 500, 0),
        boys_count: clampNum(raw.boys_count, 0, 500, 0),
        girls_count: clampNum(raw.girls_count, 0, 500, 0),
        homeroom_teacher: clampStr(raw.homeroom_teacher, 160),
        notes: clampStr(raw.notes, 4000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'students':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: assertValidId(String(raw.establishment_id ?? '')),
        class_id: clampOptId(raw.class_id),
        academic_year_id: clampOptId(raw.academic_year_id),
        matricule: clampStr(raw.matricule, 64),
        last_name: clampStr(raw.last_name, 120),
        first_name: clampStr(raw.first_name, 120),
        gender: raw.gender === 'F' ? 'F' : 'M',
        birth_date: clampStr(raw.birth_date, 32),
        birth_place: clampStr(raw.birth_place, 160),
        nationality: clampStr(raw.nationality, 80),
        enrollment_status: clampStr(raw.enrollment_status || 'Actif', 32),
        repeating_grade: Boolean(raw.repeating_grade),
        scholarship_holder: Boolean(raw.scholarship_holder),
        health_accessibility_notes: clampStr(raw.health_accessibility_notes, 12000),
        general_notes: clampStr(raw.general_notes, 6000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'guardians':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('guardians', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        full_name: clampStr(raw.full_name, 180),
        relationship: clampStr(raw.relationship, 80),
        phone: clampStr(raw.phone, 40),
        secondary_phone: clampStr(raw.secondary_phone, 40),
        email: clampStr(raw.email, 160),
        profession: clampStr(raw.profession, 120),
        address: clampStr(raw.address, 300),
        is_primary: Boolean(raw.is_primary),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'school_results':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('school_results', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        period_label: clampStr(raw.period_label, 80),
        subject: clampStr(raw.subject, 120),
        score: clampOptNum(raw.score, 0, 20),
        general_average: clampOptNum(raw.general_average, 0, 20),
        rank_in_class: clampOptNum(raw.rank_in_class, 1, 500),
        appreciation: clampStr(raw.appreciation, 500),
        council_observation: clampStr(raw.council_observation, 2000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'student_projects':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('student_projects', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        title: clampStr(raw.title, 200),
        target_sector: clampStr(raw.target_sector, 160),
        target_occupation: clampStr(raw.target_occupation, 160),
        target_training: clampStr(raw.target_training, 200),
        motivations: clampStr(raw.motivations, 4000),
        strengths: clampStr(raw.strengths, 4000),
        constraints: clampStr(raw.constraints, 4000),
        status: clampStr(raw.status || 'En exploration', 32),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'interviews':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: assertValidId(String(raw.establishment_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        student_id: clampOptId(raw.student_id),
        class_id: clampOptId(raw.class_id),
        interview_type: clampStr(raw.interview_type || 'Individuel', 32),
        interview_date: clampStr(raw.interview_date, 32),
        duration_minutes: clampOptNum(raw.duration_minutes, 0, 600),
        theme: clampStr(raw.theme, 240),
        summary: clampStr(raw.summary, 10000),
        confidential_notes: clampStr(raw.confidential_notes, 24000),
        recommendations: clampStr(raw.recommendations, 6000),
        is_confidential: Boolean(raw.is_confidential),
        follow_up_required: Boolean(raw.follow_up_required),
        status: clampStr(raw.status || 'Planifié', 32),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'interview_followups':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('interview_followups', raw),
        interview_id: assertValidId(String(raw.interview_id ?? '')),
        followup_date: clampStr(raw.followup_date, 32),
        action_taken: clampStr(raw.action_taken, 2000),
        outcome: clampStr(raw.outcome, 2000),
        next_due_date: clampStr(raw.next_due_date, 32),
        is_resolved: Boolean(raw.is_resolved),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'orientation_choices':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('orientation_choices', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        choice_rank: clampNum(raw.choice_rank, 1, 5, 1),
        target_track: clampStr(raw.target_track, 160),
        target_series_or_program: clampStr(raw.target_series_or_program, 200),
        target_establishment_name: clampStr(raw.target_establishment_name, 200),
        student_motivation: clampStr(raw.student_motivation, 4000),
        family_opinion: clampStr(raw.family_opinion, 2000),
        status: clampStr(raw.status || 'Soumis', 32),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'orientation_decisions':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('orientation_decisions', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        decision_stage: clampStr(raw.decision_stage || 'Recommandation Inspecteur', 48),
        proposed_track: clampStr(raw.proposed_track, 160),
        proposed_series_or_program: clampStr(raw.proposed_series_or_program, 200),
        decision_type: clampStr(raw.decision_type || 'Passage / Orientation', 48),
        decision_status: clampStr(raw.decision_status || 'En attente', 32),
        rationale: clampStr(raw.rationale, 4000),
        average_snapshot: clampOptNum(raw.average_snapshot, 0, 20),
        authority_reference: clampStr(raw.authority_reference, 120),
        decision_date: clampStr(raw.decision_date, 32),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'assignments':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('assignments', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        decision_id: clampOptId(raw.decision_id),
        assigned_establishment: clampStr(raw.assigned_establishment, 200),
        assigned_drena: clampStr(raw.assigned_drena, 120),
        assigned_track_series: clampStr(raw.assigned_track_series, 200),
        assignment_status: clampStr(raw.assignment_status || 'En attente', 32),
        assignment_reference: clampStr(raw.assignment_reference, 120),
        assignment_date: clampStr(raw.assignment_date, 32),
        registration_confirmed: Boolean(raw.registration_confirmed),
        notes: clampStr(raw.notes, 4000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'reorientations':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        establishment_id: await resolveChildEstablishmentId('reorientations', raw),
        student_id: assertValidId(String(raw.student_id ?? '')),
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        current_track_series: clampStr(raw.current_track_series, 200),
        requested_track_series: clampStr(raw.requested_track_series, 200),
        reason_category: clampStr(raw.reason_category || 'Changement de projet', 64),
        justification: clampStr(raw.justification, 4000),
        requested_by: clampStr(raw.requested_by || 'Élève / Famille', 40),
        request_date: clampStr(raw.request_date, 32),
        status: clampStr(raw.status || 'En étude', 32),
        commission_feedback: clampStr(raw.commission_feedback, 4000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'occupations':
      return {
        id: entityId,
        owner_id: uid,
        title: clampStr(raw.title, 200),
        sector: clampStr(raw.sector, 120),
        description: clampStr(raw.description, 4000),
        required_level: clampStr(raw.required_level, 160),
        recommended_series: clampStr(raw.recommended_series, 200),
        key_skills: clampStr(raw.key_skills, 2000),
        outlook_ci: clampStr(raw.outlook_ci, 3000),
        salary_range_fcfa: clampStr(raw.salary_range_fcfa, 120),
        is_priority_sector: Boolean(raw.is_priority_sector),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'training_programs':
      return {
        id: entityId,
        owner_id: uid,
        program_name: clampStr(raw.program_name, 200),
        program_type: clampStr(raw.program_type || 'BTS / Supérieur', 48),
        sector: clampStr(raw.sector, 120),
        institution_name: clampStr(raw.institution_name, 200),
        institution_sector:
          raw.institution_sector === 'Privé' || raw.institution_sector === 'Conventionné'
            ? raw.institution_sector
            : 'Public',
        city_drena: clampStr(raw.city_drena, 160),
        entry_requirements: clampStr(raw.entry_requirements, 1000),
        duration_years: clampNum(raw.duration_years, 0.5, 12, 2),
        estimated_cost_fcfa: clampOptNum(raw.estimated_cost_fcfa, 0, 50000000),
        career_outcomes: clampStr(raw.career_outcomes, 3000),
        website_or_contact: clampStr(raw.website_or_contact, 200),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'activities':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        establishment_id: clampOptId(raw.establishment_id),
        activity_type: clampStr(raw.activity_type || 'Réunion', 48),
        title: clampStr(raw.title, 240),
        activity_date: clampStr(raw.activity_date, 32),
        start_time: clampStr(raw.start_time, 16),
        duration_minutes: clampOptNum(raw.duration_minutes, 0, 1440),
        location: clampStr(raw.location, 200),
        target_audience: clampStr(raw.target_audience, 200),
        participants_count: clampNum(raw.participants_count, 0, 100000, 0),
        girls_count: clampOptNum(raw.girls_count, 0, 100000),
        boys_count: clampOptNum(raw.boys_count, 0, 100000),
        objectives: clampStr(raw.objectives, 4000),
        summary: clampStr(raw.summary, 10000),
        outcomes: clampStr(raw.outcomes, 4000),
        recommendations: clampStr(raw.recommendations, 4000),
        status: clampStr(raw.status || 'Planifiée', 32),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'reports':
      return {
        id: entityId,
        owner_id: resolvedOwnerId,
        academic_year_id: assertValidId(String(raw.academic_year_id ?? '')),
        establishment_id: clampOptId(raw.establishment_id),
        report_type: clampStr(raw.report_type || 'trimestriel', 32),
        template_id: clampStr(raw.template_id || 'builtin-trimestriel', 128),
        title: clampStr(raw.title, 240),
        period_label: clampStr(raw.period_label, 120),
        reference_number: clampStr(raw.reference_number, 120),
        status: clampStr(raw.status || 'Brouillon', 32),
        header_json: clampStr(raw.header_json || '{}', 8000),
        sections_json: clampStr(raw.sections_json || '[]', 250000),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'report_templates':
      return {
        id: entityId,
        owner_id: uid,
        base_report_type: clampStr(raw.base_report_type || 'trimestriel', 32),
        name: clampStr(raw.name, 200),
        description: clampStr(raw.description, 1000),
        default_title: clampStr(raw.default_title, 240),
        default_period: clampStr(raw.default_period, 120),
        sections_outline_json: clampStr(raw.sections_outline_json || '[]', 40000),
        default_header_note: clampStr(raw.default_header_note, 2000),
        is_favorite: Boolean(raw.is_favorite),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
    case 'documents':
      return {
        id: entityId,
        owner_id: uid,
        title: clampStr(raw.title, 240),
        reference_code: clampStr(raw.reference_code, 120),
        category: clampStr(raw.category || 'Autre', 64),
        source_type:
          raw.source_type === 'officiel' || raw.source_type === 'note_service'
            ? raw.source_type
            : 'importe',
        issuer: clampStr(raw.issuer, 200),
        publication_year: clampStr(raw.publication_year, 16),
        file_name: clampStr(raw.file_name, 240),
        file_format:
          raw.file_format === 'docx' || raw.file_format === 'txt' || raw.file_format === 'md'
            ? raw.file_format
            : 'pdf',
        file_size_bytes: clampNum(raw.file_size_bytes, 0, 50000000, 0),
        page_count: clampNum(raw.page_count, 0, 5000, 0),
        chunk_count: clampNum(raw.chunk_count, 0, 20000, 0),
        summary: clampStr(raw.summary, 4000),
        tags: clampStr(raw.tags, 400),
        is_indexed: Boolean(raw.is_indexed),
        has_embeddings: Boolean(raw.has_embeddings),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: deletedAt,
      };
  }
}

async function mirrorEmailAuthorizationDoc(
  uid: string,
  sanitizedAuthz: Record<string, unknown>
): Promise<void> {
  const emailKey = normalizeEmail(String(sanitizedAuthz.email ?? ''));
  if (!emailKey || !emailKey.includes('@')) return;

  const emailPath = `email_authorizations/${emailKey}`;
  const emailRef = doc(db, 'email_authorizations', emailKey);
  const existingEmailSnap = await getDoc(emailRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, emailPath);
  });

  if (!existingEmailSnap.exists()) {
    await setDoc(emailRef, {
      ...sanitizedAuthz,
      owner_id: uid,
      server_created_at: serverTimestamp(),
      server_updated_at: serverTimestamp(),
    }).catch((err) => {
      handleFirestoreError(err, OperationType.CREATE, emailPath);
    });
  } else {
    const updatePayload: DocumentData = {
      ...sanitizedAuthz,
      server_updated_at: serverTimestamp(),
    };
    delete updatePayload.email;
    delete updatePayload.owner_id;
    delete updatePayload.created_at;
    delete updatePayload.server_created_at;
    await updateDoc(emailRef, updatePayload).catch((err) => {
      handleFirestoreError(err, OperationType.UPDATE, emailPath);
    });
  }
}

export async function pushQueueToFirestore(ownerId: string): Promise<{pushed: number; failed: number}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Non authentifié auprès de Firebase.');
  const uid = user.uid;
  const isBootstrapUser = normalizeEmail(user.email) === BOOTSTRAP_ADMIN_EMAIL;

  const pendingItems: SyncQueueItem[] = await localDb.sync_queue
    .where('owner_id')
    .equals(ownerId)
    .and((item) => item.status === 'pending' || item.status === 'failed')
    .toArray();

  pendingItems.sort((a, b) => {
    const orderDiff = (TABLE_ORDER[a.entity_table] ?? 99) - (TABLE_ORDER[b.entity_table] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return a.created_at.localeCompare(b.created_at);
  });

  const tableMap: Record<
    SyncEntityTable,
    {update: (id: string, patch: {sync_status: 'synced'}) => Promise<number>}
  > = {
    profiles: localDb.profiles,
    user_authorizations: localDb.user_authorizations,
    academic_years: localDb.academic_years,
    establishments: localDb.establishments,
    classes: localDb.classes,
    students: localDb.students,
    guardians: localDb.guardians,
    school_results: localDb.school_results,
    student_projects: localDb.student_projects,
    interviews: localDb.interviews,
    interview_followups: localDb.interview_followups,
    orientation_choices: localDb.orientation_choices,
    orientation_decisions: localDb.orientation_decisions,
    assignments: localDb.assignments,
    reorientations: localDb.reorientations,
    occupations: localDb.occupations,
    training_programs: localDb.training_programs,
    activities: localDb.activities,
    reports: localDb.reports,
    report_templates: localDb.report_templates,
    documents: localDb.documents,
  };

  let pushed = 0;
  let failed = 0;

  for (const item of pendingItems) {
    const now = new Date().toISOString();
    const docId = item.entity_table === 'profiles' ? uid : assertValidId(item.entity_id);
    const docPath = `${item.entity_table}/${docId}`;
    const ref = doc(db, item.entity_table, docId);

    try {
      const snap = await getDoc(ref).catch((err) => {
        handleFirestoreError(err, OperationType.GET, docPath);
      });

      const existingOwnerId = snap.exists()
        ? typeof snap.data()?.owner_id === 'string'
          ? (snap.data().owner_id as string)
          : undefined
        : undefined;

      const sanitized = await sanitizeForFirestore(
        item.entity_table,
        uid,
        docId,
        item.payload,
        existingOwnerId
      );

      if (!snap.exists()) {
        await setDoc(ref, {
          ...sanitized,
          server_created_at: serverTimestamp(),
          server_updated_at: serverTimestamp(),
        }).catch((err) => {
          handleFirestoreError(err, OperationType.CREATE, docPath);
        });
      } else {
        const updatePayload: DocumentData = {...sanitized, server_updated_at: serverTimestamp()};
        delete updatePayload.id;
        delete updatePayload.owner_id;
        delete updatePayload.created_at;
        delete updatePayload.server_created_at;
        if (item.entity_table === 'profiles' && !isBootstrapUser) {
          delete updatePayload.role;
        }
        if (
          item.entity_table === 'guardians' ||
          item.entity_table === 'school_results' ||
          item.entity_table === 'student_projects' ||
          item.entity_table === 'orientation_choices' ||
          item.entity_table === 'orientation_decisions' ||
          item.entity_table === 'assignments' ||
          item.entity_table === 'reorientations'
        ) {
          delete updatePayload.student_id;
        }
        if (item.entity_table === 'interview_followups') {
          delete updatePayload.interview_id;
        }
        await updateDoc(ref, updatePayload).catch((err) => {
          handleFirestoreError(err, OperationType.UPDATE, docPath);
        });
      }

      if (item.entity_table === 'user_authorizations') {
        await mirrorEmailAuthorizationDoc(uid, sanitized);
      }

      pushed++;
      await localDb.sync_queue.update(item.id, {
        status: 'synced',
        attempts: item.attempts + 1,
        last_error: null,
        synced_at: now,
        updated_at: now,
      });
      await tableMap[item.entity_table]?.update(item.entity_id, {sync_status: 'synced'});
    } catch (err) {
      failed++;
      await localDb.sync_queue.update(item.id, {
        status: 'failed',
        attempts: item.attempts + 1,
        last_error: err instanceof Error ? err.message : 'Erreur Firestore inconnue',
        updated_at: now,
      });
    }
  }

  await appendAuditLog(
    ownerId,
    'SYNC',
    'firebase_firestore',
    null,
    `Synchronisation Firestore : ${pushed} envoyé(s), ${failed} échec(s)`
  );

  return {pushed, failed};
}

function stripServerTimestamps(data: DocumentData): Record<string, unknown> {
  const copy = {...data};
  delete copy.server_created_at;
  delete copy.server_updated_at;
  return copy;
}

async function mergeSharedDoc<T extends {id: string; owner_id: string; updated_at: string}>(
  table: {get: (id: string) => Promise<T | undefined>; put: (item: T) => Promise<string>},
  docData: Record<string, unknown>,
  fallbackOwnerId: string
): Promise<boolean> {
  const rec = {
    ...docData,
    owner_id: typeof docData.owner_id === 'string' && docData.owner_id ? docData.owner_id : fallbackOwnerId,
    sync_status: 'synced',
  } as unknown as T;
  const local = await table.get(rec.id);
  if (!local || rec.updated_at > local.updated_at) {
    await table.put(rec);
    return true;
  }
  return false;
}

async function mergeOwnedDoc<T extends {id: string; owner_id: string; updated_at: string}>(
  table: {get: (id: string) => Promise<T | undefined>; put: (item: T) => Promise<string>},
  docData: Record<string, unknown>,
  ownerId: string
): Promise<boolean> {
  const rec = {
    ...docData,
    owner_id: ownerId,
    sync_status: 'synced',
  } as unknown as T;
  const local = await table.get(rec.id);
  if (!local || rec.updated_at > local.updated_at) {
    await table.put(rec);
    return true;
  }
  return false;
}

export async function pullFromFirestore(ownerId: string): Promise<number> {
  const user = auth.currentUser;
  if (!user) return 0;
  const uid = user.uid;
  let pulledCount = 0;

  // 1. Profil utilisateur courant
  let currentProfile = (await localDb.profiles.get(ownerId)) ?? null;
  try {
    const pSnap = await getDoc(doc(db, 'profiles', uid));
    if (pSnap.exists()) {
      const remote = stripServerTimestamps(pSnap.data()) as unknown as InspectorProfile;
      if (!currentProfile || remote.updated_at > currentProfile.updated_at) {
        const mergedProfile: InspectorProfile = {...remote, id: ownerId, sync_status: 'synced'};
        await localDb.profiles.put(mergedProfile);
        currentProfile = mergedProfile;
        pulledCount++;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
  }

  // 2. Fiche d'autorisation / affectation de l'utilisateur courant
  const authEmail = normalizeEmail(user.email || currentProfile?.email);
  const authzCandidates: UserAuthorization[] = [];

  const collectAuthzSnap = async (snapData: DocumentData | undefined) => {
    if (!snapData) return;
    const raw = stripServerTimestamps(snapData) as unknown as UserAuthorization;
    if (!raw?.id) return;
    authzCandidates.push(raw);
    const merged = await mergeSharedDoc(localDb.user_authorizations, raw as unknown as Record<string, unknown>, uid);
    if (merged) pulledCount++;
  };

  try {
    const uidAuthzSnap = await getDoc(doc(db, 'user_authorizations', uid));
    if (uidAuthzSnap.exists()) await collectAuthzSnap(uidAuthzSnap.data());
  } catch {
    // Aucune fiche indexée directement par UID
  }

  if (authEmail && user.emailVerified) {
    try {
      const emailAuthzSnap = await getDoc(doc(db, 'email_authorizations', authEmail));
      if (emailAuthzSnap.exists()) await collectAuthzSnap(emailAuthzSnap.data());
    } catch {
      // Aucune fiche indexée par e-mail
    }
  }

  try {
    const qUid = query(collection(db, 'user_authorizations'), where('user_id', '==', uid), limit(20));
    const snapUid = await getDocs(qUid);
    for (const d of snapUid.docs) await collectAuthzSnap(d.data());
  } catch {
    // Requête tolérante
  }

  if (authEmail && user.emailVerified) {
    try {
      const qEmail = query(
        collection(db, 'user_authorizations'),
        where('email', '==', authEmail),
        limit(20)
      );
      const snapEmail = await getDocs(qEmail);
      for (const d of snapEmail.docs) await collectAuthzSnap(d.data());
    } catch {
      // Requête tolérante
    }
  }

  const localAuthz = await findAuthorizationForUser(ownerId, authEmail);
  const activeAuthz =
    authzCandidates.find((a) => !a.deleted_at) ?? localAuthz ?? null;
  const effective = resolveEffectiveAuthorization(currentProfile, 'firebase', activeAuthz);

  // 3. Si Administrateur National, récupérer les profils et la table d'affectations
  if (effective.isNationalAdmin) {
    try {
      const profilesSnap = await getDocs(query(collection(db, 'profiles'), limit(500)));
      for (const d of profilesSnap.docs) {
        const remote = stripServerTimestamps(d.data()) as unknown as InspectorProfile;
        if (!remote?.id) continue;
        const targetId = remote.id === uid ? ownerId : remote.id;
        const local = await localDb.profiles.get(targetId);
        if (!local || remote.updated_at > local.updated_at) {
          await localDb.profiles.put({...remote, id: targetId, sync_status: 'synced'});
          pulledCount++;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'profiles');
    }

    if (effective.canManageAssignments || effective.canManageAdmins) {
      try {
        const authzSnap = await getDocs(query(collection(db, 'user_authorizations'), limit(500)));
        for (const d of authzSnap.docs) {
          const merged = await mergeSharedDoc(
            localDb.user_authorizations,
            stripServerTimestamps(d.data()),
            uid
          );
          if (merged) pulledCount++;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'user_authorizations');
      }
    }
  }

  // 4. Établissements autorisés
  const accessibleEstIds = new Set<string>(effective.assignedEstablishmentIds);
  const collectEstDoc = async (docData: Record<string, unknown>) => {
    const est = docData as unknown as Establishment;
    if (est?.id && !est.deleted_at) {
      accessibleEstIds.add(est.id);
    }
    const merged = await mergeSharedDoc(localDb.establishments, docData, uid);
    if (merged) pulledCount++;
  };

  if (
    effective.isBootstrapAdmin ||
    (effective.isNationalAdmin && effective.permissions.includes('supervision_nationale'))
  ) {
    try {
      const estSnap = await getDocs(query(collection(db, 'establishments'), limit(500)));
      for (const d of estSnap.docs) {
        await collectEstDoc(stripServerTimestamps(d.data()));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'establishments');
    }
  } else {
    if (effective.isNationalAdmin && effective.permissions.includes('supervision_drena')) {
      for (const drena of effective.supervisedDrenas) {
        try {
          const drenaSnap = await getDocs(
            query(collection(db, 'establishments'), where('drena', '==', drena), limit(500))
          );
          for (const d of drenaSnap.docs) {
            await collectEstDoc(stripServerTimestamps(d.data()));
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'establishments');
        }
      }
    }

    for (const estId of effective.assignedEstablishmentIds) {
      if (!ID_REGEX.test(estId)) continue;
      try {
        const estDoc = await getDoc(doc(db, 'establishments', estId));
        if (estDoc.exists()) {
          await collectEstDoc(stripServerTimestamps(estDoc.data()));
        }
      } catch {
        // Ignore les établissements supprimés ou non encore publiés
      }
    }
  }

  // 5. Collections personnelles de l'utilisateur
  const ownedCollections: {
    name: 'academic_years' | 'occupations' | 'training_programs' | 'report_templates' | 'documents';
    merge: (d: Record<string, unknown>) => Promise<boolean>;
  }[] = [
    {
      name: 'academic_years',
      merge: (d) => mergeOwnedDoc<AcademicYear>(localDb.academic_years, d, ownerId),
    },
    {
      name: 'occupations',
      merge: (d) => mergeOwnedDoc<Occupation>(localDb.occupations, d, ownerId),
    },
    {
      name: 'training_programs',
      merge: (d) => mergeOwnedDoc<TrainingProgram>(localDb.training_programs, d, ownerId),
    },
    {
      name: 'report_templates',
      merge: (d) => mergeOwnedDoc<ReportTemplate>(localDb.report_templates, d, ownerId),
    },
    {
      name: 'documents',
      merge: (d) => mergeOwnedDoc<ProfessionalDocument>(localDb.documents, d, ownerId),
    },
  ];

  for (const col of ownedCollections) {
    try {
      const q = query(collection(db, col.name), where('owner_id', '==', uid), limit(500));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        if (await col.merge(stripServerTimestamps(d.data()))) pulledCount++;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, col.name);
    }
  }

  // 6. Collections cloisonnées par établissement
  const estIdsList = Array.from(accessibleEstIds).filter((id) => ID_REGEX.test(id));
  const hasGlobalStudentRead =
    effective.isBootstrapAdmin ||
    (effective.isNationalAdmin &&
      effective.permissions.includes('supervision_nationale') &&
      (effective.permissions.includes('consultation_eleves') ||
        effective.permissions.includes('edition_donnees')));

  const canReadEstScopedRecords =
    !effective.isNationalAdmin || canAdminViewStudents(effective);

  const estCollections: {
    name:
      | 'classes'
      | 'students'
      | 'guardians'
      | 'school_results'
      | 'student_projects'
      | 'interviews'
      | 'interview_followups'
      | 'orientation_choices'
      | 'orientation_decisions'
      | 'assignments'
      | 'reorientations';
    merge: (d: Record<string, unknown>) => Promise<boolean>;
  }[] = [
    {name: 'classes', merge: (d) => mergeSharedDoc<SchoolClass>(localDb.classes, d, uid)},
    {name: 'students', merge: (d) => mergeSharedDoc<Student>(localDb.students, d, uid)},
    {name: 'guardians', merge: (d) => mergeSharedDoc<Guardian>(localDb.guardians, d, uid)},
    {name: 'school_results', merge: (d) => mergeSharedDoc<SchoolResult>(localDb.school_results, d, uid)},
    {
      name: 'student_projects',
      merge: (d) => mergeSharedDoc<StudentProject>(localDb.student_projects, d, uid),
    },
    {name: 'interviews', merge: (d) => mergeSharedDoc<Interview>(localDb.interviews, d, uid)},
    {
      name: 'interview_followups',
      merge: (d) => mergeSharedDoc<InterviewFollowup>(localDb.interview_followups, d, uid),
    },
    {
      name: 'orientation_choices',
      merge: (d) => mergeSharedDoc<OrientationChoice>(localDb.orientation_choices, d, uid),
    },
    {
      name: 'orientation_decisions',
      merge: (d) => mergeSharedDoc<OrientationDecision>(localDb.orientation_decisions, d, uid),
    },
    {name: 'assignments', merge: (d) => mergeSharedDoc<Assignment>(localDb.assignments, d, uid)},
    {
      name: 'reorientations',
      merge: (d) => mergeSharedDoc<ReorientationRequest>(localDb.reorientations, d, uid),
    },
  ];

  const referencedYearIds = new Set<string>();
  const trackYearId = (d: Record<string, unknown>) => {
    const yId = d.academic_year_id;
    if (typeof yId === 'string' && ID_REGEX.test(yId)) referencedYearIds.add(yId);
  };

  if (canReadEstScopedRecords) {
    for (const col of estCollections) {
      try {
        if (hasGlobalStudentRead) {
          const snap = await getDocs(query(collection(db, col.name), limit(500)));
          for (const d of snap.docs) {
            const cleaned = stripServerTimestamps(d.data());
            trackYearId(cleaned);
            if (await col.merge(cleaned)) pulledCount++;
          }
        } else {
          for (const estId of estIdsList) {
            const snap = await getDocs(
              query(collection(db, col.name), where('establishment_id', '==', estId), limit(500))
            );
            for (const d of snap.docs) {
              const cleaned = stripServerTimestamps(d.data());
              trackYearId(cleaned);
              if (await col.merge(cleaned)) pulledCount++;
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, col.name);
      }
    }
  } else if (effective.assignedEstablishmentIds.length > 0) {
    // Admin sans permission globale de lecture élèves mais avec établissements affectés explicitement
    for (const col of estCollections) {
      for (const estId of effective.assignedEstablishmentIds) {
        if (!ID_REGEX.test(estId)) continue;
        try {
          const snap = await getDocs(
            query(collection(db, col.name), where('establishment_id', '==', estId), limit(500))
          );
          for (const d of snap.docs) {
            const cleaned = stripServerTimestamps(d.data());
            trackYearId(cleaned);
            if (await col.merge(cleaned)) pulledCount++;
          }
        } catch {
          // Ignore si non autorisé
        }
      }
    }
  }

  // 7. Activités et rapports (personnels sans établissement + rattachés aux établissements autorisés)
  const activityAndReportCols: {
    name: 'activities' | 'reports';
    merge: (d: Record<string, unknown>) => Promise<boolean>;
  }[] = [
    {
      name: 'activities',
      merge: (d) => mergeSharedDoc<ProfessionalActivity>(localDb.activities, d, uid),
    },
    {
      name: 'reports',
      merge: (d) => mergeSharedDoc<GeneratedReport>(localDb.reports, d, uid),
    },
  ];

  for (const col of activityAndReportCols) {
    try {
      if (hasGlobalStudentRead) {
        const snap = await getDocs(query(collection(db, col.name), limit(500)));
        for (const d of snap.docs) {
          const cleaned = stripServerTimestamps(d.data());
          trackYearId(cleaned);
          if (await col.merge(cleaned)) pulledCount++;
        }
      } else {
        const personalSnap = await getDocs(
          query(
            collection(db, col.name),
            where('owner_id', '==', uid),
            where('establishment_id', '==', null),
            limit(500)
          )
        );
        for (const d of personalSnap.docs) {
          const cleaned = stripServerTimestamps(d.data());
          trackYearId(cleaned);
          if (await col.merge(cleaned)) pulledCount++;
        }

        if (canReadEstScopedRecords) {
          for (const estId of estIdsList) {
            const estSnap = await getDocs(
              query(collection(db, col.name), where('establishment_id', '==', estId), limit(500))
            );
            for (const d of estSnap.docs) {
              const cleaned = stripServerTimestamps(d.data());
              trackYearId(cleaned);
              if (await col.merge(cleaned)) pulledCount++;
            }
          }
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, col.name);
    }
  }

  // 8. Récupération des années scolaires référencées par des classes/élèves créés par un pair
  for (const yearId of referencedYearIds) {
    const existingYear = await localDb.academic_years.get(yearId);
    if (existingYear) continue;
    try {
      const ySnap = await getDoc(doc(db, 'academic_years', yearId));
      if (ySnap.exists()) {
        const merged = await mergeSharedDoc<AcademicYear>(
          localDb.academic_years,
          stripServerTimestamps(ySnap.data()),
          uid
        );
        if (merged) pulledCount++;
      }
    } catch {
      // Année non accessible ou supprimée
    }
  }

  return pulledCount;
}
