import {useMemo, useState, type FormEvent} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  saveAssignment,
  saveOrientationChoice,
  saveOrientationDecision,
  saveReorientation,
  softDeleteAssignment,
  softDeleteOrientationChoice,
  softDeleteOrientationDecision,
  softDeleteReorientation,
} from '../../db/localDb';
import {
  analyzeStudentResults,
  ORIENTATION_SERIES_EXAMPLES,
  ORIENTATION_TRACKS,
} from '../../lib/ciOrientationCatalog';
import {CI_DRENA_LIST} from '../../lib/ciReferentials';
import {exportRowsToCsv, formatDateFr, formatNumberFr} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AcademicYear,
  Assignment,
  AssignmentStatus,
  DecisionStage,
  Establishment,
  OrientationChoice,
  OrientationChoiceStatus,
  OrientationDecision,
  OrientationDecisionStatus,
  OrientationDecisionType,
  ReorientationReason,
  ReorientationRequest,
  ReorientationStatus,
  SchoolClass,
  SchoolResult,
  Student,
} from '../../types/domain';

interface OrientationViewProps {
  ownerId: string;
  academicYears: AcademicYear[];
  establishments: Establishment[];
  classes: SchoolClass[];
  students: Student[];
  schoolResults: SchoolResult[];
  choices: OrientationChoice[];
  decisions: OrientationDecision[];
  assignments: Assignment[];
  reorientations: ReorientationRequest[];
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type OrientationTab =
  | 'overview'
  | 'choices'
  | 'analysis'
  | 'decisions'
  | 'assignments'
  | 'reorientations';

const CHOICE_STATUSES: OrientationChoiceStatus[] = ['Soumis', 'Retenu', 'Non retenu', 'Modifié'];
const DECISION_STAGES: DecisionStage[] = [
  'Recommandation Inspecteur',
  'Proposition Conseil',
  'Décision officielle',
];
const DECISION_TYPES: OrientationDecisionType[] = [
  'Passage / Orientation',
  'Redoublement',
  'Réorientation',
  'Admission filière',
  'Refus / Recours',
];
const DECISION_STATUSES: OrientationDecisionStatus[] = ['En attente', 'Validée', 'Rejetée', 'En recours'];
const ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  'En attente',
  'Affecté',
  'Confirmé',
  'Refusé / Recours',
  'Reporté',
];
const REORIENTATION_REASONS: ReorientationReason[] = [
  'Difficultés académiques',
  'Changement de projet',
  'Santé / Social',
  'Éloignement géographique',
  'Autre',
];
const REORIENTATION_STATUSES: ReorientationStatus[] = [
  'En étude',
  'Approuvée',
  'Refusée',
  'Complément requis',
];

export function OrientationView({
  ownerId,
  academicYears,
  establishments,
  classes,
  students,
  schoolResults,
  choices,
  decisions,
  assignments,
  reorientations,
  onToast,
}: OrientationViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0];
  const defaultYearId = activeYear?.id ?? '';

  const [tab, setTab] = useState<OrientationTab>('overview');
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<'all' | DecisionStage>('all');

  // Modales CRUD
  const [choiceModalOpen, setChoiceModalOpen] = useState(false);
  const [editingChoiceId, setEditingChoiceId] = useState<string | null>(null);
  const [choiceForm, setChoiceForm] = useState({
    student_id: '',
    academic_year_id: defaultYearId,
    choice_rank: 1,
    target_track: ORIENTATION_TRACKS[0],
    target_series_or_program: '',
    target_establishment_name: '',
    student_motivation: '',
    family_opinion: '',
    status: 'Soumis' as OrientationChoiceStatus,
  });

  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [editingDecisionId, setEditingDecisionId] = useState<string | null>(null);
  const [decisionForm, setDecisionForm] = useState({
    student_id: '',
    academic_year_id: defaultYearId,
    decision_stage: 'Recommandation Inspecteur' as DecisionStage,
    proposed_track: ORIENTATION_TRACKS[0],
    proposed_series_or_program: '',
    decision_type: 'Passage / Orientation' as OrientationDecisionType,
    decision_status: 'En attente' as OrientationDecisionStatus,
    rationale: '',
    average_snapshot: '',
    authority_reference: '',
    decision_date: new Date().toISOString().slice(0, 10),
  });

  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [assignmentForm, setAssignmentForm] = useState({
    student_id: '',
    academic_year_id: defaultYearId,
    decision_id: '',
    assigned_establishment: '',
    assigned_drena: CI_DRENA_LIST[1] ?? 'DRENA Abidjan 1',
    assigned_track_series: '',
    assignment_status: 'Affecté' as AssignmentStatus,
    assignment_reference: '',
    assignment_date: new Date().toISOString().slice(0, 10),
    registration_confirmed: false,
    notes: '',
  });

  const [reorientationModalOpen, setReorientationModalOpen] = useState(false);
  const [editingReorientationId, setEditingReorientationId] = useState<string | null>(null);
  const [reorientationForm, setReorientationForm] = useState({
    student_id: '',
    academic_year_id: defaultYearId,
    current_track_series: '',
    requested_track_series: '',
    reason_category: 'Changement de projet' as ReorientationReason,
    justification: '',
    requested_by: 'Élève / Famille' as ReorientationRequest['requested_by'],
    request_date: new Date().toISOString().slice(0, 10),
    status: 'En étude' as ReorientationStatus,
    commission_feedback: '',
  });

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'choice' | 'decision' | 'assignment' | 'reorientation';
    id: string;
    label: string;
  } | null>(null);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.label])), [academicYears]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e.name])), [establishments]);

  const studentLabel = (id: string) => {
    const s = studentMap.get(id);
    return s ? `${s.last_name} ${s.first_name} (${s.matricule})` : 'Élève inconnu';
  };

  // Filtrage année
  const filteredChoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return choices
      .filter((c) => yearFilter === 'all' || c.academic_year_id === yearFilter)
      .filter((c) => {
        if (!q) return true;
        const st = studentLabel(c.student_id).toLowerCase();
        return (
          st.includes(q) ||
          c.target_series_or_program.toLowerCase().includes(q) ||
          c.target_track.toLowerCase().includes(q) ||
          c.target_establishment_name.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.choice_rank - b.choice_rank || b.updated_at.localeCompare(a.updated_at));
  }, [choices, yearFilter, search, studentMap]);

  const filteredDecisions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return decisions
      .filter((d) => yearFilter === 'all' || d.academic_year_id === yearFilter)
      .filter((d) => stageFilter === 'all' || d.decision_stage === stageFilter)
      .filter((d) => {
        if (!q) return true;
        return (
          studentLabel(d.student_id).toLowerCase().includes(q) ||
          d.proposed_series_or_program.toLowerCase().includes(q) ||
          d.authority_reference.toLowerCase().includes(q) ||
          d.rationale.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.decision_date.localeCompare(a.decision_date));
  }, [decisions, yearFilter, stageFilter, search, studentMap]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments
      .filter((a) => yearFilter === 'all' || a.academic_year_id === yearFilter)
      .filter((a) => {
        if (!q) return true;
        return (
          studentLabel(a.student_id).toLowerCase().includes(q) ||
          a.assigned_establishment.toLowerCase().includes(q) ||
          a.assigned_track_series.toLowerCase().includes(q) ||
          a.assignment_reference.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.assignment_date.localeCompare(a.assignment_date));
  }, [assignments, yearFilter, search, studentMap]);

  const filteredReorientations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reorientations
      .filter((r) => yearFilter === 'all' || r.academic_year_id === yearFilter)
      .filter((r) => {
        if (!q) return true;
        return (
          studentLabel(r.student_id).toLowerCase().includes(q) ||
          r.current_track_series.toLowerCase().includes(q) ||
          r.requested_track_series.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.request_date.localeCompare(a.request_date));
  }, [reorientations, yearFilter, search, studentMap]);

  // Statistiques automatiques réelles
  const stats = useMemo(() => {
    const scopedChoices = choices.filter((c) => yearFilter === 'all' || c.academic_year_id === yearFilter);
    const scopedDecisions = decisions.filter((d) => yearFilter === 'all' || d.academic_year_id === yearFilter);
    const scopedAssignments = assignments.filter((a) => yearFilter === 'all' || a.academic_year_id === yearFilter);
    const scopedReorientations = reorientations.filter((r) => yearFilter === 'all' || r.academic_year_id === yearFilter);

    const officialDecisions = scopedDecisions.filter((d) => d.decision_stage === 'Décision officielle');
    const recommendations = scopedDecisions.filter((d) => d.decision_stage !== 'Décision officielle');
    const confirmedAssignments = scopedAssignments.filter((a) => a.registration_confirmed || a.assignment_status === 'Confirmé');
    const pendingReorientations = scopedReorientations.filter((r) => r.status === 'En étude' || r.status === 'Complément requis');

    // Taux de concordance Vœu rang 1 vs Décision officielle
    const rank1ByStudent = new Map(
      scopedChoices
        .filter((c) => c.choice_rank === 1)
        .map((c) => [c.student_id, c.target_series_or_program.trim().toLowerCase()])
    );
    let matchedCount = 0;
    let comparedCount = 0;
    for (const d of officialDecisions) {
      const wish = rank1ByStudent.get(d.student_id);
      if (wish) {
        comparedCount++;
        const decided = d.proposed_series_or_program.trim().toLowerCase();
        if (decided.includes(wish) || wish.includes(decided)) matchedCount++;
      }
    }
    const satisfactionRate = comparedCount > 0 ? Math.round((matchedCount / comparedCount) * 100) : null;

    // Graphique comparatif Vœux (rang 1) vs Décisions officielles par filière/série
    const trackCountMap = new Map<string, {serie: string; voeux: number; decisions: number}>();
    for (const c of scopedChoices.filter((x) => x.choice_rank === 1)) {
      const key = c.target_series_or_program.trim() || 'Non précisée';
      const entry = trackCountMap.get(key) ?? {serie: key, voeux: 0, decisions: 0};
      entry.voeux++;
      trackCountMap.set(key, entry);
    }
    for (const d of officialDecisions) {
      const key = d.proposed_series_or_program.trim() || 'Non précisée';
      const entry = trackCountMap.get(key) ?? {serie: key, voeux: 0, decisions: 0};
      entry.decisions++;
      trackCountMap.set(key, entry);
    }
    const comparisonChart = Array.from(trackCountMap.values()).slice(0, 8);

    // Graphique par étape (Vœux, Recommandations, Propositions Conseil, Décisions officielles)
    const stageChart = [
      {etape: 'Vœux élèves', total: scopedChoices.length},
      {
        etape: 'Recom. IO',
        total: scopedDecisions.filter((d) => d.decision_stage === 'Recommandation Inspecteur').length,
      },
      {
        etape: 'Prop. Conseil',
        total: scopedDecisions.filter((d) => d.decision_stage === 'Proposition Conseil').length,
      },
      {etape: 'Décisions off.', total: officialDecisions.length},
      {etape: 'Affectations', total: scopedAssignments.length},
      {etape: 'Réorientations', total: scopedReorientations.length},
    ];

    return {
      totalChoices: scopedChoices.length,
      officialCount: officialDecisions.length,
      recommendationsCount: recommendations.length,
      totalAssignments: scopedAssignments.length,
      confirmedAssignments: confirmedAssignments.length,
      pendingReorientations: pendingReorientations.length,
      totalReorientations: scopedReorientations.length,
      satisfactionRate,
      matchedCount,
      comparedCount,
      comparisonChart,
      stageChart,
    };
  }, [choices, decisions, assignments, reorientations, yearFilter]);

  // Analyse automatique des résultats scolaires par élève
  const studentAnalyses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => !q || `${s.last_name} ${s.first_name} ${s.matricule}`.toLowerCase().includes(q))
      .map((student) => {
        const res = schoolResults.filter((r) => r.student_id === student.id);
        const analysis = analyzeStudentResults(res);
        const stChoices = choices.filter((c) => c.student_id === student.id).sort((a, b) => a.choice_rank - b.choice_rank);
        const cls = student.class_id ? classMap.get(student.class_id) : undefined;
        return {
          student,
          analysis,
          rank1Wish: stChoices.find((c) => c.choice_rank === 1) ?? null,
          className: cls ? `${cls.name} (${cls.level})` : 'Non affecté',
          establishmentName: estMap.get(student.establishment_id) ?? '',
        };
      })
      .sort((a, b) => (b.analysis.overallAverage ?? -1) - (a.analysis.overallAverage ?? -1));
  }, [students, schoolResults, choices, classMap, estMap, search]);

  const ensurePrerequisites = (): boolean => {
    if (students.length === 0) {
      onToast('Ajoutez d’abord des élèves dans le module Élèves.', 'error');
      return false;
    }
    if (academicYears.length === 0) {
      onToast('Créez d’abord une année scolaire active.', 'error');
      return false;
    }
    return true;
  };

  // Handlers modales
  const openNewChoice = () => {
    if (!ensurePrerequisites()) return;
    setEditingChoiceId(null);
    setChoiceForm({
      student_id: students[0].id,
      academic_year_id: defaultYearId,
      choice_rank: 1,
      target_track: ORIENTATION_TRACKS[0],
      target_series_or_program: '',
      target_establishment_name: '',
      student_motivation: '',
      family_opinion: '',
      status: 'Soumis',
    });
    setChoiceModalOpen(true);
  };

  const openEditChoice = (c: OrientationChoice) => {
    setEditingChoiceId(c.id);
    setChoiceForm({
      student_id: c.student_id,
      academic_year_id: c.academic_year_id,
      choice_rank: c.choice_rank,
      target_track: c.target_track,
      target_series_or_program: c.target_series_or_program,
      target_establishment_name: c.target_establishment_name,
      student_motivation: c.student_motivation,
      family_opinion: c.family_opinion,
      status: c.status,
    });
    setChoiceModalOpen(true);
  };

  const handleSaveChoice = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveOrientationChoice(ownerId, choiceForm, editingChoiceId ?? undefined);
      setChoiceModalOpen(false);
      onToast(editingChoiceId ? 'Vœu mis à jour.' : 'Vœu enregistré.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    }
  };

  const openNewDecision = (stage: DecisionStage = 'Recommandation Inspecteur', prefill?: {studentId?: string; series?: string; avg?: number | null; rationale?: string}) => {
    if (!ensurePrerequisites()) return;
    setEditingDecisionId(null);
    setDecisionForm({
      student_id: prefill?.studentId ?? students[0].id,
      academic_year_id: defaultYearId,
      decision_stage: stage,
      proposed_track: ORIENTATION_TRACKS[0],
      proposed_series_or_program: prefill?.series ?? '',
      decision_type: 'Passage / Orientation',
      decision_status: stage === 'Décision officielle' ? 'Validée' : 'En attente',
      rationale: prefill?.rationale ?? '',
      average_snapshot: prefill?.avg !== null && prefill?.avg !== undefined ? String(prefill.avg) : '',
      authority_reference: '',
      decision_date: new Date().toISOString().slice(0, 10),
    });
    setDecisionModalOpen(true);
  };

  const openEditDecision = (d: OrientationDecision) => {
    setEditingDecisionId(d.id);
    setDecisionForm({
      student_id: d.student_id,
      academic_year_id: d.academic_year_id,
      decision_stage: d.decision_stage,
      proposed_track: d.proposed_track,
      proposed_series_or_program: d.proposed_series_or_program,
      decision_type: d.decision_type,
      decision_status: d.decision_status,
      rationale: d.rationale,
      average_snapshot: d.average_snapshot !== null ? String(d.average_snapshot) : '',
      authority_reference: d.authority_reference,
      decision_date: d.decision_date,
    });
    setDecisionModalOpen(true);
  };

  const handleSaveDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (decisionForm.decision_stage === 'Décision officielle' && !decisionForm.authority_reference.trim()) {
      onToast('Renseignez la référence du PV ou de la décision officielle.', 'error');
      return;
    }
    try {
      await saveOrientationDecision(
        ownerId,
        {
          ...decisionForm,
          average_snapshot: decisionForm.average_snapshot ? Number(decisionForm.average_snapshot) : null,
        },
        editingDecisionId ?? undefined
      );
      setDecisionModalOpen(false);
      onToast(
        editingDecisionId
          ? 'Fiche mise à jour.'
          : `${decisionForm.decision_stage} enregistrée.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    }
  };

  const openNewAssignment = () => {
    if (!ensurePrerequisites()) return;
    setEditingAssignmentId(null);
    setAssignmentForm({
      student_id: students[0].id,
      academic_year_id: defaultYearId,
      decision_id: '',
      assigned_establishment: establishments[0]?.name ?? '',
      assigned_drena: establishments[0]?.drena ?? (CI_DRENA_LIST[1] ?? 'DRENA Abidjan 1'),
      assigned_track_series: '',
      assignment_status: 'Affecté',
      assignment_reference: '',
      assignment_date: new Date().toISOString().slice(0, 10),
      registration_confirmed: false,
      notes: '',
    });
    setAssignmentModalOpen(true);
  };

  const openEditAssignment = (a: Assignment) => {
    setEditingAssignmentId(a.id);
    setAssignmentForm({
      student_id: a.student_id,
      academic_year_id: a.academic_year_id,
      decision_id: a.decision_id ?? '',
      assigned_establishment: a.assigned_establishment,
      assigned_drena: a.assigned_drena,
      assigned_track_series: a.assigned_track_series,
      assignment_status: a.assignment_status,
      assignment_reference: a.assignment_reference,
      assignment_date: a.assignment_date,
      registration_confirmed: a.registration_confirmed,
      notes: a.notes,
    });
    setAssignmentModalOpen(true);
  };

  const handleSaveAssignment = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveAssignment(
        ownerId,
        {
          ...assignmentForm,
          decision_id: assignmentForm.decision_id || null,
        },
        editingAssignmentId ?? undefined
      );
      setAssignmentModalOpen(false);
      onToast(editingAssignmentId ? 'Affectation mise à jour.' : 'Affectation enregistrée.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’affectation.', 'error');
    }
  };

  const openNewReorientation = () => {
    if (!ensurePrerequisites()) return;
    setEditingReorientationId(null);
    setReorientationForm({
      student_id: students[0].id,
      academic_year_id: defaultYearId,
      current_track_series: '',
      requested_track_series: '',
      reason_category: 'Changement de projet',
      justification: '',
      requested_by: 'Élève / Famille',
      request_date: new Date().toISOString().slice(0, 10),
      status: 'En étude',
      commission_feedback: '',
    });
    setReorientationModalOpen(true);
  };

  const openEditReorientation = (r: ReorientationRequest) => {
    setEditingReorientationId(r.id);
    setReorientationForm({
      student_id: r.student_id,
      academic_year_id: r.academic_year_id,
      current_track_series: r.current_track_series,
      requested_track_series: r.requested_track_series,
      reason_category: r.reason_category,
      justification: r.justification,
      requested_by: r.requested_by,
      request_date: r.request_date,
      status: r.status,
      commission_feedback: r.commission_feedback,
    });
    setReorientationModalOpen(true);
  };

  const handleSaveReorientation = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveReorientation(ownerId, reorientationForm, editingReorientationId ?? undefined);
      setReorientationModalOpen(false);
      onToast(editingReorientationId ? 'Demande mise à jour.' : 'Demande de réorientation enregistrée.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de réorientation.', 'error');
    }
  };

  const confirmDeleteAction = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.kind === 'choice') await softDeleteOrientationChoice(ownerId, pendingDelete.id);
      if (pendingDelete.kind === 'decision') await softDeleteOrientationDecision(ownerId, pendingDelete.id);
      if (pendingDelete.kind === 'assignment') await softDeleteAssignment(ownerId, pendingDelete.id);
      if (pendingDelete.kind === 'reorientation') await softDeleteReorientation(ownerId, pendingDelete.id);
      onToast('Élément supprimé.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur suppression.', 'error');
    } finally {
      setPendingDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Module 05 · Distinction stricte Vœux · Propositions · Décisions officielles
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Orientation scolaire & affectations
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A]"
          >
            <option value="all">Toutes les années</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={openNewChoice}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau vœu
          </button>
          <button
            type="button"
            onClick={() => openNewDecision('Décision officielle')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            Décision officielle
          </button>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 overflow-x-auto rounded-lg border border-[#DCE3EE] bg-white p-1">
        {(
          [
            {id: 'overview', label: 'Vue & statistiques'},
            {id: 'choices', label: `Vœux élèves (${choices.length})`},
            {id: 'analysis', label: 'Analyse résultats'},
            {id: 'decisions', label: `Propositions & Décisions (${decisions.length})`},
            {id: 'assignments', label: `Affectations (${assignments.length})`},
            {id: 'reorientations', label: `Réorientations (${reorientations.length})`},
          ] as {id: OrientationTab; label: string}[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-[#0B1F3A] text-white'
                : 'text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Barre de recherche commune pour les listes */}
      {tab !== 'overview' && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher élève, matricule, série, référence..."
              className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'decisions' && (
              <>
                <select
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as 'all' | DecisionStage)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A]"
                >
                  <option value="all">Toutes étapes</option>
                  {DECISION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openNewDecision('Recommandation Inspecteur')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Recommandation
                </button>
                <button
                  type="button"
                  onClick={() => openNewDecision('Proposition Conseil')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Prop. Conseil
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      'io-expert-propositions-decisions.csv',
                      ['Élève', 'Année', 'Étape', 'Type', 'Filière / Série', 'Moyenne', 'Statut', 'Référence PV', 'Date'],
                      filteredDecisions.map((d) => [
                        studentLabel(d.student_id),
                        yearMap.get(d.academic_year_id) ?? '',
                        d.decision_stage,
                        d.decision_type,
                        d.proposed_series_or_program,
                        d.average_snapshot !== null ? `${d.average_snapshot}` : '',
                        d.decision_status,
                        d.authority_reference,
                        d.decision_date,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </button>
              </>
            )}

            {tab === 'choices' && (
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    'io-expert-voeux-eleves.csv',
                    ['Élève', 'Année', 'Rang', 'Voie', 'Série / Filière souhaitée', 'Établissement souhaité', 'Statut'],
                    filteredChoices.map((c) => [
                      studentLabel(c.student_id),
                      yearMap.get(c.academic_year_id) ?? '',
                      String(c.choice_rank),
                      c.target_track,
                      c.target_series_or_program,
                      c.target_establishment_name,
                      c.status,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-3.5 w-3.5" />
                Exporter CSV
              </button>
            )}

            {tab === 'assignments' && (
              <>
                <button
                  type="button"
                  onClick={openNewAssignment}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-2 text-xs font-medium text-white hover:bg-[#112C52]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nouvelle affectation
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      'io-expert-affectations.csv',
                      ['Élève', 'Année', 'Établissement', 'DRENA', 'Filière / Série', 'Statut', 'Inscription confirmée', 'Référence'],
                      filteredAssignments.map((a) => [
                        studentLabel(a.student_id),
                        yearMap.get(a.academic_year_id) ?? '',
                        a.assigned_establishment,
                        a.assigned_drena,
                        a.assigned_track_series,
                        a.assignment_status,
                        a.registration_confirmed ? 'Oui' : 'Non',
                        a.assignment_reference,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </button>
              </>
            )}

            {tab === 'reorientations' && (
              <button
                type="button"
                onClick={openNewReorientation}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-2 text-xs font-medium text-white hover:bg-[#112C52]"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Nouvelle demande
              </button>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 1 : Vue & Statistiques */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Vœux des élèves</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
                {formatNumberFr(stats.totalChoices)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">Souhaits hiérarchisés (rangs 1 à 5)</p>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Propositions & recommandations</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
                {formatNumberFr(stats.recommendationsCount)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">Inspecteur et Conseil de classe</p>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Décisions officielles</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#1D4ED8] tabular-nums">
                {formatNumberFr(stats.officialCount)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                {stats.satisfactionRate !== null
                  ? `${stats.satisfactionRate}% conformes au vœu n°1 (${stats.matchedCount}/${stats.comparedCount})`
                  : 'Concordance calculée après saisie vœux + décisions'}
              </p>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Affectations & réorientations</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
                {formatNumberFr(stats.confirmedAssignments)}/{formatNumberFr(stats.totalAssignments)}
              </p>
              <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                Confirmées · {stats.pendingReorientations} réorientation(s) en étude
              </p>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Entonnoir d’orientation (étapes distinctes)
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Séparation claire entre souhaits, avis consultatifs et décisions validées
              </p>
              <div className="mt-5 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.stageChart} margin={{top: 8, right: 8, left: -12, bottom: 0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="etape" tick={{fill: '#526580', fontSize: 11}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{fill: '#526580', fontSize: 12}} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Bar dataKey="total" name="Dossiers" fill="#0B1F3A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Vœux rang 1 vs Décisions officielles par série
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Comparaison directe de la demande élève et des décisions actées
              </p>
              <div className="mt-5 h-64">
                {stats.comparisonChart.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                    Ajoutez des vœux de rang 1 et des décisions officielles pour visualiser les écarts par série.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.comparisonChart} margin={{top: 8, right: 8, left: -12, bottom: 0}}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="serie" tick={{fill: '#526580', fontSize: 11}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{fill: '#526580', fontSize: 12}} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="voeux" name="Vœux rang 1" fill="#93C5FD" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="decisions" name="Décisions officielles" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </section>

          <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs leading-relaxed text-[#1E3A8A]">
            Règle métier IO EXPERT : les <strong>vœux des élèves</strong> expriment un souhait familial, les <strong>recommandations Inspecteur / propositions de Conseil</strong> constituent des avis pédagogiques, et seules les <strong>décisions officielles</strong> (avec référence de PV ou d’arrêté) engagent l’affectation.
          </div>
        </div>
      )}

      {/* ONGLET 2 : Vœux élèves */}
      {tab === 'choices' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="border-b border-[#E8EEF6] bg-[#F8FAFC] px-5 py-3 text-xs text-[#526580]">
            Vœux exprimés par l’élève et sa famille — distincts des recommandations et décisions officielles.
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Rang</th>
                  <th className="px-4 py-3">Élève</th>
                  <th className="px-4 py-3">Série / Filière souhaitée</th>
                  <th className="px-4 py-3">Établissement visé</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {filteredChoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                      Aucun vœu d’orientation enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredChoices.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono font-semibold text-[#0B1F3A] tabular-nums">
                        #{c.choice_rank}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{studentLabel(c.student_id)}</p>
                        <p className="text-xs text-[#64748B]">{yearMap.get(c.academic_year_id) ?? ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#0F1E33]">{c.target_series_or_program}</p>
                        <p className="text-xs text-[#64748B]">{c.target_track}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E]">
                        {c.target_establishment_name || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#0B1F3A]">{c.status}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditChoice(c)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                          aria-label="Modifier le vœu"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'choice',
                              id: c.id,
                              label: `le vœu rang ${c.choice_rank} (${c.target_series_or_program})`,
                            })
                          }
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Supprimer le vœu"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 3 : Analyse automatique des résultats scolaires */}
      {tab === 'analysis' && (
        <div className="space-y-4">
          <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#42556E]">
            Analyse indicative calculée localement à partir des moyennes enregistrées dans chaque dossier élève. Elle appuie l’entretien et la recommandation Inspecteur sans jamais se substituer à une décision officielle.
          </div>

          <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                  <tr>
                    <th className="px-4 py-3">Élève & classe</th>
                    <th className="px-4 py-3">Moyenne / Tendance</th>
                    <th className="px-4 py-3">Points forts / faibles</th>
                    <th className="px-4 py-3">Vœu rang 1</th>
                    <th className="px-4 py-3">Pistes indicatives</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {studentAnalyses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                        Aucun élève disponible pour l’analyse.
                      </td>
                    </tr>
                  ) : (
                    studentAnalyses.map(({student, analysis, rank1Wish, className, establishmentName}) => (
                      <tr key={student.id} className="align-top hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0B1F3A]">
                            {student.last_name} {student.first_name}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {className}{establishmentName ? ` · ${establishmentName}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {analysis.overallAverage !== null ? (
                            <>
                              <p className="font-mono font-semibold text-[#0B1F3A]">
                                {analysis.overallAverage.toFixed(2)}/20
                              </p>
                              <p
                                className={`text-xs ${
                                  analysis.trendLabel === 'Progression'
                                    ? 'text-[#16A34A]'
                                    : analysis.trendLabel === 'Baisse'
                                    ? 'text-[#DC2626]'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {analysis.trendLabel}
                                {analysis.trendDelta !== null
                                  ? ` (${analysis.trendDelta > 0 ? '+' : ''}${analysis.trendDelta})`
                                  : ''}
                              </p>
                            </>
                          ) : (
                            <span className="text-xs text-[#64748B]">Sans notes</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#42556E]">
                          <p>{analysis.bestSubject ? `Fort : ${analysis.bestSubject}` : '—'}</p>
                          {analysis.weakSubject && (
                            <p className="text-[#64748B]">Fragile : {analysis.weakSubject}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#0B1F3A]">
                          {rank1Wish ? rank1Wish.target_series_or_program : 'Non exprimé'}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#42556E] max-w-xs">
                          <p>{analysis.suggestedTracks[0] ?? analysis.vigilanceNote}</p>
                          <p className="mt-0.5 text-[#64748B]">{analysis.vigilanceNote}</p>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openNewDecision('Recommandation Inspecteur', {
                                studentId: student.id,
                                series: rank1Wish?.target_series_or_program || analysis.suggestedTracks[0] || '',
                                avg: analysis.overallAverage,
                                rationale: analysis.vigilanceNote,
                              })
                            }
                            className="text-xs font-medium text-[#1D4ED8] hover:underline"
                          >
                            Formuler avis
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 4 : Propositions & Décisions officielles */}
      {tab === 'decisions' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Nature / Étape</th>
                  <th className="px-4 py-3">Élève</th>
                  <th className="px-4 py-3">Filière / Série</th>
                  <th className="px-4 py-3">Moyenne & Justification</th>
                  <th className="px-4 py-3">Réf. PV / Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {filteredDecisions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                      Aucune recommandation, proposition ou décision enregistrée.
                    </td>
                  </tr>
                ) : (
                  filteredDecisions.map((d) => (
                    <tr key={d.id} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p
                          className={`text-xs font-semibold ${
                            d.decision_stage === 'Décision officielle'
                              ? 'text-[#1D4ED8]'
                              : d.decision_stage === 'Proposition Conseil'
                              ? 'text-[#0B1F3A]'
                              : 'text-[#526580]'
                          }`}
                        >
                          {d.decision_stage}
                        </p>
                        <p className="text-xs text-[#64748B]">{d.decision_type}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{studentLabel(d.student_id)}</p>
                        <p className="text-xs text-[#64748B] tabular-nums">
                          {yearMap.get(d.academic_year_id) ?? ''} · {formatDateFr(d.decision_date)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0F1E33]">{d.proposed_series_or_program}</p>
                        <p className="text-xs text-[#64748B]">{d.proposed_track}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E] max-w-xs">
                        {d.average_snapshot !== null && (
                          <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                            {d.average_snapshot.toFixed(2)}/20 ·{' '}
                          </span>
                        )}
                        {d.rationale || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-[#0B1F3A]">{d.decision_status}</p>
                        <p className="font-mono text-[#64748B]">{d.authority_reference || 'Sans PV'}</p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditDecision(d)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'decision',
                              id: d.id,
                              label: `${d.decision_stage} (${d.proposed_series_or_program})`,
                            })
                          }
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 5 : Suivi des affectations */}
      {tab === 'assignments' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Élève</th>
                  <th className="px-4 py-3">Établissement & DRENA</th>
                  <th className="px-4 py-3">Filière / Série</th>
                  <th className="px-4 py-3">Référence / Date</th>
                  <th className="px-4 py-3">Statut / Inscription</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {filteredAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                      Aucune affectation enregistrée.
                    </td>
                  </tr>
                ) : (
                  filteredAssignments.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{studentLabel(a.student_id)}</p>
                        <p className="text-xs text-[#64748B]">{yearMap.get(a.academic_year_id) ?? ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#0F1E33]">{a.assigned_establishment}</p>
                        <p className="text-xs text-[#64748B]">{a.assigned_drena}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E]">
                        {a.assigned_track_series || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <p className="font-mono text-[#0B1F3A]">{a.assignment_reference || '—'}</p>
                        <p className="text-[#64748B]">{formatDateFr(a.assignment_date)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-[#0B1F3A]">{a.assignment_status}</p>
                        <p className={a.registration_confirmed ? 'text-[#16A34A]' : 'text-[#64748B]'}>
                          {a.registration_confirmed ? 'Inscription confirmée' : 'Inscription en attente'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditAssignment(a)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'assignment',
                              id: a.id,
                              label: `l’affectation vers ${a.assigned_establishment}`,
                            })
                          }
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 6 : Demandes de réorientation */}
      {tab === 'reorientations' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Élève</th>
                  <th className="px-4 py-3">Parcours demandé</th>
                  <th className="px-4 py-3">Motif / Demandeur</th>
                  <th className="px-4 py-3">Statut / Suite</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {filteredReorientations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#64748B]">
                      Aucune demande de réorientation en cours.
                    </td>
                  </tr>
                ) : (
                  filteredReorientations.map((r) => (
                    <tr key={r.id} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{studentLabel(r.student_id)}</p>
                        <p className="text-xs text-[#64748B] tabular-nums">{formatDateFr(r.request_date)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-[#64748B]">{r.current_track_series || 'Actuelle non précisée'} →</p>
                        <p className="font-medium text-[#0B1F3A]">{r.requested_track_series}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E] max-w-xs">
                        <p className="font-medium text-[#0B1F3A]">{r.reason_category} · {r.requested_by}</p>
                        {r.justification && <p className="mt-0.5 text-[#64748B]">{r.justification}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p
                          className={`font-medium ${
                            r.status === 'Approuvée'
                              ? 'text-[#16A34A]'
                              : r.status === 'Refusée'
                              ? 'text-[#DC2626]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {r.status}
                        </p>
                        {r.commission_feedback && (
                          <p className="mt-0.5 text-[#64748B]">{r.commission_feedback}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditReorientation(r)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'reorientation',
                              id: r.id,
                              label: `la demande vers ${r.requested_track_series}`,
                            })
                          }
                          className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODALE : Vœu élève */}
      {choiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingChoiceId ? 'Modifier un vœu élève' : 'Enregistrer un vœu d’orientation'}
              </h3>
              <button type="button" onClick={() => setChoiceModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveChoice} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Élève *</label>
                <select
                  required
                  disabled={Boolean(editingChoiceId)}
                  value={choiceForm.student_id}
                  onChange={(e) => setChoiceForm({...choiceForm, student_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm disabled:bg-[#F1F5F9]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.last_name} {s.first_name} ({s.matricule})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                <select
                  value={choiceForm.academic_year_id}
                  onChange={(e) => setChoiceForm({...choiceForm, academic_year_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>{y.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Rang de préférence</label>
                <select
                  value={choiceForm.choice_rank}
                  onChange={(e) => setChoiceForm({...choiceForm, choice_rank: Number(e.target.value)})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>Vœu n°{r}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Voie souhaitée</label>
                <select
                  value={choiceForm.target_track}
                  onChange={(e) => setChoiceForm({...choiceForm, target_track: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {ORIENTATION_TRACKS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Série / Filière visée *</label>
                <input
                  type="text"
                  required
                  list="orientation-series-list"
                  value={choiceForm.target_series_or_program}
                  onChange={(e) => setChoiceForm({...choiceForm, target_series_or_program: e.target.value})}
                  placeholder="Ex. 2nde C, BT Électrotechnique..."
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut du vœu</label>
                <select
                  value={choiceForm.status}
                  onChange={(e) => setChoiceForm({...choiceForm, status: e.target.value as OrientationChoiceStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {CHOICE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Établissement souhaité</label>
                <input
                  type="text"
                  value={choiceForm.target_establishment_name}
                  onChange={(e) => setChoiceForm({...choiceForm, target_establishment_name: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Motivation de l’élève</label>
                <textarea
                  rows={2}
                  value={choiceForm.student_motivation}
                  onChange={(e) => setChoiceForm({...choiceForm, student_motivation: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Avis de la famille / parents</label>
                <input
                  type="text"
                  value={choiceForm.family_opinion}
                  onChange={(e) => setChoiceForm({...choiceForm, family_opinion: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setChoiceModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white">Enregistrer le vœu</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE : Recommandation / Proposition Conseil / Décision officielle */}
      {decisionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {decisionForm.decision_stage}
              </h3>
              <button type="button" onClick={() => setDecisionModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveDecision} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Étape (distinction obligatoire) *</label>
                <select
                  value={decisionForm.decision_stage}
                  onChange={(e) => setDecisionForm({...decisionForm, decision_stage: e.target.value as DecisionStage})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0B1F3A]"
                >
                  {DECISION_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Élève *</label>
                <select
                  required
                  disabled={Boolean(editingDecisionId)}
                  value={decisionForm.student_id}
                  onChange={(e) => setDecisionForm({...decisionForm, student_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm disabled:bg-[#F1F5F9]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.last_name} {s.first_name} ({s.matricule})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                <select
                  value={decisionForm.academic_year_id}
                  onChange={(e) => setDecisionForm({...decisionForm, academic_year_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Type de mesure</label>
                <select
                  value={decisionForm.decision_type}
                  onChange={(e) => setDecisionForm({...decisionForm, decision_type: e.target.value as OrientationDecisionType})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {DECISION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Série / Filière retenue *</label>
                <input
                  type="text"
                  required
                  list="orientation-series-list"
                  value={decisionForm.proposed_series_or_program}
                  onChange={(e) => setDecisionForm({...decisionForm, proposed_series_or_program: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut</label>
                <select
                  value={decisionForm.decision_status}
                  onChange={(e) => setDecisionForm({...decisionForm, decision_status: e.target.value as OrientationDecisionStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {DECISION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Moyenne prise en compte (/20)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={20}
                  value={decisionForm.average_snapshot}
                  onChange={(e) => setDecisionForm({...decisionForm, average_snapshot: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date</label>
                <input
                  type="date"
                  value={decisionForm.decision_date}
                  onChange={(e) => setDecisionForm({...decisionForm, decision_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">
                  Référence PV / Arrêté {decisionForm.decision_stage === 'Décision officielle' ? '*' : '(optionnel)'}
                </label>
                <input
                  type="text"
                  required={decisionForm.decision_stage === 'Décision officielle'}
                  placeholder="Ex. PV Commission DRENA n°2026-042"
                  value={decisionForm.authority_reference}
                  onChange={(e) => setDecisionForm({...decisionForm, authority_reference: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Argumentaire / Motivation</label>
                <textarea
                  rows={3}
                  value={decisionForm.rationale}
                  onChange={(e) => setDecisionForm({...decisionForm, rationale: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setDecisionModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white">
                  <CheckCircle2 className="h-4 w-4" />
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE : Affectation */}
      {assignmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingAssignmentId ? 'Modifier l’affectation' : 'Enregistrer une affectation'}
              </h3>
              <button type="button" onClick={() => setAssignmentModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAssignment} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Élève *</label>
                <select
                  required
                  disabled={Boolean(editingAssignmentId)}
                  value={assignmentForm.student_id}
                  onChange={(e) => setAssignmentForm({...assignmentForm, student_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm disabled:bg-[#F1F5F9]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.last_name} {s.first_name} ({s.matricule})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                <select
                  value={assignmentForm.academic_year_id}
                  onChange={(e) => setAssignmentForm({...assignmentForm, academic_year_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {academicYears.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut affectation</label>
                <select
                  value={assignmentForm.assignment_status}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assignment_status: e.target.value as AssignmentStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {ASSIGNMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Établissement d’affectation *</label>
                <input
                  type="text"
                  required
                  value={assignmentForm.assigned_establishment}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assigned_establishment: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">DRENA</label>
                <select
                  value={assignmentForm.assigned_drena}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assigned_drena: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {CI_DRENA_LIST.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Série / Filière</label>
                <input
                  type="text"
                  list="orientation-series-list"
                  value={assignmentForm.assigned_track_series}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assigned_track_series: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Référence d’affectation</label>
                <input
                  type="text"
                  value={assignmentForm.assignment_reference}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assignment_reference: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date</label>
                <input
                  type="date"
                  value={assignmentForm.assignment_date}
                  onChange={(e) => setAssignmentForm({...assignmentForm, assignment_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-sm text-[#0B1F3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignmentForm.registration_confirmed}
                    onChange={(e) => setAssignmentForm({...assignmentForm, registration_confirmed: e.target.checked})}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  Inscription effective confirmée dans l’établissement d’accueil
                </label>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setAssignmentModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white">Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE : Réorientation */}
      {reorientationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingReorientationId ? 'Modifier la demande de réorientation' : 'Nouvelle demande de réorientation'}
              </h3>
              <button type="button" onClick={() => setReorientationModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveReorientation} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Élève *</label>
                <select
                  required
                  disabled={Boolean(editingReorientationId)}
                  value={reorientationForm.student_id}
                  onChange={(e) => setReorientationForm({...reorientationForm, student_id: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm disabled:bg-[#F1F5F9]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.last_name} {s.first_name} ({s.matricule})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Série / filière actuelle</label>
                <input
                  type="text"
                  value={reorientationForm.current_track_series}
                  onChange={(e) => setReorientationForm({...reorientationForm, current_track_series: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Nouvelle série demandée *</label>
                <input
                  type="text"
                  required
                  list="orientation-series-list"
                  value={reorientationForm.requested_track_series}
                  onChange={(e) => setReorientationForm({...reorientationForm, requested_track_series: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Motif principal</label>
                <select
                  value={reorientationForm.reason_category}
                  onChange={(e) => setReorientationForm({...reorientationForm, reason_category: e.target.value as ReorientationReason})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {REORIENTATION_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut de traitement</label>
                <select
                  value={reorientationForm.status}
                  onChange={(e) => setReorientationForm({...reorientationForm, status: e.target.value as ReorientationStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {REORIENTATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">À l’initiative de</label>
                <select
                  value={reorientationForm.requested_by}
                  onChange={(e) => setReorientationForm({...reorientationForm, requested_by: e.target.value as ReorientationRequest['requested_by']})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  <option>Élève / Famille</option>
                  <option>Conseil de classe</option>
                  <option>Inspecteur</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Date de la demande</label>
                <input
                  type="date"
                  value={reorientationForm.request_date}
                  onChange={(e) => setReorientationForm({...reorientationForm, request_date: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Justification détaillée</label>
                <textarea
                  rows={2}
                  value={reorientationForm.justification}
                  onChange={(e) => setReorientationForm({...reorientationForm, justification: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Retour commission / suite donnée</label>
                <input
                  type="text"
                  value={reorientationForm.commission_feedback}
                  onChange={(e) => setReorientationForm({...reorientationForm, commission_feedback: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setReorientationModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white">Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <datalist id="orientation-series-list">
        {ORIENTATION_SERIES_EXAMPLES.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Confirmer la suppression"
        description={`Voulez-vous supprimer ${pendingDelete?.label ?? 'cet élément'} ?`}
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => void confirmDeleteAction()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
