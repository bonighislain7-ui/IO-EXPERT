import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  CheckCircle2,
  Download,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  localDb,
  saveInterview,
  saveInterviewFollowup,
  softDeleteInterview,
  softDeleteInterviewFollowup,
} from '../../db/localDb';
import {decryptConfidentialText, encryptConfidentialText} from '../../lib/crypto';
import {exportRowsToCsv, formatDateFr, formatDateTimeFr, formatNumberFr} from '../../lib/format';
import {AiDraftModal} from '../AiDraftModal';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AcademicYear,
  DocumentChunk,
  Establishment,
  Interview,
  InterviewFollowup,
  InterviewStatus,
  InterviewType,
  SchoolClass,
  Student,
} from '../../types/domain';

interface InterviewsViewProps {
  ownerId: string;
  interviews: Interview[];
  followups: InterviewFollowup[];
  establishments: Establishment[];
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  students: Student[];
  confidentialKey: CryptoKey | null;
  documentChunks: DocumentChunk[];
  geminiConfigured: boolean;
  prefillStudent: Student | null;
  onClearPrefillStudent: () => void;
  onRequestUnlock: () => void;
  onLockConfidential: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const INTERVIEW_TYPES: InterviewType[] = ['Individuel', 'Collectif', 'Parents', 'Téléphonique'];
const INTERVIEW_STATUSES: InterviewStatus[] = ['Planifié', 'Réalisé', 'Reporté', 'Annulé'];
const PAGE_SIZE = 10;

export function InterviewsView({
  ownerId,
  interviews,
  followups,
  establishments,
  academicYears,
  classes,
  students,
  confidentialKey,
  documentChunks,
  geminiConfigured,
  prefillStudent,
  onClearPrefillStudent,
  onRequestUnlock,
  onLockConfidential,
  onToast,
}: InterviewsViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0];
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEst, setFilterEst] = useState('all');
  const [filterFollowupOnly, setFilterFollowupOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Interview | null>(null);
  const [confLocked, setConfLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    establishment_id: establishments[0]?.id ?? '',
    academic_year_id: activeYear?.id ?? '',
    student_id: '',
    class_id: '',
    interview_type: 'Individuel' as InterviewType,
    interview_date: new Date().toISOString().slice(0, 16),
    duration_minutes: '45',
    theme: '',
    summary: '',
    recommendations: '',
    confidential_notes: '',
    is_confidential: true,
    follow_up_required: false,
    status: 'Réalisé' as InterviewStatus,
  });

  const [followupTarget, setFollowupTarget] = useState<Interview | null>(null);
  const [followupForm, setFollowupForm] = useState({
    followup_date: new Date().toISOString().slice(0, 10),
    action_taken: '',
    outcome: '',
    next_due_date: '',
    is_resolved: false,
  });

  const [deleteTarget, setDeleteTarget] = useState<Interview | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [aiMinutesOpen, setAiMinutesOpen] = useState(false);

  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e])), [establishments]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const followupCounts = useMemo(() => {
    const map = new Map<string, {total: number; open: number}>();
    for (const f of followups) {
      const cur = map.get(f.interview_id) ?? {total: 0, open: 0};
      cur.total += 1;
      if (!f.is_resolved) cur.open += 1;
      map.set(f.interview_id, cur);
    }
    return map;
  }, [followups]);

  // Ouverture automatique pré-remplie depuis une fiche élève
  useEffect(() => {
    if (!prefillStudent) return;
    setEditing(null);
    setConfLocked(false);
    setFormError(null);
    setForm({
      establishment_id: prefillStudent.establishment_id,
      academic_year_id: prefillStudent.academic_year_id ?? activeYear?.id ?? '',
      student_id: prefillStudent.id,
      class_id: prefillStudent.class_id ?? '',
      interview_type: 'Individuel',
      interview_date: new Date().toISOString().slice(0, 16),
      duration_minutes: '45',
      theme: '',
      summary: '',
      recommendations: '',
      confidential_notes: '',
      is_confidential: true,
      follow_up_required: false,
      status: 'Réalisé',
    });
    setFormOpen(true);
    onClearPrefillStudent();
  }, [prefillStudent, activeYear, onClearPrefillStudent]);

  // Si l'utilisateur déverrouille le coffre confidentiel pendant l'édition d'un entretien
  useEffect(() => {
    if (!formOpen || !editing) return;
    if (editing.confidential_notes) {
      void decryptConfidentialText(editing.confidential_notes, confidentialKey).then((res) => {
        setConfLocked(res.locked);
        setForm((prev) => ({...prev, confidential_notes: res.text}));
      });
    } else {
      setConfLocked(false);
    }
  }, [confidentialKey, editing, formOpen]);

  const activeFollowups = useLiveQuery(
    async () =>
      followupTarget
        ? localDb.interview_followups
            .where('interview_id')
            .equals(followupTarget.id)
            .and((f) => f.owner_id === ownerId && !f.deleted_at)
            .toArray()
        : [],
    [followupTarget?.id, ownerId],
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...interviews]
      .sort((a, b) => b.interview_date.localeCompare(a.interview_date))
      .filter((iv) => {
        if (filterType !== 'all' && iv.interview_type !== filterType) return false;
        if (filterStatus !== 'all' && iv.status !== filterStatus) return false;
        if (filterEst !== 'all' && iv.establishment_id !== filterEst) return false;
        if (filterFollowupOnly && !iv.follow_up_required) return false;
        if (q) {
          const st = iv.student_id ? studentMap.get(iv.student_id) : null;
          const cl = iv.class_id ? classMap.get(iv.class_id) : null;
          const hay = `${iv.theme} ${iv.summary} ${st ? `${st.last_name} ${st.first_name}` : ''} ${cl?.name ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [interviews, filterType, filterStatus, filterEst, filterFollowupOnly, search, studentMap, classMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const canCreate = establishments.length > 0 && academicYears.length > 0;

  const openCreate = () => {
    if (!canCreate) {
      onToast('Configurez d’abord une année scolaire et un établissement.', 'error');
      return;
    }
    setEditing(null);
    setConfLocked(false);
    setFormError(null);
    setForm({
      establishment_id: establishments[0].id,
      academic_year_id: activeYear?.id ?? academicYears[0].id,
      student_id: '',
      class_id: '',
      interview_type: 'Individuel',
      interview_date: new Date().toISOString().slice(0, 16),
      duration_minutes: '45',
      theme: '',
      summary: '',
      recommendations: '',
      confidential_notes: '',
      is_confidential: true,
      follow_up_required: false,
      status: 'Réalisé',
    });
    setFormOpen(true);
  };

  const openEdit = (iv: Interview) => {
    setEditing(iv);
    setFormError(null);
    setForm({
      establishment_id: iv.establishment_id,
      academic_year_id: iv.academic_year_id,
      student_id: iv.student_id ?? '',
      class_id: iv.class_id ?? '',
      interview_type: iv.interview_type,
      interview_date: iv.interview_date.slice(0, 16),
      duration_minutes: iv.duration_minutes ? String(iv.duration_minutes) : '',
      theme: iv.theme,
      summary: iv.summary,
      recommendations: iv.recommendations,
      confidential_notes: '',
      is_confidential: iv.is_confidential,
      follow_up_required: iv.follow_up_required,
      status: iv.status,
    });
    if (iv.confidential_notes) {
      void decryptConfidentialText(iv.confidential_notes, confidentialKey).then((res) => {
        setConfLocked(res.locked);
        setForm((prev) => ({...prev, confidential_notes: res.text}));
      });
    } else {
      setConfLocked(false);
    }
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      let encryptedNotes = editing?.confidential_notes ?? '';
      if (!confLocked && confidentialKey) {
        encryptedNotes = await encryptConfidentialText(form.confidential_notes, confidentialKey);
      } else if (!confLocked && form.confidential_notes.trim() && !confidentialKey) {
        setFormError('Déverrouillez l’accès confidentiel pour chiffrer et enregistrer les notes confidentielles.');
        setSaving(false);
        return;
      }

      await saveInterview(
        ownerId,
        {
          establishment_id: form.establishment_id,
          academic_year_id: form.academic_year_id,
          student_id: form.student_id || null,
          class_id: form.class_id || null,
          interview_type: form.interview_type,
          interview_date: new Date(form.interview_date).toISOString(),
          duration_minutes: form.duration_minutes ? Number(form.duration_minutes) : null,
          theme: form.theme,
          summary: form.summary,
          recommendations: form.recommendations,
          confidential_notes: encryptedNotes,
          is_confidential: form.is_confidential,
          follow_up_required: form.follow_up_required,
          status: form.status,
        },
        editing?.id
      );
      setFormOpen(false);
      onToast(editing ? 'Entretien mis à jour.' : 'Entretien enregistré localement.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddFollowup = async (e: FormEvent) => {
    e.preventDefault();
    if (!followupTarget) return;
    try {
      await saveInterviewFollowup(ownerId, {
        interview_id: followupTarget.id,
        ...followupForm,
      });
      setFollowupForm({
        followup_date: new Date().toISOString().slice(0, 10),
        action_taken: '',
        outcome: '',
        next_due_date: '',
        is_resolved: false,
      });
      onToast('Suivi d’entretien ajouté.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de suivi.', 'error');
    }
  };

  const handleToggleFollowupResolved = async (f: InterviewFollowup) => {
    await saveInterviewFollowup(
      ownerId,
      {
        interview_id: f.interview_id,
        followup_date: f.followup_date,
        action_taken: f.action_taken,
        outcome: f.outcome,
        next_due_date: f.next_due_date,
        is_resolved: !f.is_resolved,
      },
      f.id
    );
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'io-expert-entretiens-hors-notes-confidentielles.csv',
      ['Date', 'Type', 'Thème', 'Établissement', 'Statut', 'Durée (min)', 'Suivi requis', 'Compte rendu', 'Recommandations'],
      filtered.map((iv) => [
        formatDateTimeFr(iv.interview_date),
        iv.interview_type,
        iv.theme,
        estMap.get(iv.establishment_id)?.name ?? '',
        iv.status,
        iv.duration_minutes ?? '',
        iv.follow_up_required ? 'Oui' : 'Non',
        iv.summary,
        iv.recommendations,
      ])
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteInterview(ownerId, deleteTarget.id);
      onToast('Entretien supprimé.', 'success');
      setDeleteTarget(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Suppression impossible.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const estStudents = students.filter((s) => s.establishment_id === form.establishment_id);
  const estClasses = classes.filter(
    (c) =>
      c.establishment_id === form.establishment_id &&
      (!form.academic_year_id || c.academic_year_id === form.academic_year_id)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580] tabular-nums">
            Phase 2 · Module 4 · {formatNumberFr(interviews.length)} entretien(s)
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Entretiens et suivis confidentiels
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={confidentialKey ? onLockConfidential : onRequestUnlock}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
              confidentialKey
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
            }`}
          >
            {confidentialKey ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            {confidentialKey ? 'Notes déverrouillées · Verrouiller' : 'Déverrouiller notes confidentielles'}
          </button>
          {interviews.length > 0 && (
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
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nouvel entretien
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
            placeholder="Rechercher par thème, compte rendu, élève ou classe..."
            className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => {
            setFilterType(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Tous types</option>
          {INTERVIEW_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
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
          {INTERVIEW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filterEst}
          onChange={(e) => {
            setFilterEst(e.target.value);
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
        <label className="inline-flex items-center gap-2 text-xs text-[#42556E] whitespace-nowrap cursor-pointer">
          <input
            type="checkbox"
            checked={filterFollowupOnly}
            onChange={(e) => {
              setFilterFollowupOnly(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-[#CBD5E1]"
          />
          Suivi requis
        </label>
      </div>

      {/* Liste / Tableau */}
      <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {pageItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-[#0B1F3A]">
              {interviews.length === 0 ? 'Aucun entretien enregistré' : 'Aucun entretien trouvé'}
            </p>
            <p className="mt-1 text-sm text-[#64748B]">
              Enregistrez vos entretiens individuels, collectifs, avec les parents ou téléphoniques.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Date · Type</th>
                  <th className="px-4 py-3">Thème & public</th>
                  <th className="px-4 py-3">Établissement</th>
                  <th className="px-4 py-3">Statut · Confidentialité</th>
                  <th className="px-4 py-3 text-right">Suivis</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {pageItems.map((iv) => {
                  const st = iv.student_id ? studentMap.get(iv.student_id) : null;
                  const cl = iv.class_id ? classMap.get(iv.class_id) : null;
                  const fStats = followupCounts.get(iv.id) ?? {total: 0, open: 0};
                  return (
                    <tr key={iv.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs text-[#0B1F3A] tabular-nums">
                          {formatDateTimeFr(iv.interview_date)}
                        </p>
                        <p className="text-xs text-[#64748B]">{iv.interview_type}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{iv.theme}</p>
                        <p className="text-xs text-[#64748B]">
                          {st ? `${st.last_name} ${st.first_name}` : cl ? `Classe ${cl.name}` : 'Public général'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E]">
                        {estMap.get(iv.establishment_id)?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#526580]">
                        {iv.status}
                        {iv.confidential_notes ? ' · Notes chiffrées' : ''}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setFollowupTarget(iv)}
                          className="text-xs font-medium text-[#1D4ED8] hover:underline tabular-nums whitespace-nowrap"
                        >
                          {fStats.total} suivi(s){fStats.open > 0 ? ` (${fStats.open} ouvert)` : ''}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(iv)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                            aria-label="Modifier l'entretien"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(iv)}
                            className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            aria-label="Supprimer l'entretien"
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
              Page {safePage} sur {totalPages} · {filtered.length} entretien(s)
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

      {/* Modal création / modification d'entretien */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editing ? 'Modifier l’entretien' : 'Nouvel entretien'}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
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
                <label className="block text-xs font-medium text-[#0B1F3A]">Type d’entretien *</label>
                <select
                  value={form.interview_type}
                  onChange={(e) => setForm({...form, interview_type: e.target.value as InterviewType})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {INTERVIEW_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({...form, status: e.target.value as InterviewStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {INTERVIEW_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date & heure *</label>
                <input
                  type="datetime-local"
                  required
                  value={form.interview_date}
                  onChange={(e) => setForm({...form, interview_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Durée (minutes)</label>
                <input
                  type="number"
                  min={5}
                  value={form.duration_minutes}
                  onChange={(e) => setForm({...form, duration_minutes: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Établissement *</label>
                <select
                  value={form.establishment_id}
                  onChange={(e) => setForm({...form, establishment_id: e.target.value, student_id: '', class_id: ''})}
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
                <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                <select
                  value={form.academic_year_id}
                  onChange={(e) => setForm({...form, academic_year_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
              </div>

              {form.interview_type === 'Collectif' ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Classe concernée</label>
                  <select
                    value={form.class_id}
                    onChange={(e) => setForm({...form, class_id: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Séance inter-classes / non précisée</option>
                    {estClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.level})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Élève concerné (optionnel)</label>
                  <select
                    value={form.student_id}
                    onChange={(e) => setForm({...form, student_id: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Non rattaché à un élève spécifique</option>
                    {estStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.last_name} {s.first_name} ({s.matricule})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Thème / Objet *</label>
                <input
                  type="text"
                  required
                  value={form.theme}
                  onChange={(e) => setForm({...form, theme: e.target.value})}
                  placeholder="Ex. Choix de série en Seconde, remobilisation scolaire..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Compte rendu</label>
                  <button
                    type="button"
                    onClick={() => setAiMinutesOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:bg-[#DBEAFE]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Aide à la rédaction (anonymisée)
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={form.summary}
                  onChange={(e) => setForm({...form, summary: e.target.value})}
                  placeholder="Synthèse factuelle de l’échange..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Recommandations</label>
                <textarea
                  rows={2}
                  value={form.recommendations}
                  onChange={(e) => setForm({...form, recommendations: e.target.value})}
                  placeholder="Pistes d’orientation, actions conseillées aux parents ou à l’équipe pédagogique..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              {/* Zone confidentielle chiffrée AES-GCM */}
              <div className="sm:col-span-2 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                    {confidentialKey ? <Unlock className="h-3.5 w-3.5 text-[#16A34A]" /> : <Lock className="h-3.5 w-3.5 text-[#B45309]" />}
                    <span>Notes confidentielles (chiffrement AES-GCM 256-bit)</span>
                  </div>
                  {!confidentialKey && (
                    <button
                      type="button"
                      onClick={onRequestUnlock}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Déverrouiller
                    </button>
                  )}
                </div>
                {confLocked || !confidentialKey ? (
                  <p className="mt-2 text-xs text-[#64748B]">
                    {editing?.confidential_notes
                      ? 'Notes chiffrées et masquées. Saisissez votre code confidentiel pour les lire ou les modifier.'
                      : 'Déverrouillez l’accès confidentiel pour enregistrer des notes protégées. Exclues automatiquement des exports CSV.'}
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    value={form.confidential_notes}
                    onChange={(e) => setForm({...form, confidential_notes: e.target.value})}
                    placeholder="Observations confidentielles (stockées chiffrées dans IndexedDB)..."
                    className="mt-2 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  />
                )}
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-6 text-sm text-[#0F1E33]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.follow_up_required}
                    onChange={(e) => setForm({...form, follow_up_required: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Suivi ultérieur requis
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_confidential}
                    onChange={(e) => setForm({...form, is_confidential: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Marquer ce dossier comme confidentiel
                </label>
              </div>

              <div className="sm:col-span-2 flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
                >
                  {saving ? 'Sauvegarde...' : editing ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal suivis d'entretien */}
      {followupTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-start justify-between border-b border-[#E8EEF6] pb-4">
              <div>
                <p className="text-xs text-[#526580]">
                  {followupTarget.interview_type} · {formatDateFr(followupTarget.interview_date)}
                </p>
                <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                  Suivis : {followupTarget.theme}
                </h2>
              </div>
              <button type="button" onClick={() => setFollowupTarget(null)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddFollowup} className="mt-5 grid grid-cols-1 gap-3 rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date du suivi *</label>
                <input
                  type="date"
                  required
                  value={followupForm.followup_date}
                  onChange={(e) => setFollowupForm({...followupForm, followup_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Prochaine échéance</label>
                <input
                  type="date"
                  value={followupForm.next_due_date}
                  onChange={(e) => setFollowupForm({...followupForm, next_due_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  required
                  placeholder="Action menée *"
                  value={followupForm.action_taken}
                  onChange={(e) => setFollowupForm({...followupForm, action_taken: e.target.value})}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  placeholder="Résultat observé"
                  value={followupForm.outcome}
                  onChange={(e) => setFollowupForm({...followupForm, outcome: e.target.value})}
                  className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-[#42556E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={followupForm.is_resolved}
                    onChange={(e) => setFollowupForm({...followupForm, is_resolved: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Clôturer ce suivi (résolu)
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#112C52]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter le suivi
                </button>
              </div>
            </form>

            <div className="mt-5 divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE]">
              {activeFollowups.length === 0 ? (
                <p className="p-6 text-sm text-[#64748B]">Aucun suivi enregistré pour cet entretien.</p>
              ) : (
                activeFollowups
                  .sort((a, b) => b.followup_date.localeCompare(a.followup_date))
                  .map((f) => (
                    <div key={f.id} className="flex items-start justify-between gap-3 p-4 text-sm">
                      <div>
                        <p className="text-xs text-[#526580] tabular-nums">
                          {formatDateFr(f.followup_date)}
                          {f.next_due_date ? ` · Échéance : ${formatDateFr(f.next_due_date)}` : ''}
                          {' · '}
                          <span className={f.is_resolved ? 'text-[#16A34A] font-medium' : 'text-[#B45309] font-medium'}>
                            {f.is_resolved ? 'Résolu' : 'En cours'}
                          </span>
                        </p>
                        <p className="mt-1 font-medium text-[#0B1F3A]">{f.action_taken}</p>
                        {f.outcome && <p className="mt-0.5 text-xs text-[#42556E]">{f.outcome}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleFollowupResolved(f)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#F0FDF4] hover:text-[#16A34A]"
                          aria-label={f.is_resolved ? 'Rouvrir le suivi' : 'Marquer résolu'}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void softDeleteInterviewFollowup(ownerId, f.id)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Supprimer le suivi"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {aiMinutesOpen && (
        <AiDraftModal
          open
          title="Aide à la rédaction du compte rendu d’entretien"
          subtitle="Traitement anonymisé — aucune identité d’élève ni note confidentielle chiffrée n’est transmise"
          task="interview_minutes"
          defaultPrompt={`Mettre en forme de façon sobre, factuelle et professionnelle le compte rendu anonymisé d’un entretien de type « ${form.interview_type} » (durée : ${form.duration_minutes || 'non précisée'} min) portant sur le thème « ${form.theme || 'non précisé'} ».`}
          dataContext={[
            `Type d’entretien : ${form.interview_type}`,
            `Durée : ${form.duration_minutes || 'non précisée'} minutes`,
            `Thème général : ${form.theme || 'non précisé'}`,
            form.summary.trim() ? `Notes brutes (non confidentielles) :\n${form.summary.slice(0, 2500)}` : '',
            form.recommendations.trim()
              ? `Pistes de recommandations déjà saisies :\n${form.recommendations.slice(0, 1500)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')}
          chunks={documentChunks}
          geminiConfigured={geminiConfigured}
          applyLabel="Appliquer au compte rendu"
          onApply={(text) => {
            setForm((prev) => ({...prev, summary: text}));
            onToast('Compte rendu mis à jour. Relisez avant d’enregistrer.', 'success');
          }}
          onClose={() => setAiMinutesOpen(false)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cet entretien ?"
        description="L'entretien sera marqué comme supprimé (tombstone de synchronisation)."
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
