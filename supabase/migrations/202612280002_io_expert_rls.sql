-- =============================================================================
-- IO EXPERT — Migration 0002 : Politiques Row Level Security (RLS) & Storage
-- Isolation stricte par compte Inspecteur (auth.uid())
-- =============================================================================

-- Activer RLS sur toutes les tables
do $$
declare
  t text;
  tables text[] := array[
    'profiles', 'academic_years', 'establishments', 'classes', 'students',
    'guardians', 'school_results', 'student_projects', 'interviews',
    'interview_followups', 'orientation_choices', 'orientation_decisions',
    'assignments', 'activities', 'participants', 'report_templates',
    'reports', 'documents', 'occupations', 'training_programs',
    'appointments', 'notifications', 'subscriptions', 'payments',
    'sync_logs', 'audit_logs'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- 1. profiles : chaque utilisateur lit et met à jour uniquement son profil
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- 2. Tables strictement privées (ownership par owner_id)
do $$
declare
  t text;
  private_tables text[] := array[
    'academic_years', 'establishments', 'classes', 'students',
    'guardians', 'school_results', 'student_projects', 'interviews',
    'interview_followups', 'orientation_choices', 'orientation_decisions',
    'assignments', 'activities', 'participants', 'reports',
    'appointments', 'notifications', 'sync_logs'
  ];
begin
  foreach t in array private_tables loop
    execute format('create policy %I on public.%I for select using (auth.uid() = owner_id)', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert with check (auth.uid() = owner_id)', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id)', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete using (auth.uid() = owner_id)', t || '_delete_own', t);
  end loop;
end;
$$;

-- 3. Tables hybrides (référentiel officiel commun en lecture + privé en CRUD)
do $$
declare
  t text;
  hybrid_tables text[] := array[
    'report_templates', 'documents', 'occupations', 'training_programs'
  ];
begin
  foreach t in array hybrid_tables loop
    execute format(
      'create policy %I on public.%I for select using (is_official = true or auth.uid() = owner_id)',
      t || '_select_shared_or_own', t
    );
    execute format(
      'create policy %I on public.%I for insert with check (is_official = false and auth.uid() = owner_id)',
      t || '_insert_own', t
    );
    execute format(
      'create policy %I on public.%I for update using (is_official = false and auth.uid() = owner_id) with check (is_official = false and auth.uid() = owner_id)',
      t || '_update_own', t
    );
    execute format(
      'create policy %I on public.%I for delete using (is_official = false and auth.uid() = owner_id)',
      t || '_delete_own', t
    );
  end loop;
end;
$$;

-- 4. Abonnements et paiements : lecture uniquement côté client (écriture via service_role serveur Wave)
create policy "subscriptions_select_own" on public.subscriptions
  for select using (auth.uid() = owner_id);

create policy "payments_select_own" on public.payments
  for select using (auth.uid() = owner_id);

-- 5. audit_logs : lecture de ses propres journaux, ajout uniquement pour soi
create policy "audit_logs_select_own" on public.audit_logs
  for select using (auth.uid() = owner_id);
create policy "audit_logs_insert_own" on public.audit_logs
  for insert with check (auth.uid() = owner_id);

-- -----------------------------------------------------------------------------
-- Storage Buckets privés (exécuté si le schéma storage est présent)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('io-expert-documents', 'io-expert-documents', false),
  ('io-expert-reports', 'io-expert-reports', false),
  ('io-expert-avatars', 'io-expert-avatars', false)
on conflict (id) do nothing;

create policy "storage_own_documents_select" on storage.objects
  for select using (
    bucket_id in ('io-expert-documents', 'io-expert-reports', 'io-expert-avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_own_documents_insert" on storage.objects
  for insert with check (
    bucket_id in ('io-expert-documents', 'io-expert-reports', 'io-expert-avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_own_documents_update" on storage.objects
  for update using (
    bucket_id in ('io-expert-documents', 'io-expert-reports', 'io-expert-avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_own_documents_delete" on storage.objects
  for delete using (
    bucket_id in ('io-expert-documents', 'io-expert-reports', 'io-expert-avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
