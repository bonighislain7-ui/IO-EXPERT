import {useMemo, useState, type FormEvent} from 'react';
import {Download, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import {saveSchoolClass, softDeleteSchoolClass} from '../../db/localDb';
import {CI_LEVEL_OPTIONS, SCHOOL_CYCLES} from '../../lib/ciReferentials';
import {exportRowsToCsv, formatNumberFr, syncStatusLabel} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {AcademicYear, Establishment, SchoolClass, SchoolCycle} from '../../types/domain';

interface ClassesViewProps {
  ownerId: string;
  classes: SchoolClass[];
  establishments: Establishment[];
  academicYears: AcademicYear[];
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const PAGE_SIZE = 12;

interface ClassFormState {
  establishment_id: string;
  academic_year_id: string;
  name: string;
  level: string;
  series: string;
  cycle: SchoolCycle;
  capacity: number;
  boys_count: number;
  girls_count: number;
  homeroom_teacher: string;
  notes: string;
}

export function ClassesView({
  ownerId,
  classes,
  establishments,
  academicYears,
  onToast,
}: ClassesViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0];
  const [search, setSearch] = useState('');
  const [filterEst, setFilterEst] = useState('all');
  const [filterYear, setFilterYear] = useState('all');
  const [filterLevel, setFilterLevel] = useState('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ClassFormState>({
    establishment_id: '',
    academic_year_id: '',
    name: '',
    level: '3ème',
    series: 'Générale',
    cycle: 'Premier cycle',
    capacity: 55,
    boys_count: 0,
    girls_count: 0,
    homeroom_teacher: '',
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [deleting, setDeleting] = useState(false);

  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e])), [establishments]);
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y])), [academicYears]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (filterEst !== 'all' && c.establishment_id !== filterEst) return false;
      if (filterYear !== 'all' && c.academic_year_id !== filterYear) return false;
      if (filterLevel !== 'all' && c.level !== filterLevel) return false;
      if (q) {
        const estName = estMap.get(c.establishment_id)?.name ?? '';
        const hay = `${c.name} ${c.level} ${c.series} ${c.homeroom_teacher} ${estName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classes, filterEst, filterYear, filterLevel, search, estMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const canCreate = establishments.length > 0 && academicYears.length > 0;

  const openCreate = () => {
    if (!canCreate) {
      onToast('Créez d’abord au moins une année scolaire et un établissement.', 'error');
      return;
    }
    setEditingId(null);
    setForm({
      establishment_id: establishments[0].id,
      academic_year_id: activeYear?.id ?? academicYears[0].id,
      name: '',
      level: '3ème',
      series: 'Générale',
      cycle: 'Premier cycle',
      capacity: 55,
      boys_count: 0,
      girls_count: 0,
      homeroom_teacher: '',
      notes: '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (c: SchoolClass) => {
    setEditingId(c.id);
    setForm({
      establishment_id: c.establishment_id,
      academic_year_id: c.academic_year_id,
      name: c.name,
      level: c.level,
      series: c.series,
      cycle: c.cycle,
      capacity: c.capacity,
      boys_count: c.boys_count,
      girls_count: c.girls_count,
      homeroom_teacher: c.homeroom_teacher,
      notes: c.notes,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleLevelChange = (level: string) => {
    const match = CI_LEVEL_OPTIONS.find((l) => l.level === level);
    setForm((prev) => ({
      ...prev,
      level,
      cycle: match?.cycle ?? prev.cycle,
      series: match?.defaultSeries[0] ?? prev.series,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) {
      setFormError('Le nom de la classe est obligatoire (ex. 3ème 1, Tle D2).');
      return;
    }
    setSaving(true);
    try {
      await saveSchoolClass(ownerId, form, editingId ?? undefined);
      setFormOpen(false);
      onToast(
        editingId ? 'Classe mise à jour.' : 'Classe ajoutée et mise en file de synchronisation.',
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
      await softDeleteSchoolClass(ownerId, deleteTarget.id);
      onToast(`Classe « ${deleteTarget.name} » supprimée.`, 'success');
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
      'io-expert-classes.csv',
      ['Classe', 'Niveau', 'Série', 'Cycle', 'Établissement', 'Année scolaire', 'Filles', 'Garçons', 'Total', 'Capacité', 'Professeur principal', 'Sync'],
      filtered.map((c) => [
        c.name,
        c.level,
        c.series,
        c.cycle,
        estMap.get(c.establishment_id)?.name ?? '',
        yearMap.get(c.academic_year_id)?.label ?? '',
        c.girls_count,
        c.boys_count,
        c.girls_count + c.boys_count,
        c.capacity,
        c.homeroom_teacher,
        syncStatusLabel(c.sync_status),
      ])
    );
  };

  const currentLevelSeries =
    CI_LEVEL_OPTIONS.find((l) => l.level === form.level)?.defaultSeries ?? ['Générale'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Phase 1 · Module 2 · {formatNumberFr(classes.length)} classe(s)
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Classes et niveaux
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {classes.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Ajouter une classe
          </button>
        </div>
      </div>

      {!canCreate && (
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
          Pour ajouter des classes, configurez d’abord au moins une année scolaire et un établissement.
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher par nom, série ou professeur principal..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          value={filterEst}
          onChange={(e) => {
            setFilterEst(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">Tous établissements</option>
          {establishments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select
          value={filterYear}
          onChange={(e) => {
            setFilterYear(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">Toutes années</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.label}
            </option>
          ))}
        </select>
        <select
          value={filterLevel}
          onChange={(e) => {
            setFilterLevel(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">Tous niveaux</option>
          {CI_LEVEL_OPTIONS.map((l) => (
            <option key={l.level} value={l.level}>
              {l.level}
            </option>
          ))}
        </select>
      </div>

      {/* Tableau */}
      <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {pageItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-[#0B1F3A]">
              {classes.length === 0 ? 'Aucune classe configurée' : 'Aucune classe trouvée'}
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              {classes.length === 0
                ? 'Saisissez vos classes (6ème à Terminale, CAP, BT) avec leurs effectifs Filles / Garçons.'
                : 'Ajustez vos filtres ou votre terme de recherche.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Classe</th>
                  <th className="px-4 py-3">Établissement · Année</th>
                  <th className="px-4 py-3">Niveau · Série</th>
                  <th className="px-4 py-3 text-right">Filles</th>
                  <th className="px-4 py-3 text-right">Garçons</th>
                  <th className="px-4 py-3 text-right">Total / Cap.</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {pageItems.map((c) => {
                  const total = c.girls_count + c.boys_count;
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{c.name}</p>
                        <p className="text-xs text-[#64748B]">
                          {c.homeroom_teacher || 'Prof. principal non renseigné'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#42556E]">
                        <p>{estMap.get(c.establishment_id)?.name ?? '—'}</p>
                        <p className="text-xs text-[#64748B] font-mono tabular-nums">
                          {yearMap.get(c.academic_year_id)?.label ?? '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#42556E]">
                        {c.level} · {c.series}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F1E33]">
                        {c.girls_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F1E33]">
                        {c.boys_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0B1F3A] font-medium">
                        <p>{total} / {c.capacity}</p>
                        <p className="text-[11px] font-normal text-[#64748B]">
                          {c.capacity > 0 ? `${Math.round((total / c.capacity) * 100)} %` : '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                            aria-label={`Modifier ${c.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            aria-label={`Supprimer ${c.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      {/* Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingId ? 'Modifier la classe' : 'Nouvelle classe'}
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
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Établissement *</label>
                <select
                  value={form.establishment_id}
                  onChange={(e) => setForm({...form, establishment_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {establishments.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Année scolaire *</label>
                <select
                  value={form.academic_year_id}
                  onChange={(e) => setForm({...form, academic_year_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Nom de la classe *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({...form, name: e.target.value})}
                  placeholder="Ex. 3ème 2, Tle D1"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Niveau</label>
                <select
                  value={form.level}
                  onChange={(e) => handleLevelChange(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {CI_LEVEL_OPTIONS.map((l) => (
                    <option key={l.level} value={l.level}>
                      {l.level}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Série / Filière</label>
                <select
                  value={form.series}
                  onChange={(e) => setForm({...form, series: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {currentLevelSeries.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Cycle</label>
                <select
                  value={form.cycle}
                  onChange={(e) => setForm({...form, cycle: e.target.value as SchoolCycle})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {SCHOOL_CYCLES.map((cy) => (
                    <option key={cy} value={cy}>
                      {cy}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Filles</label>
                  <input
                    type="number"
                    min={0}
                    value={form.girls_count}
                    onChange={(e) => setForm({...form, girls_count: Number(e.target.value) || 0})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Garçons</label>
                  <input
                    type="number"
                    min={0}
                    value={form.boys_count}
                    onChange={(e) => setForm({...form, boys_count: Number(e.target.value) || 0})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Capacité</label>
                  <input
                    type="number"
                    min={0}
                    value={form.capacity}
                    onChange={(e) => setForm({...form, capacity: Number(e.target.value) || 0})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-[#0B1F3A]">Professeur principal</label>
                <input
                  type="text"
                  value={form.homeroom_teacher}
                  onChange={(e) => setForm({...form, homeroom_teacher: e.target.value})}
                  placeholder="Nom et prénoms"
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
        title="Supprimer cette classe ?"
        description={`La classe « ${deleteTarget?.name ?? ''} » sera marquée comme supprimée (conservation locale en file de synchronisation).`}
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
