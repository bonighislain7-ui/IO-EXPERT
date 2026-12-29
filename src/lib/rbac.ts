import type {
  AdminPermission,
  AuthMode,
  Establishment,
  InspectorProfile,
  UserAuthorization,
  UserRole,
} from '../types/domain';

export const BOOTSTRAP_ADMIN_EMAIL = 'bonighislain7@gmail.com';

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  'supervision_nationale',
  'supervision_drena',
  'consultation_eleves',
  'edition_donnees',
  'gestion_affectations',
  'gestion_etablissements',
  'gestion_administrateurs',
];

export const ADMIN_PERMISSION_META: Record<
  AdminPermission,
  {label: string; description: string}
> = {
  supervision_nationale: {
    label: 'Supervision nationale',
    description: 'Consulter les établissements et bilans sur toutes les DRENA.',
  },
  supervision_drena: {
    label: 'Supervision par DRENA',
    description: 'Consulter les données des DRENA autorisées dans son périmètre.',
  },
  consultation_eleves: {
    label: 'Consultation des dossiers élèves',
    description: 'Accéder aux fiches élèves, résultats et décisions des établissements supervisés.',
  },
  edition_donnees: {
    label: 'Intervention et correction',
    description: 'Enregistrer ou corriger des élèves et données dans les établissements supervisés.',
  },
  gestion_affectations: {
    label: 'Affectation des inspecteurs',
    description: 'Affecter ou retirer les établissements aux inspecteurs.',
  },
  gestion_etablissements: {
    label: 'Gestion des établissements',
    description: 'Créer, modifier ou archiver des établissements dans la base centralisée.',
  },
  gestion_administrateurs: {
    label: 'Gestion des administrateurs',
    description: 'Accorder ou modifier les autorisations de supervision nationale.',
  },
};

export interface EffectiveAuthorization {
  isBootstrapAdmin: boolean;
  isNationalAdmin: boolean;
  role: UserRole;
  isActive: boolean;
  permissions: AdminPermission[];
  assignedEstablishmentId: string | null;
  assignedEstablishmentIds: string[];
  supervisedDrenas: string[];
  canEditStudents: boolean;
  hasExplicitRecord: boolean;
  isCloudRestrictedUnassigned: boolean;
  canManageEstablishments: boolean;
  canManageAssignments: boolean;
  canManageAdmins: boolean;
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

export function makeAuthzDocId(emailOrUid: string): string {
  const cleaned = emailOrUid.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_');
  return cleaned.slice(0, 120) || 'user_authz';
}

export function resolveEffectiveAuthorization(
  profile: InspectorProfile | null,
  authMode: AuthMode,
  authzRecord: UserAuthorization | null
): EffectiveAuthorization {
  const email = normalizeEmail(profile?.email);
  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL;

  if (isBootstrapAdmin) {
    const bootEstIds = authzRecord?.assigned_establishment_ids ?? [];
    return {
      isBootstrapAdmin: true,
      isNationalAdmin: true,
      role: 'national_admin',
      isActive: true,
      permissions: [...ALL_ADMIN_PERMISSIONS],
      assignedEstablishmentId: bootEstIds[0] ?? null,
      assignedEstablishmentIds: bootEstIds,
      supervisedDrenas: authzRecord?.supervised_drenas ?? [],
      canEditStudents: true,
      hasExplicitRecord: true,
      isCloudRestrictedUnassigned: false,
      canManageEstablishments: true,
      canManageAssignments: true,
      canManageAdmins: true,
    };
  }

  if (authzRecord && !authzRecord.deleted_at) {
    const isActive = authzRecord.is_active !== false;
    const isNationalAdmin = isActive && authzRecord.role === 'national_admin';
    const permissions = isNationalAdmin ? authzRecord.permissions ?? [] : [];
    const uniqueEstIds = isActive
      ? Array.from(new Set(authzRecord.assigned_establishment_ids ?? []))
      : [];
    // Règle stricte « 1 compte = 1 établissement » pour les inspecteurs
    const assignedEstablishmentIds = isNationalAdmin ? uniqueEstIds : uniqueEstIds.slice(0, 1);

    const hasAdminScope =
      isNationalAdmin &&
      (permissions.includes('supervision_nationale') ||
        (permissions.includes('supervision_drena') &&
          (authzRecord.supervised_drenas?.length ?? 0) > 0) ||
        assignedEstablishmentIds.length > 0);

    return {
      isBootstrapAdmin: false,
      isNationalAdmin,
      role: isNationalAdmin ? 'national_admin' : 'inspector',
      isActive,
      permissions,
      assignedEstablishmentId: assignedEstablishmentIds[0] ?? null,
      assignedEstablishmentIds,
      supervisedDrenas: authzRecord.supervised_drenas ?? [],
      canEditStudents: isActive && (authzRecord.can_edit_students ?? !isNationalAdmin),
      hasExplicitRecord: true,
      isCloudRestrictedUnassigned:
        authMode !== 'local' && !hasAdminScope && assignedEstablishmentIds.length === 0,
      canManageEstablishments:
        isNationalAdmin && permissions.includes('gestion_etablissements'),
      canManageAssignments:
        isNationalAdmin && permissions.includes('gestion_affectations'),
      canManageAdmins:
        isNationalAdmin && permissions.includes('gestion_administrateurs'),
    };
  }

  // Aucune fiche d'autorisation enregistrée pour cet utilisateur
  const profileIsAdmin = profile?.role === 'national_admin' || profile?.role === 'admin';
  if (authMode === 'local') {
    // En mode coffre local hors cloud, l'utilisateur gère ses propres données locales
    return {
      isBootstrapAdmin: false,
      isNationalAdmin: profileIsAdmin,
      role: profileIsAdmin ? 'national_admin' : 'inspector',
      isActive: true,
      permissions: profileIsAdmin ? [...ALL_ADMIN_PERMISSIONS] : [],
      assignedEstablishmentId: null,
      assignedEstablishmentIds: [],
      supervisedDrenas: [],
      canEditStudents: true,
      hasExplicitRecord: false,
      isCloudRestrictedUnassigned: false,
      canManageEstablishments: true,
      canManageAssignments: profileIsAdmin,
      canManageAdmins: profileIsAdmin,
    };
  }

  // En mode cloud centralisé, un inspecteur sans affectation n'accède à aucun établissement tiers
  return {
    isBootstrapAdmin: false,
    isNationalAdmin: false,
    role: 'inspector',
    isActive: true,
    permissions: [],
    assignedEstablishmentId: null,
    assignedEstablishmentIds: [],
    supervisedDrenas: [],
    canEditStudents: false,
    hasExplicitRecord: false,
    isCloudRestrictedUnassigned: true,
    canManageEstablishments: false,
    canManageAssignments: false,
    canManageAdmins: false,
  };
}

export function canAccessEstablishment(
  effective: EffectiveAuthorization,
  est: Pick<Establishment, 'id' | 'owner_id' | 'drena'>,
  authMode: AuthMode,
  currentOwnerId: string
): boolean {
  if (!effective.isActive) return false;
  if (effective.isBootstrapAdmin) return true;

  if (effective.isNationalAdmin) {
    if (effective.permissions.includes('supervision_nationale')) return true;
    if (
      effective.permissions.includes('supervision_drena') &&
      effective.supervisedDrenas.includes(est.drena)
    ) {
      return true;
    }
    if (effective.assignedEstablishmentIds.includes(est.id)) return true;
    return false;
  }

  if (effective.hasExplicitRecord) {
    return effective.assignedEstablishmentIds.includes(est.id);
  }

  // Coffre local hors cloud sans affectation explicite
  if (authMode === 'local') {
    return est.owner_id === currentOwnerId;
  }

  return false;
}

export function canEditEstablishmentData(
  effective: EffectiveAuthorization,
  est: Pick<Establishment, 'id' | 'owner_id' | 'drena'>,
  authMode: AuthMode,
  currentOwnerId: string
): boolean {
  if (!canAccessEstablishment(effective, est, authMode, currentOwnerId)) return false;
  if (effective.isBootstrapAdmin) return true;
  if (effective.isNationalAdmin) {
    return (
      effective.permissions.includes('edition_donnees') ||
      effective.permissions.includes('gestion_etablissements')
    );
  }
  return effective.canEditStudents;
}

export function canAdminViewStudents(effective: EffectiveAuthorization): boolean {
  if (!effective.isNationalAdmin) return true; // Inspecteur sur ses établissements affectés
  if (effective.isBootstrapAdmin) return true;
  return (
    effective.permissions.includes('consultation_eleves') ||
    effective.permissions.includes('edition_donnees') ||
    effective.permissions.includes('supervision_nationale')
  );
}
