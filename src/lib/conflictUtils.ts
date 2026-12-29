import type {
  SyncConflict,
  SyncConflictResolution,
  SyncConflictType,
  SyncEntityTable,
  SyncOperation,
} from '../types/domain';

export const SYNC_METADATA_FIELDS = new Set<string>([
  'id',
  'owner_id',
  'sync_status',
  'device_id',
  'client_updated_at',
  'updated_at',
  'created_at',
  'server_created_at',
  'server_updated_at',
]);

export const ENTITY_TABLE_LABELS: Record<SyncEntityTable, string> = {
  profiles: 'Profil Inspecteur',
  user_authorizations: 'Affectations & autorisations',
  academic_years: 'Années scolaires',
  establishments: 'Établissements',
  classes: 'Classes & niveaux',
  students: 'Élèves',
  guardians: 'Responsables légaux',
  school_results: 'Résultats scolaires',
  student_projects: 'Projets élèves',
  interviews: 'Entretiens',
  interview_followups: 'Suivis d’entretiens',
  orientation_choices: 'Vœux d’orientation',
  orientation_decisions: 'Décisions d’orientation',
  assignments: 'Affectations',
  reorientations: 'Réorientations',
  occupations: 'Métiers',
  training_programs: 'Formations',
  activities: 'Activités professionnelles',
  reports: 'Rapports',
  report_templates: 'Modèles de rapports',
  documents: 'Documentation',
};

export const FIELD_LABELS_FR: Record<string, string> = {
  name: 'Nom',
  label: 'Libellé',
  title: 'Titre',
  code: 'Code',
  drena: 'DRENA',
  city: 'Ville',
  commune: 'Commune',
  phone: 'Téléphone',
  secondary_phone: 'Tél. secondaire',
  email: 'E-mail',
  address: 'Adresse',
  capacity: 'Capacité',
  principal_name: 'Chef d’établissement',
  establishment_type: 'Type d’établissement',
  sector: 'Secteur',
  notes: 'Notes',
  general_notes: 'Notes générales',
  first_name: 'Prénoms',
  last_name: 'Nom',
  matricule: 'Matricule',
  gender: 'Sexe',
  birth_date: 'Date de naissance',
  birth_place: 'Lieu de naissance',
  enrollment_status: 'Statut d’inscription',
  repeating_grade: 'Redoublant',
  scholarship_holder: 'Boursier',
  level: 'Niveau',
  series: 'Série',
  cycle: 'Cycle',
  boys_count: 'Garçons',
  girls_count: 'Filles',
  homeroom_teacher: 'Professeur principal',
  theme: 'Thème',
  summary: 'Compte rendu / Résumé',
  recommendations: 'Recommandations',
  status: 'Statut',
  interview_date: 'Date entretien',
  interview_type: 'Type d’entretien',
  activity_date: 'Date activité',
  participants_count: 'Participants',
  location: 'Lieu',
  objectives: 'Objectifs',
  outcomes: 'Résultats',
  proposed_track: 'Filière proposée',
  proposed_series_or_program: 'Série / Programme',
  decision_stage: 'Étape de décision',
  decision_status: 'Statut décision',
  decision_type: 'Type de décision',
  rationale: 'Justification',
  assigned_establishment: 'Établissement affecté',
  assigned_track_series: 'Série affectée',
  assignment_status: 'Statut affectation',
  period_label: 'Période',
  reference_number: 'Référence',
  deleted_at: 'Suppression (corbeille)',
  is_active: 'Année active',
  is_archived: 'Archivée',
  professional_notes: 'Notes professionnelles',
  cio_antenna: 'Antenne CIO',
};

function stableNormalize(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableNormalize(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableNormalize(obj[k])}`).join(',')}}`;
}

export function computeChangedFields(
  localPayload: Record<string, unknown>,
  remotePayload: Record<string, unknown>
): string[] {
  const keys = new Set<string>([
    ...Object.keys(localPayload),
    ...Object.keys(remotePayload),
  ]);
  const changed: string[] = [];
  for (const key of keys) {
    if (SYNC_METADATA_FIELDS.has(key)) continue;
    const localNorm = stableNormalize(localPayload[key]);
    const remoteNorm = stableNormalize(remotePayload[key]);
    if (localNorm !== remoteNorm) {
      changed.push(key);
    }
  }
  return changed.sort();
}

export interface ConflictDetectionInput {
  operation: SyncOperation;
  localPayload: Record<string, unknown>;
  remoteRow: Record<string, unknown> | null;
  baseUpdatedAt?: string | null;
  localDeviceId: string;
}

export interface ConflictDetectionResult {
  conflictType: SyncConflictType;
  changedFields: string[];
  remoteUpdatedAt: string;
  localUpdatedAt: string;
  remoteDeviceId: string | null;
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
}

/**
 * Détecte de façon déterministe un conflit multi-appareils sans écrasement silencieux.
 * Renvoie null si la mise à jour est sûre (pas de divergence concurrente).
 */
export function detectConflict(input: ConflictDetectionInput): ConflictDetectionResult | null {
  const {operation, localPayload, remoteRow, baseUpdatedAt, localDeviceId} = input;
  if (!remoteRow) return null;

  const remoteUpdatedAt =
    (typeof remoteRow.updated_at === 'string' && remoteRow.updated_at) ||
    (typeof remoteRow.client_updated_at === 'string' && remoteRow.client_updated_at) ||
    '';
  const localUpdatedAt =
    (typeof localPayload.updated_at === 'string' && localPayload.updated_at) ||
    new Date().toISOString();
  const remoteDeviceId =
    typeof remoteRow.device_id === 'string' && remoteRow.device_id
      ? remoteRow.device_id
      : null;

  const remoteDeleted = Boolean(remoteRow.deleted_at);
  const localDeleted = operation === 'delete' || Boolean(localPayload.deleted_at);

  // Suppression idempotente : déjà supprimé des deux côtés
  if (localDeleted && remoteDeleted) {
    return null;
  }

  const changedFields = computeChangedFields(localPayload, remoteRow);

  // Aucune différence sur les champs métier (y compris deleted_at)
  if (changedFields.length === 0) {
    return null;
  }

  const remoteMs = toMs(remoteUpdatedAt);
  const baseMs = toMs(baseUpdatedAt);
  const remoteIsNewerThanBase =
    baseMs === null
      ? remoteDeviceId !== null && remoteDeviceId !== localDeviceId
      : remoteMs !== null && remoteMs > baseMs;

  // Même appareil ré-essayant une opération interrompue
  if (remoteDeviceId && remoteDeviceId === localDeviceId && !remoteIsNewerThanBase) {
    return null;
  }

  // Cas 1 : l'autre appareil a supprimé pendant que cet appareil a modifié
  if (!localDeleted && remoteDeleted) {
    if (remoteIsNewerThanBase || remoteDeviceId !== localDeviceId) {
      return {
        conflictType: 'update_delete',
        changedFields,
        remoteUpdatedAt,
        localUpdatedAt,
        remoteDeviceId,
      };
    }
    return null;
  }

  // Cas 2 : cet appareil supprime pendant que l'autre appareil a modifié plus récemment
  if (localDeleted && !remoteDeleted) {
    if (remoteIsNewerThanBase) {
      return {
        conflictType: 'delete_update',
        changedFields,
        remoteUpdatedAt,
        localUpdatedAt,
        remoteDeviceId,
      };
    }
    return null;
  }

  // Cas 3 : deux modifications concurrentes (ou création du même ID avec contenu divergent)
  if (remoteIsNewerThanBase) {
    return {
      conflictType: 'update_update',
      changedFields,
      remoteUpdatedAt,
      localUpdatedAt,
      remoteDeviceId,
    };
  }

  return null;
}

/**
 * Construit l'enregistrement final à sauvegarder et pousser après résolution humaine.
 */
export function applyConflictResolution(
  conflict: Pick<SyncConflict, 'local_payload' | 'remote_payload' | 'entity_id' | 'owner_id'>,
  choice: Exclude<SyncConflictResolution, 'open'>,
  mergedOverrides?: Record<string, unknown>
): Record<string, unknown> {
  const now = new Date().toISOString();

  if (choice === 'resolved_local') {
    return {
      ...conflict.remote_payload,
      ...conflict.local_payload,
      id: conflict.entity_id,
      owner_id: conflict.owner_id,
      updated_at: now,
      client_updated_at: now,
    };
  }

  if (choice === 'resolved_remote') {
    return {
      ...conflict.remote_payload,
      id: conflict.entity_id,
      owner_id: conflict.owner_id,
    };
  }

  return {
    ...conflict.remote_payload,
    ...(mergedOverrides ?? {}),
    id: conflict.entity_id,
    owner_id: conflict.owner_id,
    updated_at: now,
    client_updated_at: now,
  };
}

/**
 * Délai de reprise exponentiel après échec réseau : 3s -> 10s -> 30s -> 120s max.
 */
export function computeBackoffDelayMs(attempts: number): number {
  const schedule = [3_000, 10_000, 30_000, 120_000];
  const idx = Math.max(0, Math.min(attempts - 1, schedule.length - 1));
  return schedule[idx];
}

/**
 * Règle pure de coalescence des opérations hors ligne sur une même entité.
 */
export function coalesceQueueOp(
  existingOp: SyncOperation,
  incomingOp: SyncOperation,
  existingAttempts: number
): 'drop' | SyncOperation {
  if (existingOp === 'create' && incomingOp === 'delete' && existingAttempts === 0) {
    return 'drop';
  }
  if (existingOp === 'create' && incomingOp === 'update') {
    return 'create';
  }
  return incomingOp;
}

export function formatConflictValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(vide)';
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  const str = String(value);
  return str.length > 220 ? `${str.slice(0, 217)}…` : str;
}
