import {useMemo, useState, type FormEvent} from 'react';
import {Download, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import {saveEstablishment, softDeleteEstablishment} from '../../db/localDb';
import {CI_DRENA_LIST, ESTABLISHMENT_SECTORS, ESTABLISHMENT_TYPES} from '../../lib/ciReferentials';
import {exportRowsToCsv, formatNumberFr, syncStatusLabel} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {Establishment, EstablishmentSector, EstablishmentType} from '../../types/domain';

interface EstablishmentsViewProps {
  ownerId: string;
  establishments: Establishment[];
  classCountsByEst: Map<string, number>;
  canManageEstablishments?: boolean;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const PAGE_SIZE = 10;

interface EstFormState {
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

const EMPTY_FORM: EstFormState = {
  name: '',
  code: '',
  drena: 'DRENA Abidjan 1',
  city: '',
  commune: '',
  establishment_type: 'Lycée Moderne',
  sector: 'Public',
  principal_name: '',
  phone: '',
  email: '',
  address: '',
  capacity: 600,
  notes: '',
};

export function EstablishmentsView({
  ownerId,
  establishments,
  classCountsByEst,
  canManageEstablishments = true,
  onToast,
}: EstablishmentsViewProps) {
  const [search, setSearch] = useState('');
  const [filterDrena, setFilterDrena] = useState('all');
  const [filterSector, setFilterSector] = useState('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EstFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Establishment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const usedDrenas = useMemo(
    () => Array.from(new Set(establishments.map((e) => e.drena))).sort(),
    [establishments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return establishments.filter((e) => {
      if (filterDrena !== 'all' && e.drena !== filterDrena) return false;
      if (filterSector !== 'all' && e.sector !== filterSector) return false;
      if (q) {
        const hay = `${e.name} ${e.code} ${e.drena} ${e.city} ${e.commune} ${e.principal_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [establishments, search, filterDrena, filterSector]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (est: Establishment) => {
    setEditingId(est.id);
    setForm({
      name: est.name,
      code: est.code,
      drena: est.drena,
      city: est.city,
      commune: est.commune,
      establishment_type: est.establishment_type,
      sector: est.sector,
      principal_name: est.principal_name,
      phone: est.phone,
      email: est.email,
      address: est.address,
      capacity: est.capacity,
      notes: est.notes,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) {
      setFormError('Le nom de l’établissement est obligatoire.');
      return;
    }
    if (form.capacity < 0 || Number.isNaN(form.capacity)) {
      setFormError('La capacité doit être un nombre positif ou nul.');
      return;
    }
    setSaving(true);
    try {
      await saveEstablishment(ownerId, form, editingId ?? undefined);
      setFormOpen(false);
      onToast(
        editingId
          ? 'Établissement mis à jour localement (en file de synchronisation).'
          : 'Établissement enregistré localement (en file de synchronisation).',
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteEstablishment(ownerId, deleteTarget.id);
      onToast(`Établissement « ${deleteTarget.name} » supprimé.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'io-expert-etablissements.csv',
      ['Code', 'Nom', 'DRENA', 'Ville', 'Commune', 'Type', 'Secteur', 'Chef d’établissement', 'Téléphone', 'Email', 'Capacité', 'Classes', 'Sync'],
      filtered.map((e) => [
        e.code,
        e.name,
        e.drena,
        e.city,
        e.commune,
        e.establishment_type,
        e.sector,
        e.principal_name,
        e.phone,
        e.email,
        e.capacity,
        classCountsByEst.get(e.id) ?? 0,
        syncStatusLabel(e.sync_status),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Phase 1 · Module 2 · {formatNumberFr(establishments.length)} établissement(s)
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Établissements et DRENA
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {establishments.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          )}
          {canManageEstablishments && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Ajouter un établissement
            </button>
          )}
        </div>
      </div>

      {!canManageEstablishments && (
        <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A]">
          Seul un Administrateur National habilité ajoute, modifie ou retire des établissements. Vous consultez ici uniquement vos établissements affectés.
        </div>
      )}

      {/* Barre de recherche et filtres */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher par nom, code, ville ou chef d’établissement..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
          />
        </div>
        <select
          value={filterDrena}
          onChange={(e) => {
            setFilterDrena(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">Toutes les DRENA</option>
          {usedDrenas.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={filterSector}
          onChange={(e) => {
            setFilterSector(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">Tous secteurs</option>
          {ESTABLISHMENT_SECTORS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Tableau des établissements */}
      <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {pageItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-[#0B1F3A]">
              {establishments.length === 0
                ? 'Aucun établissement enregistré'
                : 'Aucun résultat pour ces critères'}
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              {establishments.length === 0
                ? canManageEstablishments
                  ? 'Ajoutez les lycées, collèges et établissements techniques de votre zone d’intervention.'
                  : 'Aucun établissement n’est encore affecté à votre compte. Contactez votre Administrateur National.'
                : 'Modifiez la recherche ou réinitialisez les filtres.'}
            </p>
            {establishments.length === 0 && canManageEstablishments && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
              >
                <Plus className="h-4 w-4" />
                Créer mon premier établissement
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Établissement</th>
                  <th className="px-4 py-3">DRENA / Ville</th>
                  <th className="px-4 py-3">Type · Secteur</th>
                  <th className="px-4 py-3 text-right">Capacité</th>
                  <th className="px-4 py-3 text-right">Classes</th>
                  <th className="px-4 py-3">Sync</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {pageItems.map((est) => (
                  <tr key={est.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0B1F3A]">{est.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {est.code ? `Code ${est.code}` : 'Sans code'}
                        {est.principal_name ? ` · ${est.principal_name}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#42556E]">
                      <p>{est.drena}</p>
                      <p className="text-xs text-[#64748B]">{[est.city, est.commune].filter(Boolean).join(', ') || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-[#42556E]">
                      {est.establishment_type} · {est.sector}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F1E33]">
                      {formatNumberFr(est.capacity)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F1E33]">
                      {classCountsByEst.get(est.id) ?? 0}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#526580] whitespace-nowrap">
                      {syncStatusLabel(est.sync_status)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canManageEstablishments ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(est)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                            aria-label={`Modifier ${est.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(est)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            aria-label={`Supprimer ${est.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">Affecté</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#E8EEF6] px-4 py-3 text-xs text-[#526580]">
            <span className="tabular-nums">
              Page {safePage} sur {totalPages} · {filtered.length} résultat(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#CBD5E1] px-3 py-1 hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                Précédent
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-[#CBD5E1] px-3 py-1 hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Création / Modification */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingId ? 'Modifier l’établissement' : 'Nouvel établissement'}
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

            <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-[#0B1F3A]">Nom officiel *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({...form, name: e.target.value})}
                  placeholder="Ex. Lycée Classique d’Abidjan"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Code établissement</label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({...form, code: e.target.value})}
                  placeholder="Ex. 001458"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">DRENA *</label>
                <select
                  value={form.drena}
                  onChange={(e) => setForm({...form, drena: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {CI_DRENA_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Type</label>
                <select
                  value={form.establishment_type}
                  onChange={(e) => setForm({...form, establishment_type: e.target.value as EstablishmentType})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {ESTABLISHMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Secteur</label>
                <select
                  value={form.sector}
                  onChange={(e) => setForm({...form, sector: e.target.value as EstablishmentSector})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {ESTABLISHMENT_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Ville</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({...form, city: e.target.value})}
                  placeholder="Ex. Abidjan"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Commune / Quartier</label>
                <input
                  type="text"
                  value={form.commune}
                  onChange={(e) => setForm({...form, commune: e.target.value})}
                  placeholder="Ex. Cocody"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Chef d’établissement</label>
                <input
                  type="text"
                  value={form.principal_name}
                  onChange={(e) => setForm({...form, principal_name: e.target.value})}
                  placeholder="Nom et prénoms"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Capacité d’accueil (élèves)</label>
                <input
                  type="number"
                  min={0}
                  value={form.capacity}
                  onChange={(e) => setForm({...form, capacity: Number(e.target.value) || 0})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Téléphone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({...form, phone: e.target.value})}
                  placeholder="+225 27 22 ..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Adresse e-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({...form, email: e.target.value})}
                  placeholder="direction@etablissement.ci"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-[#0B1F3A]">Notes de service</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({...form, notes: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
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
        open={Boolean(deleteTarget)}
        title="Supprimer cet établissement ?"
        description={`L'établissement « ${deleteTarget?.name ?? ''} » sera marqué comme supprimé (tombstone de synchronisation). Aucune suppression ne sera autorisée si des classes y sont encore rattachées.`}
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
