export type SyncStatus = 'pending' | 'synced' | 'conflict' | 'failed';
export type SyncOperation = 'create' | 'update' | 'delete';
export type AuthMode = 'local' | 'supabase' | 'firebase';

export type EstablishmentType =
  | 'Lycée Moderne'
  | 'Lycée Classique'
  | 'Collège Moderne'
  | 'Lycée Technique'
  | 'Collège Privé'
  | 'Lycée Privé'
  | 'Centre de Formation Professionnelle'
  | 'Autre';

export type EstablishmentSector = 'Public' | 'Privé' | 'Conventionné';
export type PeriodType = 'trimestres' | 'semestres';
export type SchoolCycle = 'Premier cycle' | 'Second cycle' | 'Technique et Professionnel';

export type StudentGender = 'F' | 'M';
export type StudentEnrollmentStatus = 'Actif' | 'Transféré' | 'Réorienté' | 'Abandon' | 'Diplômé';
export type ProjectStatus = 'En exploration' | 'En consolidation' | 'Validé' | 'Révisé';
export type InterviewType = 'Individuel' | 'Collectif' | 'Parents' | 'Téléphonique';
export type InterviewStatus = 'Planifié' | 'Réalisé' | 'Reporté' | 'Annulé';

export type OrientationChoiceStatus = 'Soumis' | 'Retenu' | 'Non retenu' | 'Modifié';
export type DecisionStage =
  | 'Recommandation Inspecteur'
  | 'Proposition Conseil'
  | 'Décision officielle';
export type OrientationDecisionType =
  | 'Passage / Orientation'
  | 'Redoublement'
  | 'Réorientation'
  | 'Admission filière'
  | 'Refus / Recours';
export type OrientationDecisionStatus = 'En attente' | 'Validée' | 'Rejetée' | 'En recours';
export type AssignmentStatus =
  | 'En attente'
  | 'Affecté'
  | 'Confirmé'
  | 'Refusé / Recours'
  | 'Reporté';
export type ReorientationReason =
  | 'Difficultés académiques'
  | 'Changement de projet'
  | 'Santé / Social'
  | 'Éloignement géographique'
  | 'Autre';
export type ReorientationStatus = 'En étude' | 'Approuvée' | 'Refusée' | 'Complément requis';
export type TrainingProgramType =
  | 'Secondaire général'
  | 'Technique'
  | 'Professionnel (CAP/BT)'
  | 'BTS / Supérieur'
  | 'Licence / Master'
  | 'Grande école / Concours';

export type ActivityType =
  | 'Réunion'
  | 'Séance d’information'
  | 'Conférence'
  | 'Journée carrières'
  | 'Intervention en classe'
  | 'Atelier projet'
  | 'Commission d’orientation'
  | 'Visite d’établissement'
  | 'Autre';
export type ActivityStatus = 'Planifiée' | 'Réalisée' | 'Reportée' | 'Annulée';

export type ReportType =
  | 'rentree'
  | 'diagnostic'
  | 'entretiens'
  | 'suivi_eleves'
  | 'activites_info'
  | 'journees_carrieres'
  | 'orientation'
  | 'affectations'
  | 'trimestriel'
  | 'annuel';
export type ReportStatus = 'Brouillon' | 'En révision' | 'Validé' | 'Archivé';

export type UserRole = 'inspector' | 'national_admin';

export type AdminPermission =
  | 'supervision_nationale'
  | 'supervision_drena'
  | 'consultation_eleves'
  | 'edition_donnees'
  | 'gestion_affectations'
  | 'gestion_etablissements'
  | 'gestion_administrateurs';

export type SyncEntityTable =
  | 'profiles'
  | 'user_authorizations'
  | 'academic_years'
  | 'establishments'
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
  | 'reorientations'
  | 'occupations'
  | 'training_programs'
  | 'activities'
  | 'reports'
  | 'report_templates'
  | 'documents';

export interface BaseEntity {
  id: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

export interface InspectorProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  matricule: string;
  phone: string;
  title: string;
  drena: string;
  cio_antenna: string;
  timezone: string;
  currency: string;
  avatar_url: string;
  professional_notes: string;
  role: UserRole | 'admin';
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export interface UserAuthorization extends BaseEntity {
  user_id: string | null;
  email: string;
  display_name: string;
  role: UserRole;
  assigned_establishment_ids: string[];
  supervised_drenas: string[];
  permissions: AdminPermission[];
  can_edit_students: boolean;
  is_active: boolean;
  granted_by: string;
  notes: string;
}

export interface AcademicYear extends BaseEntity {
  label: string;
  start_date: string;
  end_date: string;
  period_type: PeriodType;
  is_active: boolean;
  is_archived: boolean;
  notes: string;
}

export interface Establishment extends BaseEntity {
  name: string;
  code: string;
  drena: string;
  city: string;
  commune: string;
  establishment_type: EstablishmentType;
  sector: EstablishmentSector;
  principal_name: string;
  phone: string;
  email: string;
  address: string;
  capacity: number;
  notes: string;
}

export interface SchoolClass extends BaseEntity {
  establishment_id: string;
  academic_year_id: string;
  name: string;
  level: string;
  series: string;
  cycle: SchoolCycle;
  capacity: number;
  boys_count: number;
  girls_count: number;
  homeroom_teacher: string;
  notes: string;
}

export interface Student extends BaseEntity {
  establishment_id: string;
  class_id: string | null;
  academic_year_id: string | null;
  matricule: string;
  last_name: string;
  first_name: string;
  gender: StudentGender;
  birth_date: string;
  birth_place: string;
  nationality: string;
  enrollment_status: StudentEnrollmentStatus;
  repeating_grade: boolean;
  scholarship_holder: boolean;
  /** Champ chiffré AES-GCM lorsqu'un code confidentiel est utilisé */
  health_accessibility_notes: string;
  general_notes: string;
}

export interface Guardian extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  full_name: string;
  relationship: string;
  phone: string;
  secondary_phone: string;
  email: string;
  profession: string;
  address: string;
  is_primary: boolean;
}

export interface SchoolResult extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  academic_year_id: string;
  period_label: string;
  subject: string;
  score: number | null;
  general_average: number | null;
  rank_in_class: number | null;
  appreciation: string;
  council_observation: string;
}

export interface StudentProject extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  title: string;
  target_sector: string;
  target_occupation: string;
  target_training: string;
  motivations: string;
  strengths: string;
  constraints: string;
  status: ProjectStatus;
}

export interface Interview extends BaseEntity {
  establishment_id: string;
  academic_year_id: string;
  student_id: string | null;
  class_id: string | null;
  interview_type: InterviewType;
  interview_date: string;
  duration_minutes: number | null;
  theme: string;
  summary: string;
  /** Champ chiffré AES-GCM (préfixé ENC:v1:) lorsqu'il est enregistré avec le code confidentiel */
  confidential_notes: string;
  recommendations: string;
  is_confidential: boolean;
  follow_up_required: boolean;
  status: InterviewStatus;
}

export interface InterviewFollowup extends BaseEntity {
  interview_id: string;
  establishment_id?: string | null;
  followup_date: string;
  action_taken: string;
  outcome: string;
  next_due_date: string;
  is_resolved: boolean;
}

export interface OrientationChoice extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  academic_year_id: string;
  choice_rank: number;
  target_track: string;
  target_series_or_program: string;
  target_establishment_name: string;
  student_motivation: string;
  family_opinion: string;
  status: OrientationChoiceStatus;
}

export interface OrientationDecision extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  academic_year_id: string;
  decision_stage: DecisionStage;
  proposed_track: string;
  proposed_series_or_program: string;
  decision_type: OrientationDecisionType;
  decision_status: OrientationDecisionStatus;
  rationale: string;
  average_snapshot: number | null;
  authority_reference: string;
  decision_date: string;
}

export interface Assignment extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  academic_year_id: string;
  decision_id: string | null;
  assigned_establishment: string;
  assigned_drena: string;
  assigned_track_series: string;
  assignment_status: AssignmentStatus;
  assignment_reference: string;
  assignment_date: string;
  registration_confirmed: boolean;
  notes: string;
}

export interface ReorientationRequest extends BaseEntity {
  student_id: string;
  establishment_id?: string | null;
  academic_year_id: string;
  current_track_series: string;
  requested_track_series: string;
  reason_category: ReorientationReason;
  justification: string;
  requested_by: 'Élève / Famille' | 'Conseil de classe' | 'Inspecteur';
  request_date: string;
  status: ReorientationStatus;
  commission_feedback: string;
}

export interface Occupation extends BaseEntity {
  title: string;
  sector: string;
  description: string;
  required_level: string;
  recommended_series: string;
  key_skills: string;
  outlook_ci: string;
  salary_range_fcfa: string;
  is_priority_sector: boolean;
}

export interface TrainingProgram extends BaseEntity {
  program_name: string;
  program_type: TrainingProgramType;
  sector: string;
  institution_name: string;
  institution_sector: EstablishmentSector;
  city_drena: string;
  entry_requirements: string;
  duration_years: number;
  estimated_cost_fcfa: number | null;
  career_outcomes: string;
  website_or_contact: string;
}

export interface ProfessionalActivity extends BaseEntity {
  academic_year_id: string;
  establishment_id: string | null;
  activity_type: ActivityType;
  title: string;
  activity_date: string;
  start_time: string;
  duration_minutes: number | null;
  location: string;
  target_audience: string;
  participants_count: number;
  girls_count: number | null;
  boys_count: number | null;
  objectives: string;
  summary: string;
  outcomes: string;
  recommendations: string;
  status: ActivityStatus;
}

export interface ReportHeaderConfig {
  republic_line: string;
  motto_line: string;
  ministry_line: string;
  drena_line: string;
  service_line: string;
  city: string;
  report_date: string;
  recipient: string;
  signatory_name: string;
  signatory_title: string;
  signatory_matricule: string;
  show_page_numbers: boolean;
  accent_color: string;
}

export interface ReportTable {
  id: string;
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface ReportChartConfig {
  title: string;
  type: 'bar' | 'horizontal_bar';
  unit: string;
  data: {label: string; value: number}[];
}

export interface ReportSection {
  id: string;
  title: string;
  body: string;
  tables: ReportTable[];
  chart: ReportChartConfig | null;
  include_in_export: boolean;
}

export interface GeneratedReport extends BaseEntity {
  academic_year_id: string;
  establishment_id: string | null;
  report_type: ReportType;
  template_id: string;
  title: string;
  period_label: string;
  reference_number: string;
  status: ReportStatus;
  /** JSON sérialisé de ReportHeaderConfig */
  header_json: string;
  /** JSON sérialisé de ReportSection[] */
  sections_json: string;
}

export interface ReportTemplate extends BaseEntity {
  base_report_type: ReportType;
  name: string;
  description: string;
  default_title: string;
  default_period: string;
  /** JSON sérialisé de {title: string; guidance: string}[] */
  sections_outline_json: string;
  default_header_note: string;
  is_favorite: boolean;
}

export type DocumentSourceType = 'officiel' | 'importe' | 'note_service';
export type DocumentCategory =
  | 'Circulaire / Décret'
  | 'Guide d’orientation'
  | 'Référentiel métiers'
  | 'Procès-verbal / CR'
  | 'Statistiques / Étude'
  | 'Filières & Écoles'
  | 'Autre';
export type DocumentFileFormat = 'pdf' | 'docx' | 'txt' | 'md';

export interface ProfessionalDocument extends BaseEntity {
  title: string;
  reference_code: string;
  category: DocumentCategory;
  source_type: DocumentSourceType;
  issuer: string;
  publication_year: string;
  file_name: string;
  file_format: DocumentFileFormat;
  file_size_bytes: number;
  page_count: number;
  chunk_count: number;
  summary: string;
  tags: string;
  is_indexed: boolean;
  has_embeddings: boolean;
}

export interface DocumentChunk {
  id: string;
  owner_id: string;
  document_id: string;
  document_title: string;
  reference_code: string;
  page_label: string;
  chunk_index: number;
  content: string;
  /** Vecteur sémantique facultatif généré côté serveur (gemini-embedding-2) */
  embedding: number[] | null;
  created_at: string;
}

export interface RagCitation {
  source_id: string; // ex. "S1"
  document_id: string;
  document_title: string;
  reference_code: string;
  page_label: string;
  excerpt: string;
  score: number;
  retrieval_mode: 'semantic' | 'hybrid' | 'lexical' | 'donnees_io';
}

export type AiTaskType =
  | 'report_draft'
  | 'stats_analysis'
  | 'activities_synthesis'
  | 'recommendations'
  | 'interview_minutes'
  | 'doc_search'
  | 'doc_qa';

export type SyncTrigger = 'auto' | 'manual' | 'online_resume' | 'conflict_resolution';
export type SyncTarget = 'supabase' | 'firebase' | 'local';

export interface SyncQueueItem {
  id: string;
  owner_id: string;
  device_id: string;
  device_label?: string;
  entity_table: SyncEntityTable;
  entity_id: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  /** Horodatage de la dernière version connue synchronisée avant cette modification locale */
  base_updated_at?: string | null;
  status: SyncStatus;
  attempts: number;
  /** Prochaine tentative autorisée (backoff exponentiel après coupure réseau) */
  next_retry_at?: string | null;
  conflict_id?: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  synced_at: string | null;
}

export type SyncConflictType = 'update_update' | 'update_delete' | 'delete_update';
export type SyncConflictResolution =
  | 'open'
  | 'resolved_local'
  | 'resolved_remote'
  | 'resolved_merged';

export interface SyncConflict {
  id: string;
  owner_id: string;
  target: SyncTarget;
  entity_table: SyncEntityTable;
  entity_id: string;
  local_payload: Record<string, unknown>;
  remote_payload: Record<string, unknown>;
  base_updated_at: string | null;
  local_updated_at: string;
  remote_updated_at: string;
  remote_device_id: string | null;
  changed_fields: string[];
  conflict_type: SyncConflictType;
  status: SyncConflictResolution;
  resolved_at: string | null;
  created_at: string;
}

export interface SyncHistoryEntry {
  id: string;
  owner_id: string;
  target: SyncTarget;
  trigger: SyncTrigger;
  status: 'completed' | 'partial_error' | 'conflict' | 'offline' | 'unauthenticated' | 'unconfigured';
  device_id: string;
  device_label: string;
  pushed_count: number;
  pulled_count: number;
  deleted_count: number;
  conflicts_count: number;
  failed_count: number;
  duration_ms: number;
  message: string;
  started_at: string;
  finished_at: string;
}

export interface AutoSyncPreferences {
  enabled: boolean;
  intervalSeconds: number;
  autoSnapshotEnabled: boolean;
  preferCloudTarget: 'auto' | 'supabase' | 'firebase';
}

export interface AuditLogEntry {
  id: string;
  owner_id: string;
  action: string;
  entity_table: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface LocalAuthRecord {
  id: string; // owner_id
  email: string;
  password_hash: string;
  password_salt: string;
  iterations: number;
  created_at: string;
  updated_at: string;
}

export interface AppMetaRecord {
  key: string;
  value: string;
}

export interface ServiceHealth {
  serverOnline: boolean;
  geminiConfigured: boolean;
  supabaseServerConfigured: boolean;
  waveConfigured: boolean;
  checkedAt: string | null;
}

export type PlanCode = 'free' | 'pro' | 'premium';
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus = 'active' | 'expiring_soon' | 'expired' | 'past_due' | 'canceled';
export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'canceled' | 'refunded';

export interface SubscriptionRecord {
  id: string;
  owner_id: string;
  plan_code: PlanCode;
  status: SubscriptionStatus;
  license_key: string;
  price_fcfa: number;
  billing_cycle: BillingCycle;
  current_period_start: string | null;
  current_period_end: string | null;
  auto_renew: boolean;
  provider: 'free' | 'wave';
  provider_reference: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentTransaction {
  id: string;
  owner_id: string;
  subscription_id: string | null;
  plan_code: PlanCode;
  billing_cycle: BillingCycle;
  provider: 'wave';
  provider_checkout_id: string | null;
  provider_transaction_id: string | null;
  client_reference: string;
  receipt_number: string | null;
  amount_fcfa: number;
  currency: 'XOF';
  status: PaymentStatus;
  verified_by_server: boolean;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WaveStatusInfo {
  configured: boolean;
  signingSecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  supabaseServiceConfigured: boolean;
  mode: 'live_ready' | 'missing_keys';
  apiBaseUrl: string;
}

export type NavSection =
  | 'dashboard'
  | 'establishments'
  | 'academic-years'
  | 'classes'
  | 'students'
  | 'interviews'
  | 'orientation'
  | 'careers'
  | 'activities'
  | 'reports'
  | 'assistant'
  | 'admin'
  | 'modules'
  | 'profile'
  | 'settings';
