-- =============================================================================
-- IO EXPERT — Migration 0005 : Gouvernance par établissement & Supervision Nationale
-- - Chaque inspecteur accède uniquement à ses établissements affectés
-- - Aucun inspecteur tiers ne peut consulter ou modifier un autre établissement
-- - Un Administrateur National dispose d'un accès de supervision borné par ses permissions
-- =============================================================================

-- 1. Mettre à jour la contrainte de rôle sur profiles
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('inspector', 'national_admin', 'admin'));

-- 2. Table des autorisations et affectations par établissement
create table if not exists public.user_authorizations (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null default '',
  role text not null default 'inspector' check (role in ('inspector', 'national_admin')),
  assigned_establishment_ids text[] not null default '{}',
  supervised_drenas text[] not null default '{}',
  permissions text[] not null default '{}',
  can_edit_students boolean not null default true,
  is_active boolean not null default true,
  granted_by text not null default '',
  notes text not null default '',
  device_id text,
  client_updated_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz
);

alter table public.user_authorizations enable row level security;

create index if not exists idx_user_authorizations_user_id on public.user_authorizations (user_id);
create index if not exists idx_user_authorizations_email on public.user_authorizations (lower(email));

drop trigger if exists trg_user_authorizations_updated_at on public.user_authorizations;
create trigger trg_user_authorizations_updated_at
  before update on public.user_authorizations
  for each row execute function public.set_updated_at();

-- 3. Ajouter establishment_id sur les tables enfants et effectuer le backfill
do $$
declare
  t text;
  student_child_tables text[] := array[
    'guardians', 'school_results', 'student_projects',
    'orientation_choices', 'orientation_decisions', 'assignments', 'reorientations'
  ];
begin
  foreach t in array student_child_tables loop
    execute format('alter table public.%I add column if not exists establishment_id uuid references public.establishments(id) on delete cascade', t);
    execute format(
      'update public.%I c set establishment_id = s.establishment_id from public.students s where c.student_id = s.id and c.establishment_id is null',
      t
    );
    execute format('create index if not exists %I on public.%I (establishment_id, updated_at)', 'idx_' || t || '_est_updated', t);
  end loop;
end;
$$;

alter table public.interview_followups
  add column if not exists establishment_id uuid references public.establishments(id) on delete cascade;

update public.interview_followups f
set establishment_id = i.establishment_id
from public.interviews i
where f.interview_id = i.id
  and f.establishment_id is null;

create index if not exists idx_interview_followups_est_updated
  on public.interview_followups (establishment_id, updated_at);

create index if not exists idx_classes_est_updated on public.classes (establishment_id, updated_at);
create index if not exists idx_students_est_updated on public.students (establishment_id, updated_at);
create index if not exists idx_interviews_est_updated on public.interviews (establishment_id, updated_at);
create index if not exists idx_activities_est_updated on public.activities (establishment_id, updated_at);
create index if not exists idx_reports_est_updated on public.reports (establishment_id, updated_at);

-- 4. Mettre à jour le trigger de création utilisateur (liaison auto + bootstrap admin)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  is_bootstrap boolean := lower(coalesce(new.email, '')) = 'bonighislain7@gmail.com';
begin
  insert into public.profiles (id, email, first_name, last_name, role, title)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    case when is_bootstrap then 'national_admin' else 'inspector' end,
    case when is_bootstrap then 'Administrateur National' else 'Inspecteur d''Orientation' end
  )
  on conflict (id) do nothing;

  update public.user_authorizations
  set user_id = new.id
  where lower(email) = lower(coalesce(new.email, ''))
    and user_id is null;

  return new;
end;
$$;

-- 5. Fonctions d'évaluation RBAC SECURITY DEFINER (anti-récursion RLS)
create or replace function public.current_user_email()
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select lower(coalesce(
    nullif(auth.jwt() ->> 'email', ''),
    (select email from auth.users where id = auth.uid()),
    ''
  ));
$$;

create or replace function public.is_bootstrap_national_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.current_user_email() = 'bonighislain7@gmail.com';
$$;

create or replace function public.is_national_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.is_bootstrap_national_admin()
    or exists (
      select 1
      from public.user_authorizations ua
      where ua.deleted_at is null
        and ua.is_active = true
        and ua.role = 'national_admin'
        and (ua.user_id = auth.uid() or lower(ua.email) = public.current_user_email())
    );
$$;

create or replace function public.has_admin_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.is_bootstrap_national_admin()
    or exists (
      select 1
      from public.user_authorizations ua
      where ua.deleted_at is null
        and ua.is_active = true
        and ua.role = 'national_admin'
        and (ua.user_id = auth.uid() or lower(ua.email) = public.current_user_email())
        and perm = any(ua.permissions)
    );
$$;

create or replace function public.can_access_establishment(est_id uuid, require_edit boolean default false)
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  ua record;
  est_drena text;
begin
  if auth.uid() is null then
    return false;
  end if;

  if public.is_bootstrap_national_admin() then
    return true;
  end if;

  select * into ua
  from public.user_authorizations
  where deleted_at is null
    and is_active = true
    and (user_id = auth.uid() or lower(email) = public.current_user_email())
  limit 1;

  if not found then
    return false;
  end if;

  if ua.role = 'national_admin' then
    if require_edit then
      if not ('edition_donnees' = any(ua.permissions)) then
        return false;
      end if;
    else
      if not ('consultation_eleves' = any(ua.permissions) or 'edition_donnees' = any(ua.permissions)) then
        return false;
      end if;
    end if;

    if 'supervision_nationale' = any(ua.permissions) then
      return true;
    end if;

    if est_id is not null and est_id::text = any(ua.assigned_establishment_ids) then
      return true;
    end if;

    if 'supervision_drena' = any(ua.permissions) and est_id is not null then
      select drena into est_drena from public.establishments where id = est_id;
      return est_drena is not null and est_drena = any(ua.supervised_drenas);
    end if;

    return false;
  end if;

  -- Rôle inspecteur : accès strict aux établissements affectés uniquement
  if require_edit and not coalesce(ua.can_edit_students, true) then
    return false;
  end if;

  return est_id is not null and est_id::text = any(ua.assigned_establishment_ids);
end;
$$;

create or replace function public.can_read_establishment_row(est_id uuid, est_drena text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.is_bootstrap_national_admin()
    or public.has_admin_permission('supervision_nationale')
    or exists (
      select 1
      from public.user_authorizations ua
      where ua.deleted_at is null
        and ua.is_active = true
        and (ua.user_id = auth.uid() or lower(ua.email) = public.current_user_email())
        and (
          est_id::text = any(ua.assigned_establishment_ids)
          or (
            ua.role = 'national_admin'
            and 'supervision_drena' = any(ua.permissions)
            and est_drena = any(ua.supervised_drenas)
          )
        )
    );
$$;

create or replace function public.can_manage_establishment_row(est_id uuid, est_drena text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.is_bootstrap_national_admin()
    or (
      public.has_admin_permission('gestion_etablissements')
      and (
        public.has_admin_permission('supervision_nationale')
        or public.can_read_establishment_row(est_id, est_drena)
      )
    );
$$;

-- 6. Politiques RLS pour user_authorizations
drop policy if exists "user_authz_select" on public.user_authorizations;
drop policy if exists "user_authz_insert" on public.user_authorizations;
drop policy if exists "user_authz_update" on public.user_authorizations;
drop policy if exists "user_authz_delete" on public.user_authorizations;

create policy "user_authz_select" on public.user_authorizations
  for select using (
    public.is_bootstrap_national_admin()
    or public.has_admin_permission('gestion_affectations')
    or public.has_admin_permission('gestion_administrateurs')
    or user_id = auth.uid()
    or lower(email) = public.current_user_email()
  );

create policy "user_authz_insert" on public.user_authorizations
  for insert with check (
    (public.is_bootstrap_national_admin()
      or public.has_admin_permission('gestion_affectations')
      or public.has_admin_permission('gestion_administrateurs'))
    and (role <> 'national_admin' or public.is_bootstrap_national_admin() or public.has_admin_permission('gestion_administrateurs'))
  );

create policy "user_authz_update" on public.user_authorizations
  for update using (
    (public.is_bootstrap_national_admin() or lower(email) <> 'bonighislain7@gmail.com')
    and (public.is_bootstrap_national_admin()
      or public.has_admin_permission('gestion_affectations')
      or public.has_admin_permission('gestion_administrateurs'))
    and (role <> 'national_admin' or public.is_bootstrap_national_admin() or public.has_admin_permission('gestion_administrateurs'))
  ) with check (
    (public.is_bootstrap_national_admin() or lower(email) <> 'bonighislain7@gmail.com')
    and (role <> 'national_admin' or public.is_bootstrap_national_admin() or public.has_admin_permission('gestion_administrateurs'))
  );

create policy "user_authz_delete" on public.user_authorizations
  for delete using (
    (public.is_bootstrap_national_admin() or lower(email) <> 'bonighislain7@gmail.com')
    and (public.is_bootstrap_national_admin() or public.has_admin_permission('gestion_administrateurs'))
  );

-- 7. Politiques RLS pour profiles
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_select_scoped" on public.profiles
  for select using (
    auth.uid() = id
    or public.is_national_admin()
  );

create policy "profiles_update_scoped" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (
      role = (select p.role from public.profiles p where p.id = auth.uid())
      or public.is_bootstrap_national_admin()
    )
  );

-- 8. Politiques RLS pour establishments
drop policy if exists "establishments_select_own" on public.establishments;
drop policy if exists "establishments_insert_own" on public.establishments;
drop policy if exists "establishments_update_own" on public.establishments;
drop policy if exists "establishments_delete_own" on public.establishments;

create policy "establishments_select_scoped" on public.establishments
  for select using (public.can_read_establishment_row(id, drena));
create policy "establishments_insert_scoped" on public.establishments
  for insert with check (public.can_manage_establishment_row(id, drena));
create policy "establishments_update_scoped" on public.establishments
  for update using (public.can_manage_establishment_row(id, drena))
  with check (public.can_manage_establishment_row(id, drena));
create policy "establishments_delete_scoped" on public.establishments
  for delete using (public.can_manage_establishment_row(id, drena));

-- 9. Politiques RLS pour les tables rattachées à un établissement
do $$
declare
  t text;
  est_tables text[] := array[
    'classes', 'students', 'guardians', 'school_results', 'student_projects',
    'interviews', 'interview_followups', 'orientation_choices',
    'orientation_decisions', 'assignments', 'reorientations'
  ];
begin
  foreach t in array est_tables loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);

    execute format(
      'create policy %I on public.%I for select using (public.can_access_establishment(establishment_id, false))',
      t || '_select_scoped', t
    );
    execute format(
      'create policy %I on public.%I for insert with check (owner_id = auth.uid() and public.can_access_establishment(establishment_id, true))',
      t || '_insert_scoped', t
    );
    execute format(
      'create policy %I on public.%I for update using (public.can_access_establishment(establishment_id, true)) with check (public.can_access_establishment(establishment_id, true))',
      t || '_update_scoped', t
    );
    execute format(
      'create policy %I on public.%I for delete using (public.can_access_establishment(establishment_id, true))',
      t || '_delete_scoped', t
    );
  end loop;
end;
$$;

-- 10. Politiques RLS pour activities & reports (établissement ou général)
do $$
declare
  t text;
  mixed_tables text[] := array['activities', 'reports'];
begin
  foreach t in array mixed_tables loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);

    execute format(
      'create policy %I on public.%I for select using ((establishment_id is not null and public.can_access_establishment(establishment_id, false)) or (establishment_id is null and (owner_id = auth.uid() or public.has_admin_permission(''supervision_nationale''))))',
      t || '_select_scoped', t
    );
    execute format(
      'create policy %I on public.%I for insert with check (owner_id = auth.uid() and ((establishment_id is not null and public.can_access_establishment(establishment_id, true)) or (establishment_id is null)))',
      t || '_insert_scoped', t
    );
    execute format(
      'create policy %I on public.%I for update using ((establishment_id is not null and public.can_access_establishment(establishment_id, true)) or (establishment_id is null and (owner_id = auth.uid() or public.has_admin_permission(''edition_donnees'')))) with check ((establishment_id is not null and public.can_access_establishment(establishment_id, true)) or (establishment_id is null))',
      t || '_update_scoped', t
    );
    execute format(
      'create policy %I on public.%I for delete using ((establishment_id is not null and public.can_access_establishment(establishment_id, true)) or (establishment_id is null and (owner_id = auth.uid() or public.has_admin_permission(''edition_donnees''))))',
      t || '_delete_scoped', t
    );
  end loop;
end;
$$;
