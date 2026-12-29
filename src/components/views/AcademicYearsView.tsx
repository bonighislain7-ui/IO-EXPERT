import {useState, type FormEvent} from 'react';
import {Check, Pencil, Plus, Trash2, X} from 'lucide-react';
import {
  activateAcademicYear,
  saveAcademicYear,
  softDeleteAcademicYear,
} from '../../db/localDb';
import {formatDateFr, syncStatusLabel} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {AcademicYear, PeriodType} from '../../types/domain';

interface AcademicYearsViewProps {
  ownerId: string;
  academicYears: AcademicYear[];
  classCountsByYear: Map<string, number>;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

interface YearFormState {
  label: string;
  start_date: string;
  end_date: string;
  period_type: PeriodType;
  is_active: boolean;
  is_archived: boolean;
  notes: string;
}

const DEFAULT_FORM: YearFormState = {
  label: '2026-2027',
  start_date: '2026-09-07',
  end_date: '2027-07-02',
  period_type: 'trimestres',
  is_active: true,
  is_archived: false,
  notes: '',
};

export function AcademicYearsView({
  ownerId,
  academicYears,
  classCountsByYear,
  onToast,
}: AcademicYearsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<YearFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AcademicYear | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedYears = [...academicYears].sort((a, b) => b.label.localeCompare(a.label));

  const openCreate = () => {
    setEditingId(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (y: AcademicYear) => {
    setEditingId(y.id);
    setForm({
      label: y.label,
      start_date: y.start_date,
      end_date: y.end_date,
      period_type: y.period_type,
      is_active: y.is_active,
      is_archived: y.is_archived,
      notes: y.notes,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!/^\d{4}-\d{4}$/.test(form.label.trim())) {
      setFormError('Le libellé doit suivre le format AAAA-AAAA (ex. 2026-2027).');
      return;
    }
    if (form.end_date <= form.start_date) {
      setFormError('La date de fin doit être postérieure à la date de rentrée.');
      return;
    }

    setSaving(true);
    try {
      await saveAcademicYear(ownerId, form, editingId ?? undefined);
      setFormOpen(false);
      onToast(
        editingId
          ? 'Année scolaire mise à jour.'
          : 'Année scolaire ajoutée et mise en file de synchronisation.',
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async (year: AcademicYear) => {
    try {
      await activateAcademicYear(ownerId, year.id);
      onToast(`L’année ${year.label} est désormais active.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Activation impossible.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteAcademicYear(ownerId, deleteTarget.id);
      onToast(`Année scolaire ${deleteTarget.label} supprimée.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Phase 1 · Module 2 · {academicYears.length} année(s) scolaire(s)
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Années scolaires
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Nouvelle année scolaire
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {sortedYears.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-[#0B1F3A]">
              Aucune année scolaire configurée
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              Créez l’année scolaire en cours (ex. 2026-2027) avant d’ajouter vos classes.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
            >
              <Plus className="h-4 w-4" />
              Configurer l’année active
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E8EEF6]">
            {sortedYears.map((y) => (
              <div
                key={y.id}
                className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[#F8FAFC]"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-lg font-semibold text-[#0B1F3A] tabular-nums">
                      {y.label}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        y.is_active ? 'text-[#16A34A]' : y.is_archived ? 'text-[#64748B]' : 'text-[#526580]'
                      }`}
                    >
                      {y.is_active ? 'Année active' : y.is_archived ? 'Archivée' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                    Du {formatDateFr(y.start_date)} au {formatDateFr(y.end_date)} · Découpage en {y.period_type} · {classCountsByYear.get(y.id) ?? 0} classe(s) · {syncStatusLabel(y.sync_status)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!y.is_active && (
                    <button
                      type="button"
                      onClick={() => void handleActivate(y)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Activer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(y)}
                    className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                    aria-label={`Modifier ${y.label}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(y)}
                    className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                    aria-label={`Supprimer ${y.label}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingId ? 'Modifier l’année scolaire' : 'Nouvelle année scolaire'}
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
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Libellé (AAAA-AAAA) *</label>
                <input
                  type="text"
                  required
                  value={form.label}
                  onChange={(e) => setForm({...form, label: e.target.value})}
                  placeholder="2026-2027"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Date de rentrée *</label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm({...form, start_date: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B1F3A]">Date de fin *</label>
                  <input
                    type="date"
                    required
                    value={form.end_date}
                    onChange={(e) => setForm({...form, end_date: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Découpage pédagogique</label>
                <select
                  value={form.period_type}
                  onChange={(e) => setForm({...form, period_type: e.target.value as PeriodType})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="trimestres">Trimestres (3 périodes)</option>
                  <option value="semestres">Semestres (2 périodes)</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-6 pt-1 text-sm text-[#0F1E33]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({...form, is_active: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                  />
                  Définir comme année active
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_archived}
                    onChange={(e) => setForm({...form, is_archived: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8]"
                  />
                  Archivée
                </label>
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
        open={Boolean(deleteTarget)}
        title="Supprimer cette année scolaire ?"
        description={`L'année scolaire « ${deleteTarget?.label ?? ''} » sera supprimée si aucune classe n'y est rattachée.`}
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
