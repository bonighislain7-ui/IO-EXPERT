/**
 * Suite de vérification TDD de la sécurité Firestore (IO EXPERT — Isolation Établissements & RBAC).
 * À exécuter avec l'émulateur Firestore et @firebase/rules-unit-testing :
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Cross-establishment read',
    collection: 'students/{studentInEstB}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Inspector assigned to Est A cannot read a student in Est B.',
  },
  {
    id: 2,
    name: 'Unscoped list scrape',
    collection: 'students',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'Query without establishment_id in assigned_establishment_ids is rejected by allow list.',
  },
  {
    id: 3,
    name: 'Unassigned establishment create',
    collection: 'students/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'canWriteEst(incoming().establishment_id) blocks creation outside assigned establishments.',
  },
  {
    id: 4,
    name: 'Role escalation on profile',
    collection: 'profiles/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Non-bootstrap users cannot self-assign role = "national_admin".',
  },
  {
    id: 5,
    name: 'Authorization self-grant',
    collection: 'user_authorizations/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Only National Admins with gestion_affectations/gestion_administrateurs may write authorizations.',
  },
  {
    id: 6,
    name: 'Read-only National Admin mutation',
    collection: 'students/{id}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'National Admin lacking edition_donnees cannot mutate student or orientation data.',
  },
  {
    id: 7,
    name: 'Out-of-DRENA admin read',
    collection: 'students/{studentInOtherDrena}',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'DRENA-scoped National Admin cannot read establishments outside supervised_drenas.',
  },
  {
    id: 8,
    name: 'Shadow field injection',
    collection: 'students/{id}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Undeclared fields (e.g. isVerified) rejected by affectedKeys().hasOnly().',
  },
  {
    id: 9,
    name: 'Immutable field tampering',
    collection: 'students/{id}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'owner_id, id, and server_created_at are immutable on shared updates.',
  },
  {
    id: 10,
    name: 'Mismatched child establishment_id',
    collection: 'orientation_choices/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'studentEstId(student_id) == incoming().establishment_id prevents cross-establishment linking.',
  },
  {
    id: 11,
    name: 'Value poisoning (score out of range)',
    collection: 'school_results/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'score and general_average are strictly bounded to 0..20.',
  },
  {
    id: 12,
    name: 'Unverified email write',
    collection: 'students/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isVerified() requires request.auth.token.email_verified == true.',
  },
  {
    id: 13,
    name: 'Multi-establishment inspector assignment',
    collection: 'user_authorizations/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Rule 1 account = 1 establishment rejects inspector authorizations with > 1 establishment.',
  },
];
