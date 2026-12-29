-- =============================================================================
-- IO EXPERT — Migration 0006 : Règle stricte « 1 compte = 1 établissement »
-- - Chaque compte inspecteur est rattaché à un seul établissement au maximum
-- - Un inspecteur suivant plusieurs établissements utilise un compte dédié par établissement
--   (e-mail distinct et mot de passe propre)
-- =============================================================================

-- Normaliser les éventuelles fiches inspecteur existantes ayant plus d'un établissement
update public.user_authorizations
set assigned_establishment_ids = assigned_establishment_ids[1:1]
where role = 'inspector'
  and coalesce(array_length(assigned_establishment_ids, 1), 0) > 1;

alter table public.user_authorizations
  drop constraint if exists user_authorizations_inspector_single_est;

alter table public.user_authorizations
  add constraint user_authorizations_inspector_single_est
  check (
    role <> 'inspector'
    or coalesce(array_length(assigned_establishment_ids, 1), 0) <= 1
  );
