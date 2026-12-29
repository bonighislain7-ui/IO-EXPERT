-- =============================================================================
-- IO EXPERT — Migration 0001 : Schéma complet PostgreSQL (Supabase)
-- Destiné aux Inspecteurs d'Orientation de Côte d'Ivoire
-- Fuseau horaire de référence : Africa/Abidjan | Devise : FCFA (XOF)
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- Optionnel pour le RAG vectoriel avec Gemini Embeddings (décommenter si activé dans Supabase)
-- create extension if not exists "vector";

-- -----------------------------------------------------------------------------
-- Fonctions utilitaires de triggers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. profiles — Profils Inspecteurs d'Orientation
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  first_name text not null default '',
  last_name text not null default '',
  matricule text,
  phone text,
  title text not null default 'Inspecteur d''Orientation',
  drena text not null default '',
  cio_antenna text,
  timezone text not null default 'Africa/Abidjan',
  currency text not null default 'FCFA',
  avatar_url text,
  signature_url text,
  professional_notes text,
  role text not null default 'inspector' check (role in ('inspector', 'admin')),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Création automatique du profil lors d'une inscription Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, first_name, last_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 2. academic_years — Années scolaires configurables
-- -----------------------------------------------------------------------------
create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (label ~ '^[0-9]{4}-[0-9]{4}$'),
  start_date date not null,
  end_date date not null,
  period_type text not null default 'trimestres' check (period_type in ('trimestres', 'semestres')),
  is_active boolean not null default false,
  is_archived boolean not null default false,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz,
  check (end_date > start_date),
  unique (owner_id, label)
);

-- -----------------------------------------------------------------------------
-- 3. establishments — Établissements scolaires et DRENA
-- -----------------------------------------------------------------------------
create table if not exists public.establishments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  code text,
  drena text not null,
  city text not null default '',
  commune text,
  establishment_type text not null default 'Lycée Moderne'
    check (establishment_type in (
      'Lycée Moderne',
      'Lycée Classique',
      'Collège Moderne',
      'Lycée Technique',
      'Collège Privé',
      'Lycée Privé',
      'Centre de Formation Professionnelle',
      'Autre'
    )),
  sector text not null default 'Public' check (sector in ('Public', 'Privé', 'Conventionné')),
  principal_name text,
  phone text,
  email text,
  address text,
  capacity integer not null default 0 check (capacity >= 0),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 4. classes — Classes, niveaux et séries
-- -----------------------------------------------------------------------------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  name text not null,
  level text not null,
  series text,
  cycle text not null default 'Premier cycle' check (cycle in ('Premier cycle', 'Second cycle', 'Technique et Professionnel')),
  capacity integer not null default 50 check (capacity >= 0),
  boys_count integer not null default 0 check (boys_count >= 0),
  girls_count integer not null default 0 check (girls_count >= 0),
  homeroom_teacher text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 5. students — Élèves
-- -----------------------------------------------------------------------------
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  class_id uuid references public.classes(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  matricule text not null,
  last_name text not null,
  first_name text not null,
  gender text not null check (gender in ('F', 'M')),
  birth_date date,
  birth_place text,
  nationality text not null default 'Ivoirienne',
  enrollment_status text not null default 'Actif'
    check (enrollment_status in ('Actif', 'Transféré', 'Réorienté', 'Abandon', 'Diplômé')),
  repeating_grade boolean not null default false,
  scholarship_holder boolean not null default false,
  health_accessibility_notes text,
  general_notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz,
  unique (owner_id, matricule)
);

-- -----------------------------------------------------------------------------
-- 6. guardians — Responsables légaux / Parents
-- -----------------------------------------------------------------------------
create table if not exists public.guardians (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  full_name text not null,
  relationship text not null default 'Parent',
  phone text,
  secondary_phone text,
  email text,
  profession text,
  address text,
  is_primary boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 7. school_results — Résultats scolaires par période
-- -----------------------------------------------------------------------------
create table if not exists public.school_results (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  period_label text not null,
  subject text,
  score numeric(5,2) check (score >= 0 and score <= 20),
  general_average numeric(5,2) check (general_average >= 0 and general_average <= 20),
  rank_in_class integer check (rank_in_class > 0),
  appreciation text,
  council_observation text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 8. student_projects — Projets scolaires et professionnels
-- -----------------------------------------------------------------------------
create table if not exists public.student_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  target_sector text,
  target_occupation text,
  target_training text,
  motivations text,
  strengths text,
  constraints text,
  status text not null default 'En exploration'
    check (status in ('En exploration', 'En consolidation', 'Validé', 'Révisé')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 9. interviews — Entretiens individuels, collectifs et parents
-- -----------------------------------------------------------------------------
create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  establishment_id uuid not null references public.establishments(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  student_id uuid references public.students(id) on delete set null,
  class_id uuid references public.classes(id) on delete set null,
  interview_type text not null check (interview_type in ('Individuel', 'Collectif', 'Parents', 'Téléphonique')),
  interview_date timestamptz not null,
  duration_minutes integer check (duration_minutes > 0),
  theme text not null,
  summary text,
  confidential_notes text,
  recommendations text,
  is_confidential boolean not null default true,
  follow_up_required boolean not null default false,
  status text not null default 'Réalisé' check (status in ('Planifié', 'Réalisé', 'Reporté', 'Annulé')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 10. interview_followups — Suivis confidentiels d'entretiens
-- -----------------------------------------------------------------------------
create table if not exists public.interview_followups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  interview_id uuid not null references public.interviews(id) on delete cascade,
  followup_date date not null,
  action_taken text not null,
  outcome text,
  next_due_date date,
  is_resolved boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 11. orientation_choices — Vœux d'orientation
-- -----------------------------------------------------------------------------
create table if not exists public.orientation_choices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  choice_rank integer not null check (choice_rank between 1 and 5),
  requested_track text not null,
  requested_series text,
  requested_establishment text,
  origin text not null default 'Élève' check (origin in ('Élève', 'Parents', 'Conseil', 'Inspecteur')),
  justification text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 12. orientation_decisions — Propositions et décisions officielles
-- -----------------------------------------------------------------------------
create table if not exists public.orientation_decisions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  decision_type text not null check (decision_type in ('Orientation', 'Affectation', 'Réorientation', 'Redoublement', 'Passage')),
  proposed_track text not null,
  official_decision text,
  decision_date date,
  reference_number text,
  commission_name text,
  status text not null default 'Proposition' check (status in ('Proposition', 'En attente', 'Validée', 'Rejetée', 'Appel')),
  rationale text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 13. assignments — Affectations effectives
-- -----------------------------------------------------------------------------
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  decision_id uuid references public.orientation_decisions(id) on delete set null,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  destination_establishment text not null,
  destination_track text not null,
  destination_drena text,
  assignment_date date,
  reference_number text,
  status text not null default 'Provisoire' check (status in ('Provisoire', 'Confirmée', 'En cours de transfert', 'Annulée')),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 14. activities — Activités professionnelles
-- -----------------------------------------------------------------------------
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  establishment_id uuid references public.establishments(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  activity_type text not null check (activity_type in (
    'Réunion',
    'Séance d''information',
    'Conférence',
    'Journée carrières',
    'Intervention en classe',
    'Formation',
    'Conseil de classe',
    'Autre'
  )),
  title text not null,
  objective text,
  activity_date timestamptz not null,
  end_date timestamptz,
  location text,
  expected_participants integer default 0 check (expected_participants >= 0),
  actual_participants integer default 0 check (actual_participants >= 0),
  outcomes text,
  difficulties text,
  status text not null default 'Planifiée' check (status in ('Planifiée', 'En cours', 'Réalisée', 'Reportée', 'Annulée')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 15. participants — Participants aux activités
-- -----------------------------------------------------------------------------
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  full_name text not null,
  role text not null default 'Élève',
  gender text check (gender in ('F', 'M')),
  contact text,
  attended boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 16. report_templates — Modèles de rapports officiels
-- -----------------------------------------------------------------------------
create table if not exists public.report_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  is_official boolean not null default false,
  report_type text not null check (report_type in (
    'Rentrée',
    'Diagnostic',
    'Trimestriel',
    'Entretiens',
    'Suivi',
    'Orientation',
    'Affectations',
    'Activités',
    'Annuel',
    'Personnalisé'
  )),
  title text not null,
  description text,
  sections_json jsonb not null default '[]'::jsonb,
  version text not null default '1.0',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 17. reports — Rapports rédigés, versions validées et exports
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  template_id uuid references public.report_templates(id) on delete set null,
  establishment_id uuid references public.establishments(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  report_type text not null,
  title text not null,
  period_label text,
  content_json jsonb not null default '{}'::jsonb,
  status text not null default 'Brouillon' check (status in ('Brouillon', 'En révision', 'Validé', 'Archivé')),
  validated_at timestamptz,
  validated_snapshot jsonb,
  ai_assisted boolean not null default false,
  docx_storage_path text,
  pdf_storage_path text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 18. documents — Documentation officielle commune et privée (RAG)
-- -----------------------------------------------------------------------------
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  is_official boolean not null default false,
  title text not null,
  category text not null,
  source text,
  reference_code text,
  document_date date,
  version text not null default '1.0',
  mime_type text,
  file_size_bytes bigint,
  storage_path text,
  extracted_text text,
  indexing_status text not null default 'En attente' check (indexing_status in ('En attente', 'Indexé', 'Erreur')),
  search_vector tsvector generated always as (
    to_tsvector('french', coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(source, '') || ' ' || coalesce(extracted_text, ''))
  ) stored,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 19. occupations — Répertoire des métiers
-- -----------------------------------------------------------------------------
create table if not exists public.occupations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  is_official boolean not null default true,
  title text not null,
  sector text not null,
  summary text,
  required_degrees text,
  recommended_series text[],
  skills text[],
  outlook_ci text,
  salary_range_fcfa text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 20. training_programs — Répertoire des filières et formations
-- -----------------------------------------------------------------------------
create table if not exists public.training_programs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  is_official boolean not null default true,
  title text not null,
  institution text not null,
  city text,
  level_required text,
  degree_awarded text,
  duration text,
  sector text,
  admission_criteria text,
  tuition_fcfa text,
  career_paths text[],
  website_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 21. appointments — Agenda et rappels
-- -----------------------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  establishment_id uuid references public.establishments(id) on delete set null,
  title text not null,
  description text,
  category text not null default 'Rendez-vous',
  start_at timestamptz not null,
  end_at timestamptz,
  location text,
  reminder_minutes_before integer default 30,
  status text not null default 'Planifié' check (status in ('Planifié', 'Terminé', 'Annulé')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 22. notifications — Alertes et rappels utilisateur
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  level text not null default 'info' check (level in ('info', 'warning', 'success', 'error')),
  is_read boolean not null default false,
  action_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 23. subscriptions — Licences et abonnements (FCFA)
-- -----------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade unique,
  plan_code text not null default 'free' check (plan_code in ('free', 'pro', 'premium')),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'expired')),
  price_fcfa integer not null default 0 check (price_fcfa >= 0),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  provider text not null default 'wave',
  provider_reference text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 24. payments — Historique des paiements vérifiés Wave
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  provider text not null default 'wave',
  provider_checkout_id text unique,
  provider_transaction_id text unique,
  amount_fcfa integer not null check (amount_fcfa > 0),
  currency text not null default 'XOF',
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'refunded', 'canceled')),
  verified_by_webhook boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 25. sync_logs — Journal de synchronisation hybride
-- -----------------------------------------------------------------------------
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  entity_table text not null,
  entity_id uuid not null,
  operation text not null check (operation in ('create', 'update', 'delete')),
  sync_status text not null check (sync_status in ('pending', 'synced', 'conflict', 'failed')),
  attempts integer not null default 0,
  error_message text,
  synced_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 26. audit_logs — Journal d'audit de sécurité et traçabilité
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_table text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- Index de performance et contraintes partielles
-- -----------------------------------------------------------------------------
create unique index if not exists idx_academic_years_single_active
  on public.academic_years (owner_id)
  where (is_active = true and deleted_at is null);

create index if not exists idx_establishments_owner_drena on public.establishments (owner_id, drena) where deleted_at is null;
create index if not exists idx_classes_owner_est_year on public.classes (owner_id, establishment_id, academic_year_id) where deleted_at is null;
create index if not exists idx_students_owner_class on public.students (owner_id, class_id) where deleted_at is null;
create index if not exists idx_interviews_owner_date on public.interviews (owner_id, interview_date desc) where deleted_at is null;
create index if not exists idx_orientation_decisions_owner_year on public.orientation_decisions (owner_id, academic_year_id) where deleted_at is null;
create index if not exists idx_activities_owner_date on public.activities (owner_id, activity_date desc) where deleted_at is null;
create index if not exists idx_reports_owner_type on public.reports (owner_id, report_type) where deleted_at is null;
create index if not exists idx_documents_search_vector on public.documents using gin (search_vector);
create index if not exists idx_appointments_owner_start on public.appointments (owner_id, start_at) where deleted_at is null;
create index if not exists idx_sync_logs_owner_status on public.sync_logs (owner_id, sync_status);
create index if not exists idx_audit_logs_owner_created on public.audit_logs (owner_id, created_at desc);

-- Triggers updated_at
do $$
declare
  t text;
  tables text[] := array[
    'profiles', 'academic_years', 'establishments', 'classes', 'students',
    'guardians', 'school_results', 'student_projects', 'interviews',
    'interview_followups', 'orientation_choices', 'orientation_decisions',
    'assignments', 'activities', 'participants', 'report_templates',
    'reports', 'documents', 'occupations', 'training_programs',
    'appointments', 'notifications', 'subscriptions', 'payments', 'sync_logs'
  ];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', t, t);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t, t
    );
  end loop;
end;
$$;
