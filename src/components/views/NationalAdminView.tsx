import {useMemo, useState, type FormEvent} from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {saveUserAuthorization, softDeleteUserAuthorization} from '../../db/localDb';
import {CI_DRENA_LIST} from '../../lib/ciReferentials';
import {formatDateTimeFr, formatNumberFr, syncStatusLabel} from '../../lib/format';
import {
  ADMIN_PERMISSION_META,
  ALL_ADMIN_PERMISSIONS,
  BOOTSTRAP_ADMIN_EMAIL,
  canAdminViewStudents,
  normalizeEmail,
  type EffectiveAuthorization,
} from '../../lib/rbac';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AdminPermission,
  Establishment,
  InspectorProfile,
  Interview,
  OrientationChoice,
  OrientationDecision,
  ReorientationRequest,
  SchoolClass,
  Student,
  UserAuthorization,
  UserRole,
} from '../../types/domain';

interface NationalAdminViewProps {
  ownerId: string;
  currentEmail: string;
  effectiveAuthz: EffectiveAuthorization;
  userAuthorizations: UserAuthorization[];
  allProfiles: InspectorProfile[];
  establishments: Establishment[];
  classes: SchoolClass[];
  students: Student[];
  interviews: Interview[];
  orientationChoices: OrientationChoice[];
  orientationDecisions: OrientationDecision[];
  reorientations: ReorientationRequest[];
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type AdminTab = 'overview' | 'inspectors' | 'admins';

interface AuthzFormState {
  email: string;
  display_name: string;
  user_id: string | null;
  role: UserRole;
  assigned_establishment_ids: string[];
  supervised_drenas: string[];
  permissions: AdminPermission[];
  can_edit_students: boolean;
  is_active: boolean;
  notes: string;
}

const EMPTY_INSPECTOR_FORM: AuthzFormState = {
  email: '',
  display_name: '',
  user_id: null,
  role: 'inspector',
  assigned_establishment_ids: [],
  supervised_drenas: [],
  permissions: [],
  can_edit_students: true,
  is_active: true,
  notes: '',
};

const EMPTY_ADMIN_FORM: AuthzFormState = {
  email: '',
  display_name: '',
  user_id: null,
  role: 'national_admin',
  assigned_establishment_ids: [],
  supervised_drenas: [],
  permissions: ['supervision_drena', 'consultation_eleves'],
  can_edit_students: false,
  is_active: true,
  notes: '',
};

export function NationalAdminView({
  ownerId,
  currentEmail,
  effectiveAuthz,
  userAuthorizations,
  allProfiles,
  establishments,
  classes,
  students,
  interviews,
  orientationChoices,
  orientationDecisions,
  reorientations,
  onToast,
}: NationalAdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [search, setSearch] = useState('');
  const [drenaFilter, setDrenaFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AuthzFormState>(EMPTY_INSPECTOR_FORM);
  const [estSearch, setEstSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<UserAuthorization | null>(null);
  const [revoking, setRevoking] = useState(false);

  const canSeeStudentDossiers = canAdminViewStudents(effectiveAuthz);

  const estNameById = useMemo(() => {
    const map = new Map<string, Establishment>();
    for (const est of establishments) map.set(est.id, est);
    return map;
  }, [establishments]);

  const drenaStats = useMemo(() => {
    const map = new Map<
      string,
      {
        drena: string;
        establishments: number;
        classes: number;
        students: number;
        interviews: number;
        decisions: number;
        reorientations: number;
      }
    >();

    const ensureDrena = (drena: string) => {
      const key = drena || 'Non précisée';
      let cur = map.get(key);
      if (!cur) {
        cur = {
          drena: key,
          establishments: 0,
          classes: 0,
          students: 0,
          interviews: 0,
          decisions: 0,
          reorientations: 0,
        };
        map.set(key, cur);
      }
      return cur;
    };

    for (const est of establishments) {
      ensureDrena(est.drena).establishments += 1;
    }
    for (const cls of classes) {
      const est = estNameById.get(cls.establishment_id);
      if (est) ensureDrena(est.drena).classes += 1;
    }
    for (const st of students) {
      const est = estNameById.get(st.establishment_id);
      if (est) ensureDrena(est.drena).students += 1;
    }
    for (const iv of interviews) {
      if (!iv.establishment_id) continue;
      const est = estNameById.get(iv.establishment_id);
      if (est) ensureDrena(est.drena).interviews += 1;
    }
    for (const dec of orientationDecisions) {
      if (!dec.establishment_id) continue;
      const est = estNameById.get(dec.establishment_id);
      if (est) ensureDrena(est.drena).decisions += 1;
    }
    for (const r of reorientations) {
      if (!r.establishment_id) continue;
      const est = estNameById.get(r.establishment_id);
      if (est) ensureDrena(est.drena).reorientations += 1;
    }

    return Array.from(map.values()).sort((a, b) => a.drena.localeCompare(b.drena));
  }, [establishments, classes, students, interviews, orientationDecisions, reorientations, estNameById]);

  const inspectorAuthzs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return userAuthorizations
      .filter((a) => a.role === 'inspector')
      .filter((a) => {
        if (!q) return true;
        const estNames = a.assigned_establishment_ids
          .map((id) => estNameById.get(id)?.name ?? id)
          .join(' ');
        return `${a.display_name} ${a.email} ${estNames}`.toLowerCase().includes(q);
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  }, [userAuthorizations, search, estNameById]);

  const adminAuthzs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return userAuthorizations
      .filter((a) => a.role === 'national_admin')
      .filter((a) => {
        if (!q) return true;
        return `${a.display_name} ${a.email} ${a.supervised_drenas.join(' ')}`.toLowerCase().includes(q);
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  }, [userAuthorizations, search]);

  const unassignedProfiles = useMemo(() => {
    const assignedEmails = new Set(userAuthorizations.map((a) => normalizeEmail(a.email)));
    return allProfiles.filter((p) => {
      const em = normalizeEmail(p.email);
      return Boolean(em) && em !== BOOTSTRAP_ADMIN_EMAIL && !assignedEmails.has(em);
    });
  }, [allProfiles, userAuthorizations]);

  const filteredEstablishmentsForOverview = useMemo(() => {
    return establishments.filter((est) => drenaFilter === 'all' || est.drena === drenaFilter);
  }, [establishments, drenaFilter]);

  const filteredEstablishmentsForModal = useMemo(() => {
    const q = estSearch.trim().toLowerCase();
    return establishments.filter((est) => {
      if (!q) return true;
      return `${est.name} ${est.code} ${est.drena} ${est.city}`.toLowerCase().includes(q);
    });
  }, [establishments, estSearch]);

  const openCreateModal = (role: UserRole, prefillProfile?: InspectorProfile) => {
    setEditingId(null);
    setEstSearch('');
    setFormError(null);
    const base = role === 'national_admin' ? {...EMPTY_ADMIN_FORM} : {...EMPTY_INSPECTOR_FORM};
    if (prefillProfile) {
      base.email = prefillProfile.email;
      base.user_id = prefillProfile.id;
      base.display_name =
        [prefillProfile.first_name, prefillProfile.last_name].filter(Boolean).join(' ') ||
        prefillProfile.email;
    }
    setForm(base);
    setFormOpen(true);
  };

  const openEditModal = (authz: UserAuthorization) => {
    setEditingId(authz.id);
    setEstSearch('');
    setFormError(null);
    setForm({
      email: authz.email,
      display_name: authz.display_name,
      user_id: authz.user_id,
      role: authz.role,
      assigned_establishment_ids: [...authz.assigned_establishment_ids],
      supervised_drenas: [...authz.supervised_drenas],
      permissions: [...authz.permissions],
      can_edit_students: authz.can_edit_students,
      is_active: authz.is_active,
      notes: authz.notes,
    });
    setFormOpen(true);
  };

  const toggleEstablishment = (estId: string) => {
    setForm((prev) => {
      if (prev.role === 'inspector') {
        const alreadySelected = prev.assigned_establishment_ids[0] === estId;
        return {
          ...prev,
          assigned_establishment_ids: alreadySelected ? [] : [estId],
        };
      }
      const exists = prev.assigned_establishment_ids.includes(estId);
      return {
        ...prev,
        assigned_establishment_ids: exists
          ? prev.assigned_establishment_ids.filter((id) => id !== estId)
          : [...prev.assigned_establishment_ids, estId],
      };
    });
  };

  const togglePermission = (perm: AdminPermission) => {
    setForm((prev) => {
      const exists = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm],
      };
    });
  };

  const toggleDrena = (drena: string) => {
    setForm((prev) => {
      const exists = prev.supervised_drenas.includes(drena);
      return {
        ...prev,
        supervised_drenas: exists
          ? prev.supervised_drenas.filter((d) => d !== drena)
          : [...prev.supervised_drenas, drena],
      };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const emailClean = normalizeEmail(form.email);
    if (!emailClean || !emailClean.includes('@')) {
      setFormError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (form.role === 'inspector' && form.assigned_establishment_ids.length === 0 && form.is_active) {
      setFormError('Sélectionnez l’établissement unique à rattacher à ce compte inspecteur.');
      return;
    }
    if (form.role === 'inspector' && form.assigned_establishment_ids.length > 1) {
      setFormError(
        'Règle 1 compte = 1 établissement : un compte inspecteur ne peut être rattaché qu’à un seul établissement.'
      );
      return;
    }
    if (form.role === 'national_admin' && form.permissions.length === 0) {
      setFormError('Accordez au moins une autorisation de supervision à cet administrateur.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveUserAuthorization(
        ownerId,
        {
          user_id: form.user_id,
          email: emailClean,
          display_name: form.display_name.trim() || emailClean,
          role: form.role,
          assigned_establishment_ids: form.assigned_establishment_ids,
          supervised_drenas: form.role === 'national_admin' ? form.supervised_drenas : [],
          permissions: form.role === 'national_admin' ? form.permissions : [],
          can_edit_students:
            form.role === 'national_admin'
              ? form.permissions.includes('edition_donnees')
              : form.can_edit_students,
          is_active: form.is_active,
          granted_by: currentEmail,
          notes: form.notes,
        },
        editingId ?? undefined
      );
      setFormOpen(false);
      onToast(
        `Autorisation enregistrée pour ${saved.email} (en file de synchronisation).`,
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await softDeleteUserAuthorization(ownerId, revokeTarget.id);
      onToast(`Autorisation révoquée pour ${revokeTarget.email}.`, 'success');
      setRevokeTarget(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Révocation impossible.', 'error');
      setRevokeTarget(null);
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Gouvernance multi-établissements ·{' '}
            {effectiveAuthz.isBootstrapAdmin
              ? 'Administrateur Principal (Bootstrap)'
              : 'Administrateur National'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Supervision Nationale & Affectations
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {effectiveAuthz.canManageAssignments && (
            <button
              type="button"
              onClick={() => openCreateModal('inspector')}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Affecter un inspecteur
            </button>
          )}
          {effectiveAuthz.canManageAdmins && (
            <button
              type="button"
              onClick={() => openCreateModal('national_admin')}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" />
              Nommer un administrateur
            </button>
          )}
        </div>
      </div>

      {/* Périmètre actif de l'administrateur */}
      <div className="rounded-lg border border-[#DCE3EE] bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <div>
              <p className="text-sm font-semibold text-[#0B1F3A]">
                Périmètre actif :{' '}
                {effectiveAuthz.permissions.includes('supervision_nationale')
                  ? 'Toutes les DRENA (Supervision nationale)'
                  : effectiveAuthz.permissions.includes('supervision_drena')
                  ? `${effectiveAuthz.supervisedDrenas.length} DRENA supervisée(s)`
                  : `${effectiveAuthz.assignedEstablishmentIds.length} établissement(s) affecté(s)`}
              </p>
              <p className="mt-0.5 text-xs text-[#526580]">
                Droits accordés :{' '}
                {effectiveAuthz.permissions
                  .map((p) => ADMIN_PERMISSION_META[p]?.label ?? p)
                  .join(' · ') || 'Aucun droit étendu'}
              </p>
            </div>
          </div>
          {!canSeeStudentDossiers && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#92400E]">
              <Lock className="h-3.5 w-3.5" />
              Dossiers élèves masqués (statistiques uniquement)
            </span>
          )}
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2 border-b border-[#DCE3EE] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium ${
            activeTab === 'overview'
              ? 'bg-[#0B1F3A] text-white'
              : 'bg-white text-[#42556E] border border-[#DCE3EE] hover:bg-[#F8FAFC]'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Vue nationale & DRENA
        </button>

        {(effectiveAuthz.canManageAssignments || effectiveAuthz.canManageAdmins) && (
          <button
            type="button"
            onClick={() => setActiveTab('inspectors')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium ${
              activeTab === 'inspectors'
                ? 'bg-[#0B1F3A] text-white'
                : 'bg-white text-[#42556E] border border-[#DCE3EE] hover:bg-[#F8FAFC]'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            Inspecteurs & affectations ({inspectorAuthzs.length})
          </button>
        )}

        {effectiveAuthz.canManageAdmins && (
          <button
            type="button"
            onClick={() => setActiveTab('admins')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium ${
              activeTab === 'admins'
                ? 'bg-[#0B1F3A] text-white'
                : 'bg-white text-[#42556E] border border-[#DCE3EE] hover:bg-[#F8FAFC]'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            Administrateurs nationaux ({adminAuthzs.length + 1})
          </button>
        )}
      </div>

      {/* ONGLET 1 : VUE NATIONALE & DRENA */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {label: 'Établissements', value: establishments.length},
              {label: 'Classes', value: classes.length},
              {label: 'Élèves suivis', value: students.length},
              {label: 'Entretiens', value: interviews.length},
              {label: 'Vœux & Décisions', value: orientationChoices.length + orientationDecisions.length},
              {label: 'Réorientations', value: reorientations.length},
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-lg border border-[#DCE3EE] bg-white p-4">
                <p className="text-xs font-medium text-[#526580]">{kpi.label}</p>
                <p className="mt-2 font-display text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {formatNumberFr(kpi.value)}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E8EEF6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  Synthèse par DRENA
                </h2>
                <p className="text-xs text-[#64748B]">
                  Consolidation issue uniquement des établissements dans votre périmètre autorisé.
                </p>
              </div>
            </div>
            {drenaStats.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                Aucun établissement dans votre périmètre de supervision.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
                  <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                    <tr>
                      <th className="px-4 py-3">DRENA</th>
                      <th className="px-4 py-3 text-right">Établissements</th>
                      <th className="px-4 py-3 text-right">Classes</th>
                      <th className="px-4 py-3 text-right">Élèves</th>
                      <th className="px-4 py-3 text-right">Entretiens</th>
                      <th className="px-4 py-3 text-right">Décisions</th>
                      <th className="px-4 py-3 text-right">Réorientations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EEF6]">
                    {drenaStats.map((row) => (
                      <tr key={row.drena} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-medium text-[#0B1F3A]">{row.drena}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.establishments)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.classes)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.students)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.interviews)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.decisions)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatNumberFr(row.reorientations)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E8EEF6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Établissements supervisés et inspecteurs affectés
              </h2>
              <select
                value={drenaFilter}
                onChange={(e) => setDrenaFilter(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm text-[#0F1E33]"
              >
                <option value="all">Toutes les DRENA</option>
                {Array.from(new Set(establishments.map((e) => e.drena)))
                  .sort()
                  .map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                  <tr>
                    <th className="px-4 py-3">Établissement</th>
                    <th className="px-4 py-3">DRENA / Ville</th>
                    <th className="px-4 py-3">Inspecteurs affectés</th>
                    <th className="px-4 py-3 text-right">Élèves</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {filteredEstablishmentsForOverview.map((est) => {
                    const assigned = userAuthorizations.filter(
                      (a) => a.is_active && a.assigned_establishment_ids.includes(est.id)
                    );
                    const estStudentCount = students.filter((s) => s.establishment_id === est.id).length;
                    return (
                      <tr key={est.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0B1F3A]">{est.name}</p>
                          <p className="text-xs text-[#64748B]">
                            {est.establishment_type} · {est.sector}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#42556E]">
                          <p>{est.drena}</p>
                          <p className="text-xs text-[#64748B]">{est.city || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#42556E]">
                          {assigned.length === 0 ? (
                            <span className="text-[#94A3B8]">Aucun inspecteur affecté</span>
                          ) : (
                            assigned.map((a) => `${a.display_name || a.email}`).join(', ')
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatNumberFr(estStudentCount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 2 : INSPECTEURS & AFFECTATIONS */}
      {activeTab === 'inspectors' && (
        <div className="space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un inspecteur par nom, e-mail ou établissement..."
              className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {unassignedProfiles.length > 0 && (
            <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1E3A8A]">
                <Users className="h-4 w-4" />
                Comptes synchronisés en attente d’affectation ({unassignedProfiles.length})
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {unassignedProfiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openCreateModal('inspector', p)}
                    className="inline-flex items-center gap-2 rounded-md border border-[#93C5FD] bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#DBEAFE]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Affecter {p.email}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            {inspectorAuthzs.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="font-display text-base font-semibold text-[#0B1F3A]">
                  Aucune affectation d’inspecteur enregistrée
                </p>
                <p className="mt-1 text-sm text-[#64748B]">
                  Créez une affectation par e-mail pour autoriser un inspecteur à accéder exclusivement à ses établissements.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
                  <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                    <tr>
                      <th className="px-4 py-3">Compte Inspecteur</th>
                      <th className="px-4 py-3">Établissement unique rattaché</th>
                      <th className="px-4 py-3">Droits d’édition</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3">Sync</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EEF6]">
                    {inspectorAuthzs.map((authz) => (
                      <tr key={authz.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0B1F3A]">{authz.display_name || authz.email}</p>
                          <p className="text-xs text-[#64748B]">{authz.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#42556E]">
                          {authz.assigned_establishment_ids.length === 0 ? (
                            <span className="text-[#B45309]">Aucun établissement affecté</span>
                          ) : (
                            <div className="space-y-0.5">
                              {authz.assigned_establishment_ids.map((id) => {
                                const est = estNameById.get(id);
                                return (
                                  <div key={id}>
                                    {est ? `${est.name} (${est.drena})` : id}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {authz.can_edit_students ? (
                            <span className="text-[#166534] font-medium">Lecture + Saisie élèves</span>
                          ) : (
                            <span className="text-[#64748B]">Consultation seule</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {authz.is_active ? (
                            <span className="inline-flex items-center gap-1 text-[#166534] font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Actif
                            </span>
                          ) : (
                            <span className="text-[#DC2626] font-medium">Suspendu</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">
                          {syncStatusLabel(authz.sync_status)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(authz)}
                              className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                              aria-label={`Modifier ${authz.email}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(authz)}
                              className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                              aria-label={`Révoquer ${authz.email}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 3 : ADMINISTRATEURS NATIONAUX */}
      {activeTab === 'admins' && effectiveAuthz.canManageAdmins && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#DCE3EE] bg-white overflow-hidden">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Administrateur</th>
                  <th className="px-4 py-3">Autorisations accordées</th>
                  <th className="px-4 py-3">DRENA supervisées</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                <tr className="bg-[#F8FAFC]/60">
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#0B1F3A]">Administrateur Principal (Bootstrap)</p>
                    <p className="text-xs font-mono text-[#526580]">{BOOTSTRAP_ADMIN_EMAIL}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#42556E]">
                    Toutes les permissions ({ALL_ADMIN_PERMISSIONS.length}/7)
                  </td>
                  <td className="px-4 py-3 text-xs text-[#42556E]">Toutes les DRENA</td>
                  <td className="px-4 py-3 text-xs font-medium text-[#166534]">Protégé · Actif</td>
                  <td className="px-4 py-3 text-right text-xs text-[#94A3B8]">Verrouillé</td>
                </tr>
                {adminAuthzs
                  .filter((a) => normalizeEmail(a.email) !== BOOTSTRAP_ADMIN_EMAIL)
                  .map((authz) => (
                    <tr key={authz.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{authz.display_name || authz.email}</p>
                        <p className="text-xs text-[#64748B]">{authz.email}</p>
                        <p className="text-[11px] text-[#94A3B8]">
                          Maj : {formatDateTimeFr(authz.updated_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E]">
                        {authz.permissions
                          .map((p) => ADMIN_PERMISSION_META[p]?.label ?? p)
                          .join(' · ') || 'Aucune'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E]">
                        {authz.permissions.includes('supervision_nationale')
                          ? 'National (toutes DRENA)'
                          : authz.supervised_drenas.length > 0
                          ? authz.supervised_drenas.join(', ')
                          : `${authz.assigned_establishment_ids.length} établissement(s)`}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {authz.is_active ? (
                          <span className="text-[#166534] font-medium">Actif</span>
                        ) : (
                          <span className="text-[#DC2626] font-medium">Suspendu</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(authz)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                            aria-label={`Modifier ${authz.email}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(authz)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            aria-label={`Révoquer ${authz.email}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL CRÉATION / ÉDITION AUTORISATION */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingId
                  ? 'Modifier l’autorisation'
                  : form.role === 'national_admin'
                  ? 'Nouvel Administrateur National'
                  : 'Affecter un Inspecteur d’Orientation'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">
                    Adresse e-mail du compte *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingId)}
                    value={form.email}
                    onChange={(e) => setForm({...form, email: e.target.value})}
                    placeholder="inspecteur@education.gouv.ci"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Nom complet</label>
                  <input
                    type="text"
                    value={form.display_name}
                    onChange={(e) => setForm({...form, display_name: e.target.value})}
                    placeholder="Nom et prénoms"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              {effectiveAuthz.canManageAdmins && (
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Rôle attribué</label>
                  <select
                    value={form.role}
                    onChange={(e) => {
                      const nextRole: UserRole =
                        e.target.value === 'national_admin' ? 'national_admin' : 'inspector';
                      setForm({
                        ...form,
                        role: nextRole,
                        assigned_establishment_ids:
                          nextRole === 'inspector'
                            ? form.assigned_establishment_ids.slice(0, 1)
                            : form.assigned_establishment_ids,
                      });
                    }}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="inspector">Inspecteur d’Orientation (1 établissement unique)</option>
                    <option value="national_admin">Administrateur National (supervision bornée)</option>
                  </select>
                </div>
              )}

              {form.role === 'national_admin' && (
                <div className="space-y-4 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <p className="text-sm font-semibold text-[#0B1F3A]">
                      Autorisations de supervision *
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ALL_ADMIN_PERMISSIONS.map((perm) => {
                        const checked = form.permissions.includes(perm);
                        return (
                          <label
                            key={perm}
                            className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[#DCE3EE] bg-white p-2.5 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(perm)}
                              className="mt-0.5 rounded border-[#CBD5E1]"
                            />
                            <div>
                              <p className="font-medium text-[#0B1F3A]">
                                {ADMIN_PERMISSION_META[perm].label}
                              </p>
                              <p className="text-[#64748B]">
                                {ADMIN_PERMISSION_META[perm].description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {form.permissions.includes('supervision_drena') &&
                    !form.permissions.includes('supervision_nationale') && (
                      <div>
                        <p className="text-sm font-semibold text-[#0B1F3A]">
                          DRENA autorisées ({form.supervised_drenas.length})
                        </p>
                        <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-[#CBD5E1] bg-white p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {CI_DRENA_LIST.map((d) => (
                            <label key={d} className="flex items-center gap-2 text-xs text-[#0F1E33]">
                              <input
                                type="checkbox"
                                checked={form.supervised_drenas.includes(d)}
                                onChange={() => toggleDrena(d)}
                              />
                              <span>{d}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-[#0B1F3A]">
                    {form.role === 'inspector'
                      ? 'Établissement unique rattaché *'
                      : `Établissements dans le périmètre (${form.assigned_establishment_ids.length})`}
                  </label>
                  <input
                    type="search"
                    value={estSearch}
                    onChange={(e) => setEstSearch(e.target.value)}
                    placeholder="Filtrer..."
                    className="rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                {form.role === 'inspector' && (
                  <p className="mt-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E3A8A]">
                    Règle <strong>1 compte = 1 établissement</strong> : si un inspecteur suit deux établissements, créez deux comptes distincts avec une adresse e-mail et un mot de passe propres à chacun.
                  </p>
                )}
                <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-2 space-y-1">
                  {filteredEstablishmentsForModal.length === 0 ? (
                    <p className="p-2 text-xs text-[#64748B]">
                      Aucun établissement disponible. Créez d’abord les établissements dans le module Établissements.
                    </p>
                  ) : (
                    filteredEstablishmentsForModal.map((est) => (
                      <label
                        key={est.id}
                        className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs hover:bg-white"
                      >
                        <span className="flex items-center gap-2 text-[#0F1E33]">
                          <input
                            type={form.role === 'inspector' ? 'radio' : 'checkbox'}
                            name={form.role === 'inspector' ? 'inspector-single-establishment' : undefined}
                            checked={form.assigned_establishment_ids.includes(est.id)}
                            onChange={() => toggleEstablishment(est.id)}
                          />
                          <span className="font-medium">{est.name}</span>
                        </span>
                        <span className="text-[#64748B]">{est.drena}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-1">
                {form.role === 'inspector' && (
                  <label className="flex items-center gap-2 text-sm text-[#0B1F3A]">
                    <input
                      type="checkbox"
                      checked={form.can_edit_students}
                      onChange={(e) => setForm({...form, can_edit_students: e.target.checked})}
                    />
                    Autoriser la saisie et modification des élèves
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm text-[#0B1F3A]">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({...form, is_active: e.target.checked})}
                  />
                  Compte actif
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Notes d’affectation</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({...form, notes: e.target.value})}
                  placeholder="Référence note de service ou précision sur le périmètre..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
                >
                  {saving ? 'Enregistrement...' : editingId ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Révoquer cette autorisation ?"
        description={`Le compte « ${revokeTarget?.email ?? ''} » perdra l’accès aux établissements qui lui étaient affectés dès la prochaine synchronisation.`}
        confirmLabel="Révoquer"
        destructive
        loading={revoking}
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
