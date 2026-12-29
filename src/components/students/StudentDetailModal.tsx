import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {Lock, MessageSquarePlus, Plus, Trash2, Unlock, X} from 'lucide-react';
import {
  localDb,
  saveGuardian,
  saveSchoolResult,
  saveStudent,
  saveStudentProject,
  softDeleteGuardian,
  softDeleteSchoolResult,
  softDeleteStudentProject,
} from '../../db/localDb';
import {analyzeStudentResults} from '../../lib/ciOrientationCatalog';
import {decryptConfidentialText, encryptConfidentialText} from '../../lib/crypto';
import {formatDateFr} from '../../lib/format';
import type {
  AcademicYear,
  Establishment,
  Guardian,
  Interview,
  ProjectStatus,
  SchoolClass,
  Student,
  StudentEnrollmentStatus,
  StudentGender,
} from '../../types/domain';

interface StudentDetailModalProps {
  student: Student | null;
  ownerId: string;
  establishments: Establishment[];
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  interviews: Interview[];
  confidentialKey: CryptoKey | null;
  onRequestUnlock: () => void;
  onNewInterviewForStudent: (student: Student) => void;
  onOpenOrientation?: () => void;
  onClose: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type DetailTab = 'info' | 'guardians' | 'results' | 'projects' | 'interviews' | 'orientation';

const ENROLLMENT_STATUSES: StudentEnrollmentStatus[] = [
  'Actif',
  'Transféré',
  'Réorienté',
  'Abandon',
  'Diplômé',
];
const PROJECT_STATUSES: ProjectStatus[] = [
  'En exploration',
  'En consolidation',
  'Validé',
  'Révisé',
];

export function StudentDetailModal({
  student,
  ownerId,
  establishments,
  academicYears,
  classes,
  interviews,
  confidentialKey,
  onRequestUnlock,
  onNewInterviewForStudent,
  onOpenOrientation,
  onClose,
  onToast,
}: StudentDetailModalProps) {
  const [tab, setTab] = useState<DetailTab>('info');

  // État édition fiche principale
  const [edit, setEdit] = useState({
    matricule: '',
    last_name: '',
    first_name: '',
    gender: 'F' as StudentGender,
    birth_date: '',
    birth_place: '',
    nationality: 'Ivoirienne',
    establishment_id: '',
    academic_year_id: '',
    class_id: '',
    enrollment_status: 'Actif' as StudentEnrollmentStatus,
    repeating_grade: false,
    scholarship_holder: false,
    general_notes: '',
    health_accessibility_notes: '',
  });
  const [healthLocked, setHealthLocked] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);

  // Responsable form
  const [guardianForm, setGuardianForm] = useState({
    full_name: '',
    relationship: 'Parent',
    phone: '',
    secondary_phone: '',
    email: '',
    profession: '',
    address: '',
    is_primary: true,
  });

  // Résultat form
  const [resultForm, setResultForm] = useState({
    academic_year_id: academicYears[0]?.id ?? '',
    period_label: 'Trimestre 1',
    subject: 'Moyenne générale',
    score: '',
    general_average: '',
    rank_in_class: '',
    appreciation: '',
    council_observation: '',
  });

  // Projet form
  const [projectForm, setProjectForm] = useState({
    title: '',
    target_sector: '',
    target_occupation: '',
    target_training: '',
    motivations: '',
    strengths: '',
    constraints: '',
    status: 'En exploration' as ProjectStatus,
  });

  useEffect(() => {
    if (!student) return;
    setEdit({
      matricule: student.matricule,
      last_name: student.last_name,
      first_name: student.first_name,
      gender: student.gender,
      birth_date: student.birth_date,
      birth_place: student.birth_place,
      nationality: student.nationality,
      establishment_id: student.establishment_id,
      academic_year_id: student.academic_year_id ?? '',
      class_id: student.class_id ?? '',
      enrollment_status: student.enrollment_status,
      repeating_grade: student.repeating_grade,
      scholarship_holder: student.scholarship_holder,
      general_notes: student.general_notes,
      health_accessibility_notes: '',
    });

    if (student.health_accessibility_notes) {
      void decryptConfidentialText(student.health_accessibility_notes, confidentialKey).then(
        (res) => {
          setHealthLocked(res.locked);
          setEdit((prev) => ({...prev, health_accessibility_notes: res.text}));
        }
      );
    } else {
      setHealthLocked(false);
    }
  }, [student, confidentialKey]);

  const studentId = student?.id ?? '';

  const guardians = useLiveQuery(
    async () =>
      studentId
        ? localDb.guardians
            .where('student_id')
            .equals(studentId)
            .and((g) => g.owner_id === ownerId && !g.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const results = useLiveQuery(
    async () =>
      studentId
        ? localDb.school_results
            .where('student_id')
            .equals(studentId)
            .and((r) => r.owner_id === ownerId && !r.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const projects = useLiveQuery(
    async () =>
      studentId
        ? localDb.student_projects
            .where('student_id')
            .equals(studentId)
            .and((p) => p.owner_id === ownerId && !p.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const studentChoices = useLiveQuery(
    async () =>
      studentId
        ? localDb.orientation_choices
            .where('student_id')
            .equals(studentId)
            .and((c) => c.owner_id === ownerId && !c.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const studentDecisions = useLiveQuery(
    async () =>
      studentId
        ? localDb.orientation_decisions
            .where('student_id')
            .equals(studentId)
            .and((d) => d.owner_id === ownerId && !d.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const studentAssignments = useLiveQuery(
    async () =>
      studentId
        ? localDb.assignments
            .where('student_id')
            .equals(studentId)
            .and((a) => a.owner_id === ownerId && !a.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const studentReorientations = useLiveQuery(
    async () =>
      studentId
        ? localDb.reorientations
            .where('student_id')
            .equals(studentId)
            .and((r) => r.owner_id === ownerId && !r.deleted_at)
            .toArray()
        : [],
    [studentId, ownerId],
    []
  );

  const studentInterviews = useMemo(
    () =>
      interviews
        .filter((iv) => iv.student_id === studentId)
        .sort((a, b) => b.interview_date.localeCompare(a.interview_date)),
    [interviews, studentId]
  );

  const academicAnalysis = useMemo(() => analyzeStudentResults(results), [results]);

  const chartData = useMemo(() => {
    return results
      .filter((r) => r.general_average !== null || r.score !== null)
      .map((r) => ({
        periode: `${r.period_label}${r.subject && r.subject !== 'Moyenne générale' ? ` (${r.subject})` : ''}`,
        moyenne: r.general_average ?? r.score ?? 0,
      }));
  }, [results]);

  const sortedChoices = useMemo(
    () => [...studentChoices].sort((a, b) => a.choice_rank - b.choice_rank),
    [studentChoices]
  );

  const recommendationsAndProposals = useMemo(
    () =>
      studentDecisions
        .filter((d) => d.decision_stage !== 'Décision officielle')
        .sort((a, b) => b.decision_date.localeCompare(a.decision_date)),
    [studentDecisions]
  );

  const officialDecisions = useMemo(
    () =>
      studentDecisions
        .filter((d) => d.decision_stage === 'Décision officielle')
        .sort((a, b) => b.decision_date.localeCompare(a.decision_date)),
    [studentDecisions]
  );

  const orientationCount =
    studentChoices.length +
    studentDecisions.length +
    studentAssignments.length +
    studentReorientations.length;

  if (!student) return null;

  const yearMap = new Map(academicYears.map((y) => [y.id, y.label]));
  const availableClasses = classes.filter(
    (c) =>
      c.establishment_id === edit.establishment_id &&
      (!edit.academic_year_id || c.academic_year_id === edit.academic_year_id)
  );

  const handleSaveStudentInfo = async (e: FormEvent) => {
    e.preventDefault();
    setSavingStudent(true);
    try {
      let nextHealth = student.health_accessibility_notes;
      if (!healthLocked && confidentialKey) {
        nextHealth = await encryptConfidentialText(
          edit.health_accessibility_notes,
          confidentialKey
        );
      } else if (!healthLocked && edit.health_accessibility_notes.trim() && !confidentialKey) {
        onToast('Déverrouillez l’accès confidentiel pour enregistrer des notes de santé chiffrées.', 'error');
        setSavingStudent(false);
        return;
      }

      await saveStudent(
        ownerId,
        {
          establishment_id: edit.establishment_id,
          academic_year_id: edit.academic_year_id || null,
          class_id: edit.class_id || null,
          matricule: edit.matricule,
          last_name: edit.last_name,
          first_name: edit.first_name,
          gender: edit.gender,
          birth_date: edit.birth_date,
          birth_place: edit.birth_place,
          nationality: edit.nationality,
          enrollment_status: edit.enrollment_status,
          repeating_grade: edit.repeating_grade,
          scholarship_holder: edit.scholarship_holder,
          general_notes: edit.general_notes,
          health_accessibility_notes: nextHealth,
        },
        student.id
      );
      onToast('Fiche élève mise à jour.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de mise à jour.', 'error');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleAddGuardian = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveGuardian(ownerId, {
        student_id: student.id,
        ...guardianForm,
      });
      setGuardianForm({
        full_name: '',
        relationship: 'Parent',
        phone: '',
        secondary_phone: '',
        email: '',
        profession: '',
        address: '',
        is_primary: guardians.length === 0,
      });
      onToast('Responsable légal enregistré.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur responsable.', 'error');
    }
  };

  const handleAddResult = async (e: FormEvent) => {
    e.preventDefault();
    const targetYear = resultForm.academic_year_id || academicYears[0]?.id;
    if (!targetYear) {
      onToast('Configurez d’abord une année scolaire.', 'error');
      return;
    }
    try {
      await saveSchoolResult(ownerId, {
        student_id: student.id,
        academic_year_id: targetYear,
        period_label: resultForm.period_label,
        subject: resultForm.subject,
        score: resultForm.score ? Number(resultForm.score) : null,
        general_average: resultForm.general_average ? Number(resultForm.general_average) : null,
        rank_in_class: resultForm.rank_in_class ? Number(resultForm.rank_in_class) : null,
        appreciation: resultForm.appreciation,
        council_observation: resultForm.council_observation,
      });
      setResultForm((prev) => ({
        ...prev,
        score: '',
        general_average: '',
        rank_in_class: '',
        appreciation: '',
        council_observation: '',
      }));
      onToast('Résultat scolaire ajouté.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur résultat.', 'error');
    }
  };

  const handleAddProject = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveStudentProject(ownerId, {
        student_id: student.id,
        ...projectForm,
      });
      setProjectForm({
        title: '',
        target_sector: '',
        target_occupation: '',
        target_training: '',
        motivations: '',
        strengths: '',
        constraints: '',
        status: 'En exploration',
      });
      onToast('Projet personnel/professionnel enregistré.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur projet.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-3 sm:p-5" role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#E8EEF6] px-6 py-4">
          <div>
            <p className="text-xs font-mono text-[#526580]">
              Matricule {student.matricule} · {student.gender === 'F' ? 'Fille' : 'Garçon'} · {student.enrollment_status}
            </p>
            <h2 className="mt-0.5 font-display text-xl font-semibold text-[#0B1F3A]">
              {student.last_name} {student.first_name}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNewInterviewForStudent(student)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Nouvel entretien
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8]"
              aria-label="Fermer la fiche"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Onglets */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#E8EEF6] bg-[#F8FAFC] px-4 py-1.5">
          {(
            [
              {id: 'info', label: 'Identification & parcours'},
              {id: 'guardians', label: `Responsables (${guardians.length})`},
              {id: 'results', label: `Résultats (${results.length})`},
              {id: 'projects', label: `Projets (${projects.length})`},
              {id: 'interviews', label: `Entretiens (${studentInterviews.length})`},
              {id: 'orientation', label: `Orientation (${orientationCount})`},
            ] as {id: DetailTab; label: string}[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === t.id
                  ? 'bg-white text-[#0B1F3A] border border-[#DCE3EE]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'info' && (
            <form onSubmit={handleSaveStudentInfo} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Matricule *</label>
                <input
                  type="text"
                  required
                  value={edit.matricule}
                  onChange={(e) => setEdit({...edit, matricule: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Sexe</label>
                <select
                  value={edit.gender}
                  onChange={(e) => setEdit({...edit, gender: e.target.value as StudentGender})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="F">Fille (F)</option>
                  <option value="M">Garçon (M)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Nom *</label>
                <input
                  type="text"
                  required
                  value={edit.last_name}
                  onChange={(e) => setEdit({...edit, last_name: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Prénoms *</label>
                <input
                  type="text"
                  required
                  value={edit.first_name}
                  onChange={(e) => setEdit({...edit, first_name: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date de naissance</label>
                <input
                  type="date"
                  value={edit.birth_date}
                  onChange={(e) => setEdit({...edit, birth_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Lieu de naissance</label>
                <input
                  type="text"
                  value={edit.birth_place}
                  onChange={(e) => setEdit({...edit, birth_place: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Établissement *</label>
                <select
                  value={edit.establishment_id}
                  onChange={(e) => setEdit({...edit, establishment_id: e.target.value, class_id: ''})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {establishments.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire</label>
                <select
                  value={edit.academic_year_id}
                  onChange={(e) => setEdit({...edit, academic_year_id: e.target.value, class_id: ''})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="">Non assignée</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Classe</label>
                <select
                  value={edit.class_id}
                  onChange={(e) => setEdit({...edit, class_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="">Non affecté</option>
                  {availableClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut scolaire</label>
                <select
                  value={edit.enrollment_status}
                  onChange={(e) => setEdit({...edit, enrollment_status: e.target.value as StudentEnrollmentStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                >
                  {ENROLLMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Nationalité</label>
                <input
                  type="text"
                  value={edit.nationality}
                  onChange={(e) => setEdit({...edit, nationality: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-6 pt-5 text-sm text-[#0F1E33]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={edit.repeating_grade}
                    onChange={(e) => setEdit({...edit, repeating_grade: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Redoublant
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={edit.scholarship_holder}
                    onChange={(e) => setEdit({...edit, scholarship_holder: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Boursier
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Notes de parcours (générales)</label>
                <textarea
                  rows={2}
                  value={edit.general_notes}
                  onChange={(e) => setEdit({...edit, general_notes: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {/* Section confidentielle protégée */}
              <div className="sm:col-span-2 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                    {confidentialKey ? <Unlock className="h-3.5 w-3.5 text-[#16A34A]" /> : <Lock className="h-3.5 w-3.5 text-[#B45309]" />}
                    <span>Santé / accessibilité (données confidentielles chiffrées AES-GCM)</span>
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
                {healthLocked || !confidentialKey ? (
                  <p className="mt-2 text-xs text-[#64748B]">
                    {student.health_accessibility_notes
                      ? 'Contenu chiffré et masqué. Déverrouillez avec votre code confidentiel pour le consulter ou le modifier.'
                      : 'Déverrouillez l’accès confidentiel pour saisir une note sensible chiffrée.'}
                  </p>
                ) : (
                  <textarea
                    rows={2}
                    value={edit.health_accessibility_notes}
                    onChange={(e) => setEdit({...edit, health_accessibility_notes: e.target.value})}
                    placeholder="Aménagements d’examen, besoins spécifiques..."
                    className="mt-2 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                )}
              </div>

              <div className="sm:col-span-2 flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
                >
                  {savingStudent ? 'Sauvegarde...' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          )}

          {tab === 'guardians' && (
            <div className="space-y-6">
              <form onSubmit={handleAddGuardian} className="grid grid-cols-1 gap-3 rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-4 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Nom complet *"
                  value={guardianForm.full_name}
                  onChange={(e) => setGuardianForm({...guardianForm, full_name: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Lien (Père, Mère, Tuteur...)"
                  value={guardianForm.relationship}
                  onChange={(e) => setGuardianForm({...guardianForm, relationship: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="tel"
                  placeholder="Téléphone"
                  value={guardianForm.phone}
                  onChange={(e) => setGuardianForm({...guardianForm, phone: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Profession"
                  value={guardianForm.profession}
                  onChange={(e) => setGuardianForm({...guardianForm, profession: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="E-mail"
                  value={guardianForm.email}
                  onChange={(e) => setGuardianForm({...guardianForm, email: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter
                </button>
              </form>

              <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                {guardians.length === 0 ? (
                  <p className="p-6 text-sm text-[#64748B]">Aucun responsable légal enregistré.</p>
                ) : (
                  guardians.map((g: Guardian) => (
                    <div key={g.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                      <div>
                        <p className="font-medium text-[#0B1F3A]">
                          {g.full_name}
                          {g.is_primary ? ' · Contact principal' : ''}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {g.relationship} · {g.phone || 'Sans téléphone'}
                          {g.profession ? ` · ${g.profession}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void softDeleteGuardian(ownerId, g.id)}
                        className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        aria-label={`Supprimer ${g.full_name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'results' && (
            <div className="space-y-6">
              <form onSubmit={handleAddResult} className="grid grid-cols-1 gap-3 rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-4 sm:grid-cols-4">
                <select
                  value={resultForm.academic_year_id}
                  onChange={(e) => setResultForm({...resultForm, academic_year_id: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
                <select
                  value={resultForm.period_label}
                  onChange={(e) => setResultForm({...resultForm, period_label: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  <option>Trimestre 1</option>
                  <option>Trimestre 2</option>
                  <option>Trimestre 3</option>
                  <option>Semestre 1</option>
                  <option>Semestre 2</option>
                  <option>Annuel / Examen</option>
                </select>
                <input
                  type="text"
                  placeholder="Matière / Moyenne générale"
                  value={resultForm.subject}
                  onChange={(e) => setResultForm({...resultForm, subject: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={20}
                  placeholder="Moyenne (/20)"
                  value={resultForm.general_average}
                  onChange={(e) => setResultForm({...resultForm, general_average: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Rang"
                  value={resultForm.rank_in_class}
                  onChange={(e) => setResultForm({...resultForm, rank_in_class: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-mono"
                />
                <input
                  type="text"
                  placeholder="Appréciation"
                  value={resultForm.appreciation}
                  onChange={(e) => setResultForm({...resultForm, appreciation: e.target.value})}
                  className="sm:col-span-2 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter
                </button>
              </form>

              {chartData.length >= 2 && (
                <div className="rounded-md border border-[#DCE3EE] bg-white p-4">
                  <h3 className="text-xs font-semibold text-[#0B1F3A]">Évolution des moyennes (/20)</h3>
                  <div className="mt-3 h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="periode" tick={{fill: '#526580', fontSize: 11}} />
                        <YAxis domain={[0, 20]} tick={{fill: '#526580', fontSize: 11}} />
                        <Tooltip />
                        <Line type="monotone" dataKey="moyenne" stroke="#1D4ED8" strokeWidth={2} dot={{r: 4}} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                {results.length === 0 ? (
                  <p className="p-6 text-sm text-[#64748B]">Aucun résultat scolaire saisi.</p>
                ) : (
                  results.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                      <div>
                        <p className="font-medium text-[#0B1F3A]">
                          {r.period_label} · {r.subject || 'Moyenne générale'} ·{' '}
                          <span className="font-mono tabular-nums">
                            {yearMap.get(r.academic_year_id) ?? ''}
                          </span>
                        </p>
                        <p className="text-xs text-[#64748B] tabular-nums">
                          {r.general_average !== null ? `${r.general_average}/20` : r.score !== null ? `${r.score}/20` : '—'}
                          {r.rank_in_class ? ` · Rang ${r.rank_in_class}` : ''}
                          {r.appreciation ? ` · ${r.appreciation}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void softDeleteSchoolResult(ownerId, r.id)}
                        className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        aria-label="Supprimer ce résultat"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'projects' && (
            <div className="space-y-6">
              <form onSubmit={handleAddProject} className="grid grid-cols-1 gap-3 rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-4 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="Titre du projet *"
                  value={projectForm.title}
                  onChange={(e) => setProjectForm({...projectForm, title: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <select
                  value={projectForm.status}
                  onChange={(e) => setProjectForm({...projectForm, status: e.target.value as ProjectStatus})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Secteur visé (ex. Santé, Numérique, BTP)"
                  value={projectForm.target_sector}
                  onChange={(e) => setProjectForm({...projectForm, target_sector: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Métier visé"
                  value={projectForm.target_occupation}
                  onChange={(e) => setProjectForm({...projectForm, target_occupation: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Filière / Formation envisagée"
                  value={projectForm.target_training}
                  onChange={(e) => setProjectForm({...projectForm, target_training: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Motivations & points forts"
                  value={projectForm.motivations}
                  onChange={(e) => setProjectForm({...projectForm, motivations: e.target.value})}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                />
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
                  >
                    <Plus className="h-4 w-4" />
                    Ajouter le projet
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                {projects.length === 0 ? (
                  <p className="rounded-md border border-[#DCE3EE] bg-white p-6 text-sm text-[#64748B]">
                    Aucun projet personnel ou professionnel défini.
                  </p>
                ) : (
                  projects.map((p) => (
                    <div key={p.id} className="flex items-start justify-between gap-4 rounded-md border border-[#DCE3EE] bg-white p-4">
                      <div>
                        <p className="text-xs font-medium text-[#526580]">{p.status}</p>
                        <h4 className="mt-0.5 font-display text-sm font-semibold text-[#0B1F3A]">{p.title}</h4>
                        <p className="mt-1 text-xs text-[#42556E]">
                          {[p.target_sector, p.target_occupation, p.target_training].filter(Boolean).join(' · ') || 'Pistes à préciser'}
                        </p>
                        {p.motivations && (
                          <p className="mt-1 text-xs text-[#64748B]">{p.motivations}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void softDeleteStudentProject(ownerId, p.id)}
                        className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        aria-label="Supprimer ce projet"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'interviews' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNewInterviewForStudent(student)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF]"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  Planifier / enregistrer un entretien
                </button>
              </div>
              <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                {studentInterviews.length === 0 ? (
                  <p className="p-6 text-sm text-[#64748B]">Aucun entretien lié à cet élève.</p>
                ) : (
                  studentInterviews.map((iv) => (
                    <div key={iv.id} className="p-4">
                      <p className="text-xs text-[#526580] tabular-nums">
                        {formatDateFr(iv.interview_date)} · {iv.interview_type} · {iv.status}
                        {iv.is_confidential ? ' · Confidentiel' : ''}
                      </p>
                      <h4 className="mt-0.5 font-medium text-[#0B1F3A]">{iv.theme}</h4>
                      {iv.summary && <p className="mt-1 text-sm text-[#42556E]">{iv.summary}</p>}
                      {iv.recommendations && (
                        <p className="mt-1 text-xs text-[#526580]">
                          Recommandations : {iv.recommendations}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'orientation' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#0B1F3A]">
                    Synthèse indicative des résultats scolaires (aide à la décision)
                  </p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#1E3A8A] tabular-nums">
                    <span>
                      Moyenne générale :{' '}
                      <strong className="font-mono">
                        {academicAnalysis.overallAverage !== null
                          ? `${academicAnalysis.overallAverage}/20`
                          : '—'}
                      </strong>
                    </span>
                    <span>
                      Dernière :{' '}
                      <strong className="font-mono">
                        {academicAnalysis.latestAverage !== null
                          ? `${academicAnalysis.latestAverage}/20`
                          : '—'}
                      </strong>
                    </span>
                    <span>Tendance : <strong>{academicAnalysis.trendLabel}</strong></span>
                    {academicAnalysis.bestSubject && (
                      <span>Point fort : <strong>{academicAnalysis.bestSubject}</strong></span>
                    )}
                    {academicAnalysis.weakSubject && (
                      <span>À consolider : <strong>{academicAnalysis.weakSubject}</strong></span>
                    )}
                  </div>
                  {academicAnalysis.suggestedTracks.length > 0 && (
                    <p className="text-xs text-[#1E3A8A]">
                      Pistes indicatives : {academicAnalysis.suggestedTracks.join(' · ')}
                    </p>
                  )}
                  <p className="text-[11px] text-[#3B5B9A]">
                    {academicAnalysis.vigilanceNote} Cette analyse automatique ne remplace jamais
                    l’avis du conseil de classe ni une décision officielle.
                  </p>
                </div>
                {onOpenOrientation && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOrientation();
                    }}
                    className="rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#112C52] whitespace-nowrap shrink-0"
                  >
                    Ouvrir Orientation
                  </button>
                )}
              </div>

              {/* 1. Vœux exprimés */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Vœux exprimés par l’élève et la famille ({sortedChoices.length})
                </h3>
                <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                  {sortedChoices.length === 0 ? (
                    <p className="p-4 text-xs text-[#64748B]">Aucun vœu d’orientation enregistré.</p>
                  ) : (
                    sortedChoices.map((c) => (
                      <div key={c.id} className="p-4 text-sm">
                        <p className="text-xs text-[#526580] tabular-nums">
                          Vœu n°{c.choice_rank} · {yearMap.get(c.academic_year_id) ?? ''} · {c.status}
                        </p>
                        <p className="mt-0.5 font-medium text-[#0B1F3A]">
                          {c.target_series_or_program} — {c.target_track}
                        </p>
                        {c.target_establishment_name && (
                          <p className="text-xs text-[#42556E]">Établissement souhaité : {c.target_establishment_name}</p>
                        )}
                        {c.family_opinion && (
                          <p className="mt-1 text-xs text-[#64748B]">Avis famille : {c.family_opinion}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* 2. Recommandations Inspecteur & Propositions Conseil */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Recommandations & propositions ({recommendationsAndProposals.length})
                </h3>
                <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                  {recommendationsAndProposals.length === 0 ? (
                    <p className="p-4 text-xs text-[#64748B]">
                      Aucune recommandation d’inspecteur ou proposition de conseil saisie.
                    </p>
                  ) : (
                    recommendationsAndProposals.map((d) => (
                      <div key={d.id} className="p-4 text-sm">
                        <p className="text-xs text-[#526580] tabular-nums">
                          {d.decision_stage} · {formatDateFr(d.decision_date)} · {d.decision_status}
                          {d.average_snapshot !== null ? ` · Moy. ${d.average_snapshot}/20` : ''}
                        </p>
                        <p className="mt-0.5 font-medium text-[#0B1F3A]">
                          {d.decision_type} — {d.proposed_series_or_program} ({d.proposed_track})
                        </p>
                        {d.rationale && <p className="mt-1 text-xs text-[#42556E]">{d.rationale}</p>}
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* 3. Décisions officielles */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Décisions officielles validées ({officialDecisions.length})
                </h3>
                <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#0B1F3A]/20 bg-white">
                  {officialDecisions.length === 0 ? (
                    <p className="p-4 text-xs text-[#64748B]">Aucune décision officielle enregistrée.</p>
                  ) : (
                    officialDecisions.map((d) => (
                      <div key={d.id} className="p-4 text-sm">
                        <p className="text-xs font-medium text-[#1D4ED8] tabular-nums">
                          Décision officielle · {formatDateFr(d.decision_date)} · Réf. PV {d.authority_reference || '—'}
                        </p>
                        <p className="mt-0.5 font-semibold text-[#0B1F3A]">
                          {d.decision_type} — {d.proposed_series_or_program} ({d.proposed_track})
                        </p>
                        <p className="text-xs text-[#526580]">
                          Statut : {d.decision_status}
                          {d.average_snapshot !== null ? ` · Moyenne retenue ${d.average_snapshot}/20` : ''}
                        </p>
                        {d.rationale && <p className="mt-1 text-xs text-[#42556E]">{d.rationale}</p>}
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* 4. Affectations */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Affectations ({studentAssignments.length})
                </h3>
                <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                  {studentAssignments.length === 0 ? (
                    <p className="p-4 text-xs text-[#64748B]">Aucune affectation enregistrée.</p>
                  ) : (
                    studentAssignments.map((a) => (
                      <div key={a.id} className="p-4 text-sm">
                        <p className="text-xs text-[#526580] tabular-nums">
                          {formatDateFr(a.assignment_date)} · {a.assignment_status} ·{' '}
                          {a.registration_confirmed ? 'Inscription confirmée' : 'Inscription en attente'}
                        </p>
                        <p className="mt-0.5 font-medium text-[#0B1F3A]">
                          {a.assigned_establishment} — {a.assigned_track_series}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {a.assigned_drena}
                          {a.assignment_reference ? ` · Réf. ${a.assignment_reference}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* 5. Demandes de réorientation */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Demandes de réorientation ({studentReorientations.length})
                </h3>
                <div className="divide-y divide-[#E8EEF6] rounded-md border border-[#DCE3EE] bg-white">
                  {studentReorientations.length === 0 ? (
                    <p className="p-4 text-xs text-[#64748B]">Aucune demande de réorientation.</p>
                  ) : (
                    studentReorientations.map((r) => (
                      <div key={r.id} className="p-4 text-sm">
                        <p className="text-xs text-[#526580] tabular-nums">
                          {formatDateFr(r.request_date)} · {r.status} · {r.reason_category}
                        </p>
                        <p className="mt-0.5 font-medium text-[#0B1F3A]">
                          {r.current_track_series} → {r.requested_track_series}
                        </p>
                        {r.justification && <p className="mt-1 text-xs text-[#42556E]">{r.justification}</p>}
                        {r.commission_feedback && (
                          <p className="mt-1 text-xs text-[#1E3A8A]">
                            Retour commission : {r.commission_feedback}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
