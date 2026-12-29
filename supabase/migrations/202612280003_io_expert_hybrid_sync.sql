-- =============================================================================
-- IO EXPERT — Migration 0003 : Stockage hybride avancé (Dexie <-> Supabase)
-- Ajoute : table reorientations, colonnes device_id / client_updated_at,
-- colonnes métiers alignées (activities, reports, report_templates, documents),
-- index delta (owner_id, updated_at) et enrichissement de sync_logs.
-- =============================================================================

-- 1. Table reorientations (alignée sur le module Orientation scolaire)
create table if not exists public.reorientations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  current_track_series text not null default '',
  requested_track_series text not null,
  reason_category text not null default 'Changement de projet',
  justification text not null default '',
  requested_by text not null default 'Élève / Famille',
  request_date text not null default '',
  status text not null default 'En étude',
  commission_feedback text not null default '',
  device_id text,
  client_updated_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

alter table public.reorientations enable row level security;

drop policy if exists "reorientations_select_own" on public.reorientations;
drop policy if exists "reorientations_insert_own" on public.reorientations;
drop policy if exists "reorientations_update_own" on public.reorientations;
drop policy if exists "reorientations_delete_own" on public.reorientations;

create policy "reorientations_select_own" on public.reorientations
  for select using (auth.uid() = owner_id);
create policy "reorientations_insert_own" on public.reorientations
  for insert with check (auth.uid() = owner_id);
create policy "reorientations_update_own" on public.reorientations
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "reorientations_delete_own" on public.reorientations
  for delete using (auth.uid() = owner_id);

drop trigger if exists trg_reorientations_updated_at on public.reorientations;
create trigger trg_reorientations_updated_at
  before update on public.reorientations
  for each row execute function public.set_updated_at();

-- 2. Colonnes alignées pour les activités, rapports, modèles et documents RAG
alter table public.activities
  add column if not exists start_time text default '',
  add column if not exists duration_minutes integer,
  add column if not exists target_audience text default '',
  add column if not exists participants_count integer not null default 0,
  add column if not exists girls_count integer,
  add column if not exists boys_count integer,
  add column if not exists objectives text default '',
  add column if not exists outcomes text default '',
  add column if not exists recommendations text default '';

alter table public.reports
  add column if not exists period_label text default '',
  add column if not exists reference_number text default '',
  add column if not exists header_json text not null default '{}',
  add column if not exists sections_json text not null default '[]';

alter table public.report_templates
  add column if not exists base_report_type text default 'trimestriel',
  add column if not exists default_title text default '',
  add column if not exists default_period text default '',
  add column if not exists sections_outline_json text not null default '[]',
  add column if not exists default_header_note text default '',
  add column if not exists is_favorite boolean not null default false;

alter table public.documents
  add column if not exists reference_code text default '',
  add column if not exists source_type text default 'importe',
  add column if not exists issuer text default '',
  add column if not exists publication_year text default '',
  add column if not exists file_name text default '',
  add column if not exists file_format text default 'pdf',
  add column if not exists file_size_bytes bigint not null default 0,
  add column if not exists page_count integer not null default 0,
  add column if not exists chunk_count integer not null default 0,
  add column if not exists summary text default '',
  add column if not exists tags text default '',
  add column if not exists is_indexed boolean not null default false,
  add column if not exists has_embeddings boolean not null default false;

-- 3. Métadonnées de détection de conflit multi-appareils sur toutes les tables synchronisées
do $$
declare
  t text;
  sync_tables text[] := array[
    'profiles', 'academic_years', 'establishments', 'classes', 'students',
    'guardians', 'school_results', 'student_projects', 'interviews',
    'interview_followups', 'orientation_choices', 'orientation_decisions',
    'assignments', 'reorientations', 'occupations', 'training_programs',
    'activities', 'reports', 'report_templates', 'documents'
  ];
begin
  foreach t in array sync_tables loop
    execute format('alter table public.%I add column if not exists device_id text', t);
    execute format('alter table public.%I add column if not exists client_updated_at timestamptz', t);
    if t = 'profiles' then
      execute format('create index if not exists %I on public.%I (id, updated_at)', 'idx_' || t || '_sync_cursor', t);
    else
      execute format('create index if not exists %I on public.%I (owner_id, updated_at)', 'idx_' || t || '_sync_cursor', t);
    end if;
  end loop;
end;
$$;

-- 4. Enrichissement de sync_logs pour l’historique consolidé multi-appareils
alter table public.sync_logs
  add column if not exists target text default 'supabase',
  add column if not exists trigger_mode text default 'manual',
  add column if not exists device_label text default '',
  add column if not exists pushed_count integer not null default 0,
  add column if not exists pulled_count integer not null default 0,
  add column if not exists deleted_count integer not null default 0,
  add column if not exists conflicts_count integer not null default 0,
  add column if not exists failed_count integer not null default 0,
  add column if not exists duration_ms integer not null default 0,
  add column if not exists message text default '',
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz;

create index if not exists idx_sync_logs_owner_started
  on public.sync_logs (owner_id, started_at desc);

-- 5. Activation optionnelle de Supabase Realtime pour notifications entre appareils
-- (Exécutez si vous souhaitez un rafraîchissement instantané entre Android et PC)
-- alter publication supabase_realtime add table public.establishments, public.classes, public.students, public.interviews, public.activities, public.reports;
