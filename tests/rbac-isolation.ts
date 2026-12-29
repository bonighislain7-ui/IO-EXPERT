import assert from 'node:assert/strict';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  canAccessEstablishment,
  canAdminViewStudents,
  canEditEstablishmentData,
  resolveEffectiveAuthorization,
} from '../src/lib/rbac';
import type {Establishment, InspectorProfile, UserAuthorization} from '../src/types/domain';

const estA: Establishment = {
  id: 'est-abidjan-1',
  owner_id: 'admin-uid',
  name: 'Lycée Classique d’Abidjan',
  code: '001001',
  drena: 'DRENA Abidjan 1',
  city: 'Abidjan',
  commune: 'Cocody',
  establishment_type: 'Lycée Classique',
  sector: 'Public',
  principal_name: 'M. Kouassi',
  phone: '',
  email: '',
  address: '',
  capacity: 2500,
  notes: '',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  sync_status: 'synced',
};

const estB: Establishment = {
  ...estA,
  id: 'est-bouake-1',
  name: 'Lycée Moderne 1 Bouaké',
  code: '002001',
  drena: 'DRENA Bouaké 1',
  city: 'Bouaké',
  commune: 'Air France',
};

function makeProfile(id: string, email: string, role: 'inspector' | 'national_admin' = 'inspector'): InspectorProfile {
  return {
    id,
    email,
    first_name: 'Test',
    last_name: 'User',
    matricule: '123456A',
    phone: '',
    title: role === 'national_admin' ? 'Administrateur National' : "Inspecteur d'Orientation",
    drena: 'DRENA Abidjan 1',
    cio_antenna: 'CIO Cocody',
    timezone: 'Africa/Abidjan',
    currency: 'XOF',
    avatar_url: '',
    professional_notes: '',
    role,
    onboarding_completed: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    sync_status: 'synced',
  };
}

// 1. Inspecteur A affecté uniquement à estA ne peut pas accéder à estB
const authzA: UserAuthorization = {
  id: 'authz-a',
  owner_id: 'admin-uid',
  user_id: 'insp-a',
  email: 'inspecteur.a@education.ci',
  display_name: 'Inspecteur A',
  role: 'inspector',
  assigned_establishment_ids: [estA.id],
  supervised_drenas: [],
  permissions: [],
  can_edit_students: true,
  is_active: true,
  granted_by: BOOTSTRAP_ADMIN_EMAIL,
  notes: '',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  sync_status: 'synced',
};

const effA = resolveEffectiveAuthorization(
  makeProfile('insp-a', 'inspecteur.a@education.ci'),
  'firebase',
  authzA
);
assert.equal(effA.isNationalAdmin, false);
assert.equal(effA.canManageEstablishments, false);
assert.equal(canAccessEstablishment(effA, estA, 'firebase', 'insp-a'), true);
assert.equal(canEditEstablishmentData(effA, estA, 'firebase', 'insp-a'), true);
assert.equal(canAccessEstablishment(effA, estB, 'firebase', 'insp-a'), false);
assert.equal(canEditEstablishmentData(effA, estB, 'firebase', 'insp-a'), false);

// 2. Inspecteur cloud sans affectation est strictement bloqué sur les deux établissements
const effUnassigned = resolveEffectiveAuthorization(
  makeProfile('insp-x', 'nouveau@education.ci'),
  'supabase',
  null
);
assert.equal(effUnassigned.isCloudRestrictedUnassigned, true);
assert.equal(canAccessEstablishment(effUnassigned, estA, 'supabase', 'insp-x'), false);
assert.equal(canAccessEstablishment(effUnassigned, estB, 'supabase', 'insp-x'), false);

// 3. Administrateur National en lecture seule sur DRENA Abidjan 1 uniquement
const drenaAdminAuthz: UserAuthorization = {
  ...authzA,
  id: 'authz-drena-admin',
  user_id: 'admin-drena',
  email: 'superviseur.abidjan@education.ci',
  role: 'national_admin',
  assigned_establishment_ids: [],
  supervised_drenas: ['DRENA Abidjan 1'],
  permissions: ['supervision_drena'],
  can_edit_students: false,
};
const effDrenaAdmin = resolveEffectiveAuthorization(
  makeProfile('admin-drena', 'superviseur.abidjan@education.ci', 'national_admin'),
  'firebase',
  drenaAdminAuthz
);
assert.equal(effDrenaAdmin.isNationalAdmin, true);
assert.equal(canAccessEstablishment(effDrenaAdmin, estA, 'firebase', 'admin-drena'), true);
assert.equal(canAccessEstablishment(effDrenaAdmin, estB, 'firebase', 'admin-drena'), false);
assert.equal(canEditEstablishmentData(effDrenaAdmin, estA, 'firebase', 'admin-drena'), false);
assert.equal(canAdminViewStudents(effDrenaAdmin), false);

// 4. Administrateur Bootstrap (bonighislain7@gmail.com) dispose de toutes les permissions même sans fiche explicite
const effBootstrap = resolveEffectiveAuthorization(
  makeProfile('boot-uid', BOOTSTRAP_ADMIN_EMAIL, 'national_admin'),
  'firebase',
  null
);
assert.equal(effBootstrap.isBootstrapAdmin, true);
assert.equal(effBootstrap.isNationalAdmin, true);
assert.equal(effBootstrap.canManageAssignments, true);
assert.equal(effBootstrap.canManageAdmins, true);
assert.equal(effBootstrap.canManageEstablishments, true);
assert.equal(canAccessEstablishment(effBootstrap, estA, 'firebase', 'boot-uid'), true);
assert.equal(canAccessEstablishment(effBootstrap, estB, 'firebase', 'boot-uid'), true);
assert.equal(canEditEstablishmentData(effBootstrap, estB, 'firebase', 'boot-uid'), true);
assert.equal(canAdminViewStudents(effBootstrap), true);

// 5. Règle stricte « 1 compte = 1 établissement » : même en présence d'un tableau > 1, l'inspecteur reste borné à 1 établissement
const bloatedAuthz: UserAuthorization = {
  ...authzA,
  id: 'authz-bloated',
  assigned_establishment_ids: [estA.id, estB.id],
};
const effBloated = resolveEffectiveAuthorization(
  makeProfile('insp-a', 'inspecteur.etab1@gmail.com'),
  'firebase',
  bloatedAuthz
);
assert.equal(effBloated.assignedEstablishmentIds.length, 1);
assert.equal(effBloated.assignedEstablishmentId, estA.id);
assert.equal(canAccessEstablishment(effBloated, estA, 'firebase', 'insp-a'), true);
assert.equal(canAccessEstablishment(effBloated, estB, 'firebase', 'insp-a'), false);

// 6. Un même inspecteur avec deux comptes distincts (e-mail 1 -> Étab A, e-mail 2 -> Étab B) reste strictement cloisonné par compte
const authzB: UserAuthorization = {
  ...authzA,
  id: 'authz-b',
  user_id: 'insp-b',
  email: 'inspecteur.etab2@gmail.com',
  display_name: 'Inspecteur Étab 2',
  assigned_establishment_ids: [estB.id],
};
const effB = resolveEffectiveAuthorization(
  makeProfile('insp-b', 'inspecteur.etab2@gmail.com'),
  'firebase',
  authzB
);
assert.equal(effB.assignedEstablishmentId, estB.id);
assert.equal(canAccessEstablishment(effB, estB, 'firebase', 'insp-b'), true);
assert.equal(canAccessEstablishment(effB, estA, 'firebase', 'insp-b'), false);
assert.equal(canEditEstablishmentData(effB, estA, 'firebase', 'insp-b'), false);

console.log('RBAC isolation verification passed: 6/6 scenarios verified.');
