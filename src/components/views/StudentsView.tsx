import {useMemo, useState, type FormEvent} from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {saveStudent, softDeleteStudent} from '../../db/localDb';
import {exportRowsToCsv, formatNumberFr} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import {ExcelImportModal} from '../students/ExcelImportModal';
import {StudentDetailModal} from '../students/StudentDetailModal';
import type {
  AcademicYear,
  Establishment,
  Interview,
  SchoolClass,
  Student,
  StudentEnrollmentStatus,
  StudentGender,
} from '../../types/domain';

interface StudentsViewProps {
  ownerId: string;
  students: Student[];
  establishments: Establishment[];
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  interviews: Interview[];
  confidentialKey: CryptoKey | null;
  onRequestUnlock: () => void;
  onNewInterviewForStudent: (student: Student) => void;
  onOpenOrientation?: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const PAGE_SIZE = 12;
const ENROLLMENT_STATUSES: StudentEnrollmentStatus[] = [
  'Actif',
  'Transféré',
  'Réorienté',
  'Abandon',
  'Diplômé',
];

export function StudentsView({
  ownerId,
  students,
  establishments,
  academicYears,
  classes,
  interviews,
  confidentialKey,
  onRequestUnlock,
  onNewInterviewForStudent,
  onOpenOrientation,
  onToast,
}: StudentsViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0];
  const [search, setSearch] = useState('');
  const [filterEst, setFilterEst] = useState('all');
  const [filterClass, setFilterClass] = useState('all');
  const [filterGender, setFilterGender] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    matricule: '',
    last_name: '',
    first_name: '',
    gender: 'F' as StudentGender,
    birth_date: '',
    birth_place: '',
    nationality: 'Ivoirienne',
    establishment_id: establishments[0]?.id ?? '',
    academic_year_id: activeYear?.id ?? '',
    class_id: '',
    enrollment_status: 'Actif' as StudentEnrollmentStatus,
    repeating_grade: false,
    scholarship_holder: false,
    general_notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e])), [establishments]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (filterEst !== 'all' && s.establishment_id !== filterEst) return false;
      if (filterClass !== 'all' && s.class_id !== filterClass) return false;
      if (filterGender !== 'all' && s.gender !== filterGender) return false;
      if (filterStatus !== 'all' && s.enrollment_status !== filterStatus) return false;
      if (q) {
        const hay = `${s.matricule} ${s.last_name} ${s.first_name} ${s.birth_place}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, search, filterEst, filterClass, filterGender, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedStudent = selectedStudentId
    ? students.find((s) => s.id === selectedStudentId) ?? null
    : null;

  const canAdd = establishments.length > 0;

  const openCreate = () => {
    if (!canAdd) {
      onToast('Ajoutez d’abord au moins un établissement.', 'error');
      return;
    }
    setForm({
      matricule: '',
      last_name: '',
      first_name: '',
      gender: 'F',
      birth_date: '',
      birth_place: '',
      nationality: 'Ivoirienne',
      establishment_id: establishments[0].id,
      academic_year_id: activeYear?.id ?? '',
      class_id: '',
      enrollment_status: 'Actif',
      repeating_grade: false,
      scholarship_holder: false,
      general_notes: '',
    });
    setFormError(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const saved = await saveStudent(ownerId, {
        ...form,
        academic_year_id: form.academic_year_id || null,
        class_id: form.class_id || null,
        health_accessibility_notes: '',
      });
      setCreateOpen(false);
      onToast('Fiche élève créée localement.', 'success');
      setSelectedStudentId(saved.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'io-expert-eleves.csv',
      ['Matricule', 'Nom', 'Prénoms', 'Sexe', 'Date naissance', 'Lieu naissance', 'Nationalité', 'Établissement', 'Classe', 'Statut', 'Redoublant', 'Boursier'],
      filtered.map((s) => [
        s.matricule,
        s.last_name,
        s.first_name,
        s.gender,
        s.birth_date,
        s.birth_place,
        s.nationality,
        estMap.get(s.establishment_id)?.name ?? '',
        s.class_id ? classMap.get(s.class_id)?.name ?? '' : '',
        s.enrollment_status,
        s.repeating_grade ? 'Oui' : 'Non',
        s.scholarship_holder ? 'Oui' : 'Non',
      ])
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteStudent(ownerId, deleteTarget.id);
      if (selectedStudentId === deleteTarget.id) setSelectedStudentId(null);
      onToast('Dossier élève supprimé.', 'success');
      setDeleteTarget(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const createClasses = classes.filter(
    (c) =>
      c.establishment_id === form.establishment_id &&
      (!form.academic_year_id || c.academic_year_id === form.academic_year_id)
  );

  const girlsCount = students.filter((s) => s.gender === 'F').length;
  const boysCount = students.filter((s) => s.gender === 'M').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580] tabular-nums">
            Phase 2 · Module 3 · {formatNumberFr(students.length)} élève(s) · {girlsCount} F · {boysCount} G
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Gestion des élèves
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {students.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => (canAdd ? setImportOpen(true) : onToast('Ajoutez d’abord un établissement.', 'error'))}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Import Excel
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nouvel élève
          </button>
        </div>
      </div>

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
            placeholder="Rechercher par matricule, nom, prénom ou lieu..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          value={filterEst}
          onChange={(e) => {
            setFilterEst(e.target.value);
            setFilterClass('all');
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Tous établissements</option>
          {establishments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select
          value={filterClass}
          onChange={(e) => {
            setFilterClass(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Toutes classes</option>
          {classes
            .filter((c) => filterEst === 'all' || c.establishment_id === filterEst)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
        <select
          value={filterGender}
          onChange={(e) => {
            setFilterGender(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">F / G</option>
          <option value="F">Filles</option>
          <option value="M">Garçons</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Tous statuts</option>
          {ENROLLMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Tableau */}
      <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {pageItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-[#0B1F3A]">
              {students.length === 0 ? 'Aucun élève enregistré' : 'Aucun élève trouvé'}
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              {students.length === 0
                ? 'Créez une fiche individuelle ou importez directement votre liste depuis un fichier Excel (.xlsx / .csv).'
                : 'Modifiez vos filtres ou votre recherche.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Matricule · Élève</th>
                  <th className="px-4 py-3">Sexe</th>
                  <th className="px-4 py-3">Établissement · Classe</th>
                  <th className="px-4 py-3">Statut · Parcours</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {pageItems.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.id)}
                        className="text-left group"
                      >
                        <p className="font-medium text-[#0B1F3A] group-hover:text-[#1D4ED8] group-hover:underline">
                          {s.last_name} {s.first_name}
                        </p>
                        <p className="font-mono text-xs text-[#64748B]">{s.matricule}</p>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[#42556E]">{s.gender}</td>
                    <td className="px-4 py-3 text-[#42556E]">
                      <p>{estMap.get(s.establishment_id)?.name ?? '—'}</p>
                      <p className="text-xs text-[#64748B]">
                        {s.class_id ? classMap.get(s.class_id)?.name ?? '—' : 'Sans classe'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#526580]">
                      {s.enrollment_status}
                      {s.repeating_grade ? ' · Redoublant' : ''}
                      {s.scholarship_holder ? ' · Boursier' : ''}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedStudentId(s.id)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#1D4ED8]"
                          aria-label={`Ouvrir la fiche de ${s.last_name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label={`Supprimer ${s.last_name}`}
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

        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#E8EEF6] px-4 py-3 text-xs text-[#526580]">
            <span className="tabular-nums">
              Page {safePage} sur {totalPages} · {filtered.length} élève(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#CBD5E1] px-3 py-1 disabled:opacity-40"
              >
                Précédent
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-[#CBD5E1] px-3 py-1 disabled:opacity-40"
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal création rapide */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                Nouvelle fiche élève
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Matricule *</label>
                <input
                  type="text"
                  required
                  value={form.matricule}
                  onChange={(e) => setForm({...form, matricule: e.target.value})}
                  placeholder="Ex. 24001122A"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Sexe</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({...form, gender: e.target.value as StudentGender})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  <option value="F">Fille (F)</option>
                  <option value="M">Garçon (M)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Nom *</label>
                <input
                  type="text"
                  required
                  value={form.last_name}
                  onChange={(e) => setForm({...form, last_name: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Prénoms *</label>
                <input
                  type="text"
                  required
                  value={form.first_name}
                  onChange={(e) => setForm({...form, first_name: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Établissement *</label>
                <select
                  value={form.establishment_id}
                  onChange={(e) => setForm({...form, establishment_id: e.target.value, class_id: ''})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {establishments.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Classe</label>
                <select
                  value={form.class_id}
                  onChange={(e) => setForm({...form, class_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  <option value="">Non affecté</option>
                  {createClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Date de naissance</label>
                <input
                  type="date"
                  value={form.birth_date}
                  onChange={(e) => setForm({...form, birth_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#0B1F3A]">Lieu de naissance</label>
                <input
                  type="text"
                  value={form.birth_place}
                  onChange={(e) => setForm({...form, birth_place: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
                >
                  {saving ? 'Création...' : 'Créer la fiche'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ExcelImportModal
        open={importOpen}
        ownerId={ownerId}
        establishments={establishments}
        academicYears={academicYears}
        classes={classes}
        onClose={() => setImportOpen(false)}
        onImported={(msg) => onToast(msg, 'success')}
      />

      <StudentDetailModal
        student={selectedStudent}
        ownerId={ownerId}
        establishments={establishments}
        academicYears={academicYears}
        classes={classes}
        interviews={interviews}
        confidentialKey={confidentialKey}
        onRequestUnlock={onRequestUnlock}
        onNewInterviewForStudent={(st) => {
          setSelectedStudentId(null);
          onNewInterviewForStudent(st);
        }}
        onOpenOrientation={onOpenOrientation}
        onClose={() => setSelectedStudentId(null)}
        onToast={onToast}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce dossier élève ?"
        description="Le dossier sera marqué comme supprimé (tombstone de synchronisation). L'historique d'audit restera préservé sans données nominatives."
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
