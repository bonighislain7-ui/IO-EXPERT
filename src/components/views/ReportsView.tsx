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
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  BookMarked,
  Copy,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  saveReport,
  saveReportTemplate,
  softDeleteReport,
  softDeleteReportTemplate,
} from '../../db/localDb';
import {
  buildDefaultHeader,
  BUILTIN_REPORT_TEMPLATES,
  buildReportSectionsFromRealData,
  safeParseHeader,
  safeParseSections,
  type BuiltInReportTemplate,
  type RealDataSnapshot,
} from '../../lib/ciReportLibrary';
import {formatDateFr} from '../../lib/format';
import {exportReportToDocx, exportReportToPdf} from '../../lib/reportExport';
import {buildAnonymizedStatsContext} from '../../lib/ragEngine';
import {AiDraftModal} from '../AiDraftModal';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AcademicYear,
  Assignment,
  DocumentChunk,
  Establishment,
  GeneratedReport,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  ReorientationRequest,
  ReportChartConfig,
  ReportHeaderConfig,
  ReportSection,
  ReportStatus,
  ReportTable,
  ReportTemplate,
  ReportType,
  SchoolClass,
  SchoolResult,
  Student,
  TrainingProgram,
} from '../../types/domain';

interface ReportsViewProps {
  ownerId: string;
  profile: InspectorProfile;
  academicYears: AcademicYear[];
  establishments: Establishment[];
  classes: SchoolClass[];
  students: Student[];
  schoolResults: SchoolResult[];
  interviews: Interview[];
  followups: InterviewFollowup[];
  choices: OrientationChoice[];
  decisions: OrientationDecision[];
  assignments: Assignment[];
  reorientations: ReorientationRequest[];
  occupations: Occupation[];
  trainingPrograms: TrainingProgram[];
  activities: ProfessionalActivity[];
  reports: GeneratedReport[];
  customTemplates: ReportTemplate[];
  documentChunks: DocumentChunk[];
  geminiConfigured: boolean;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type ReportsTab = 'library' | 'saved' | 'editor';

const REPORT_STATUSES: ReportStatus[] = ['Brouillon', 'En révision', 'Validé', 'Archivé'];
const ACCENT_PRESETS = [
  {label: 'Bleu marine officiel', value: '#0B1F3A'},
  {label: 'Bleu royal', value: '#1D4ED8'},
  {label: 'Ardoise sobre', value: '#1E293B'},
];

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  rentree: 'Rentrée scolaire',
  diagnostic: 'Diagnostic',
  entretiens: 'Entretiens',
  suivi_eleves: 'Suivi des élèves',
  activites_info: 'Activités d’information',
  journees_carrieres: 'Journées carrières',
  orientation: 'Orientation',
  affectations: 'Affectations',
  trimestriel: 'Bilan trimestriel',
  annuel: 'Rapport annuel',
};

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function ReportsView(props: ReportsViewProps) {
  const {
    ownerId,
    profile,
    academicYears,
    establishments,
    classes,
    students,
    schoolResults,
    interviews,
    followups,
    choices,
    decisions,
    assignments,
    reorientations,
    occupations,
    trainingPrograms,
    activities,
    reports,
    customTemplates,
    documentChunks,
    geminiConfigured,
    onToast,
  } = props;

  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0] ?? null;

  const [tab, setTab] = useState<ReportsTab>('library');
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryCat, setLibraryCat] = useState('all');
  const [savedSearch, setSavedSearch] = useState('');
  const [savedStatus, setSavedStatus] = useState('all');

  // Modal de génération à partir d'un modèle
  const [genTarget, setGenTarget] = useState<{
    templateId: string;
    reportType: ReportType;
    defaultTitle: string;
    defaultPeriod: string;
    customOutline?: {title: string; guidance: string}[];
  } | null>(null);
  const [genForm, setGenForm] = useState({
    academic_year_id: activeYear?.id ?? '',
    establishment_id: '',
    title: '',
    period_label: '',
    reference_number: '',
  });
  const [generating, setGenerating] = useState(false);

  // Modal création modèle personnalisé
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplForm, setTplForm] = useState({
    name: '',
    base_report_type: 'trimestriel' as ReportType,
    description: '',
    default_title: '',
    default_period: '',
    sections_text: '',
  });

  // Éditeur de rapport actif
  const [editingReport, setEditingReport] = useState<GeneratedReport | null>(null);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [headerOpen, setHeaderOpen] = useState(false);
  const [savingReport, setSavingReport] = useState(false);
  const [exporting, setExporting] = useState<'docx' | 'pdf' | null>(null);
  const [draftMeta, setDraftMeta] = useState({
    title: '',
    period_label: '',
    reference_number: '',
    status: 'Brouillon' as ReportStatus,
  });
  const [draftHeader, setDraftHeader] = useState<ReportHeaderConfig>(() =>
    buildDefaultHeader(profile, null)
  );
  const [draftSections, setDraftSections] = useState<ReportSection[]>([]);

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'report' | 'template';
    id: string;
    label: string;
  } | null>(null);
  const [aiSectionIdx, setAiSectionIdx] = useState<number | null>(null);

  const reportAiContext = useMemo(
    () =>
      buildAnonymizedStatsContext({
        profile,
        academicYears,
        establishments,
        classes,
        students,
        schoolResults,
        interviews,
        followups,
        choices,
        decisions,
        assignments,
        reorientations,
        occupations,
        trainingPrograms,
        activities,
      }),
    [
      profile,
      academicYears,
      establishments,
      classes,
      students,
      schoolResults,
      interviews,
      followups,
      choices,
      decisions,
      assignments,
      reorientations,
      occupations,
      trainingPrograms,
      activities,
    ]
  );

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.label])), [academicYears]);
  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e.name])), [establishments]);

  const categories = useMemo(
    () => Array.from(new Set(BUILTIN_REPORT_TEMPLATES.map((t) => t.category))),
    []
  );

  const filteredBuiltin = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return BUILTIN_REPORT_TEMPLATES.filter((t) => {
      if (libraryCat !== 'all' && t.category !== libraryCat) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [librarySearch, libraryCat]);

  const filteredCustom = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return customTemplates.filter((t) => {
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        REPORT_TYPE_LABELS[t.base_report_type].toLowerCase().includes(q)
      );
    });
  }, [customTemplates, librarySearch]);

  const filteredReports = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return reports
      .filter((r) => {
        if (savedStatus !== 'all' && r.status !== savedStatus) return false;
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.period_label.toLowerCase().includes(q) ||
          r.reference_number.toLowerCase().includes(q) ||
          REPORT_TYPE_LABELS[r.report_type].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [reports, savedSearch, savedStatus]);

  const buildSnapshot = (yearId: string, estId: string | null): RealDataSnapshot => ({
    profile,
    academicYear: academicYears.find((y) => y.id === yearId) ?? null,
    establishment: estId ? establishments.find((e) => e.id === estId) ?? null : null,
    establishments,
    classes,
    students,
    schoolResults,
    interviews,
    followups,
    choices,
    decisions,
    assignments,
    reorientations,
    occupations,
    trainingPrograms,
    activities,
  });

  const openGenerateFromBuiltin = (tpl: BuiltInReportTemplate) => {
    if (!activeYear) {
      onToast('Configurez d’abord une année scolaire avant de générer un rapport.', 'error');
      return;
    }
    setGenTarget({
      templateId: tpl.id,
      reportType: tpl.report_type,
      defaultTitle: tpl.default_title,
      defaultPeriod: tpl.default_period,
    });
    setGenForm({
      academic_year_id: activeYear.id,
      establishment_id: '',
      title: `${tpl.default_title} — ${activeYear.label}`,
      period_label: `${tpl.default_period} ${activeYear.label}`,
      reference_number: `N° ${String(reports.length + 1).padStart(3, '0')}/MENA/${(profile.drena || 'DRENA').replace(/\s+/g, '-')}/CIO`,
    });
  };

  const openGenerateFromCustom = (tpl: ReportTemplate) => {
    if (!activeYear) {
      onToast('Configurez d’abord une année scolaire avant de générer un rapport.', 'error');
      return;
    }
    let outline: {title: string; guidance: string}[] = [];
    try {
      const parsed = JSON.parse(tpl.sections_outline_json);
      if (Array.isArray(parsed)) outline = parsed;
    } catch {
      outline = [];
    }
    setGenTarget({
      templateId: tpl.id,
      reportType: tpl.base_report_type,
      defaultTitle: tpl.default_title,
      defaultPeriod: tpl.default_period,
      customOutline: outline,
    });
    setGenForm({
      academic_year_id: activeYear.id,
      establishment_id: '',
      title: `${tpl.default_title} — ${activeYear.label}`,
      period_label: tpl.default_period || activeYear.label,
      reference_number: `N° ${String(reports.length + 1).padStart(3, '0')}/MENA/${(profile.drena || 'DRENA').replace(/\s+/g, '-')}/CIO`,
    });
  };

  const handleConfirmGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!genTarget || !genForm.academic_year_id) return;
    setGenerating(true);
    try {
      const estId = genForm.establishment_id || null;
      const snapshot = buildSnapshot(genForm.academic_year_id, estId);
      const header = buildDefaultHeader(profile, snapshot.establishment);
      const sections = buildReportSectionsFromRealData(
        genTarget.reportType,
        snapshot,
        genTarget.customOutline
      );
      const created = await saveReport(ownerId, {
        academic_year_id: genForm.academic_year_id,
        establishment_id: estId,
        report_type: genTarget.reportType,
        template_id: genTarget.templateId,
        title: genForm.title.trim() || genTarget.defaultTitle,
        period_label: genForm.period_label.trim(),
        reference_number: genForm.reference_number.trim(),
        status: 'Brouillon',
        header_json: JSON.stringify(header),
        sections_json: JSON.stringify(sections),
      });
      setGenTarget(null);
      openEditor(created);
      onToast('Rapport généré à partir des données réelles enregistrées.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur lors de la génération.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const openEditor = (report: GeneratedReport) => {
    setEditingReport(report);
    setDraftMeta({
      title: report.title,
      period_label: report.period_label,
      reference_number: report.reference_number,
      status: report.status,
    });
    setDraftHeader(safeParseHeader(report.header_json, profile));
    setDraftSections(safeParseSections(report.sections_json));
    setEditorMode('edit');
    setTab('editor');
  };

  const handleSaveEditor = async () => {
    if (!editingReport) return;
    setSavingReport(true);
    try {
      const saved = await saveReport(
        ownerId,
        {
          academic_year_id: editingReport.academic_year_id,
          establishment_id: editingReport.establishment_id,
          report_type: editingReport.report_type,
          template_id: editingReport.template_id,
          title: draftMeta.title,
          period_label: draftMeta.period_label,
          reference_number: draftMeta.reference_number,
          status: draftMeta.status,
          header_json: JSON.stringify(draftHeader),
          sections_json: JSON.stringify(draftSections),
        },
        editingReport.id
      );
      setEditingReport(saved);
      onToast('Rapport sauvegardé.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de sauvegarde.', 'error');
    } finally {
      setSavingReport(false);
    }
  };

  const handleRefreshRealData = () => {
    if (!editingReport) return;
    const snapshot = buildSnapshot(editingReport.academic_year_id, editingReport.establishment_id);
    const fresh = buildReportSectionsFromRealData(editingReport.report_type, snapshot);
    // Conserve les textes rédigés manuellement tout en actualisant les tableaux et graphiques
    setDraftSections((prev) =>
      prev.map((sec, idx) => {
        const freshMatch = fresh.find((f) => f.title === sec.title) ?? fresh[idx];
        if (!freshMatch) return sec;
        return {
          ...sec,
          tables: freshMatch.tables,
          chart: freshMatch.chart,
        };
      })
    );
    onToast('Tableaux et graphiques actualisés depuis les données réelles (vos textes manuels sont conservés).', 'success');
  };

  const handleExportCurrent = async (format: 'docx' | 'pdf') => {
    if (!editingReport) return;
    setExporting(format);
    try {
      const payload = {
        title: draftMeta.title || editingReport.title,
        period_label: draftMeta.period_label,
        reference_number: draftMeta.reference_number,
        status: draftMeta.status,
      };
      if (format === 'docx') {
        await exportReportToDocx(payload, draftHeader, draftSections);
      } else {
        exportReportToPdf(payload, draftHeader, draftSections);
      }
      onToast(`Export ${format.toUpperCase()} téléchargé.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : `Erreur export ${format.toUpperCase()}.`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleQuickExport = async (r: GeneratedReport, format: 'docx' | 'pdf') => {
    setExporting(format);
    try {
      const h = safeParseHeader(r.header_json, profile);
      const s = safeParseSections(r.sections_json);
      if (format === 'docx') {
        await exportReportToDocx(r, h, s);
      } else {
        exportReportToPdf(r, h, s);
      }
      onToast(`Export ${format.toUpperCase()} téléchargé.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : `Erreur export ${format.toUpperCase()}.`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleDuplicateReport = async (r: GeneratedReport) => {
    try {
      await saveReport(ownerId, {
        academic_year_id: r.academic_year_id,
        establishment_id: r.establishment_id,
        report_type: r.report_type,
        template_id: r.template_id,
        title: `${r.title} (copie)`,
        period_label: r.period_label,
        reference_number: '',
        status: 'Brouillon',
        header_json: r.header_json,
        sections_json: r.sections_json,
      });
      onToast('Rapport dupliqué.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de duplication.', 'error');
    }
  };

  const handleDuplicateBuiltinAsTemplate = (tpl: BuiltInReportTemplate) => {
    setTplForm({
      name: `${tpl.name} (personnalisé)`,
      base_report_type: tpl.report_type,
      description: tpl.description,
      default_title: tpl.default_title,
      default_period: tpl.default_period,
      sections_text: tpl.sections_outline.map((s) => `${s.title} | ${s.guidance}`).join('\n'),
    });
    setTplModalOpen(true);
  };

  const handleSaveCustomTemplate = async (e: FormEvent) => {
    e.preventDefault();
    const outline = tplForm.sections_text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [title, ...rest] = line.split('|');
        return {title: (title ?? '').trim(), guidance: rest.join('|').trim()};
      })
      .filter((item) => item.title.length > 0);
    if (outline.length === 0) {
      onToast('Définissez au moins une section dans le plan du modèle.', 'error');
      return;
    }
    try {
      await saveReportTemplate(ownerId, {
        base_report_type: tplForm.base_report_type,
        name: tplForm.name,
        description: tplForm.description,
        default_title: tplForm.default_title.trim() || tplForm.name.trim(),
        default_period: tplForm.default_period,
        sections_outline_json: JSON.stringify(outline),
        default_header_note: '',
        is_favorite: false,
      });
      setTplModalOpen(false);
      onToast('Modèle personnalisé ajouté à la bibliothèque.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur lors de la création du modèle.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.kind === 'report') {
        await softDeleteReport(ownerId, pendingDelete.id);
        if (editingReport?.id === pendingDelete.id) {
          setEditingReport(null);
          setTab('saved');
        }
        onToast('Rapport supprimé.', 'success');
      } else {
        await softDeleteReportTemplate(ownerId, pendingDelete.id);
        onToast('Modèle supprimé.', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de suppression.', 'error');
    } finally {
      setPendingDelete(null);
    }
  };

  // Helpers d'édition des sections
  const updateSection = (idx: number, patch: Partial<ReportSection>) => {
    setDraftSections((prev) => prev.map((s, i) => (i === idx ? {...s, ...patch} : s)));
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    setDraftSections((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const addSection = () => {
    setDraftSections((prev) => [
      ...prev,
      {
        id: makeId('sec'),
        title: `${prev.length + 1}. Nouvelle section`,
        body: '',
        tables: [],
        chart: null,
        include_in_export: true,
      },
    ]);
  };

  const addTableToSection = (secIdx: number) => {
    const newTbl: ReportTable = {
      id: makeId('tbl'),
      caption: 'Nouveau tableau',
      headers: ['Indicateur', 'Valeur', 'Observation'],
      rows: [['', '', '']],
    };
    setDraftSections((prev) =>
      prev.map((s, i) => (i === secIdx ? {...s, tables: [...s.tables, newTbl]} : s))
    );
  };

  const updateTable = (secIdx: number, tblIdx: number, nextTbl: ReportTable) => {
    setDraftSections((prev) =>
      prev.map((s, i) =>
        i === secIdx
          ? {...s, tables: s.tables.map((t, j) => (j === tblIdx ? nextTbl : t))}
          : s
      )
    );
  };

  const removeTable = (secIdx: number, tblIdx: number) => {
    setDraftSections((prev) =>
      prev.map((s, i) =>
        i === secIdx ? {...s, tables: s.tables.filter((_, j) => j !== tblIdx)} : s
      )
    );
  };

  const addChartToSection = (secIdx: number) => {
    const chart: ReportChartConfig = {
      title: 'Graphique personnalisé',
      type: 'bar',
      unit: '',
      data: [
        {label: 'Catégorie A', value: 0},
        {label: 'Catégorie B', value: 0},
      ],
    };
    updateSection(secIdx, {chart});
  };

  // ===========================================================================
  // Rendu Éditeur / Aperçu A4
  // ===========================================================================
  if (tab === 'editor' && editingReport) {
    const visibleSections = draftSections.filter((s) => s.include_in_export);
    return (
      <div className="space-y-5">
        {/* Barre d'actions éditeur */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setTab('saved')}
              className="rounded-md border border-[#CBD5E1] p-2 text-[#0B1F3A] hover:bg-[#EFF3F8]"
              aria-label="Retour à la liste"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-[#526580]">
                {REPORT_TYPE_LABELS[editingReport.report_type]} ·{' '}
                {yearMap.get(editingReport.academic_year_id) ?? ''}
                {editingReport.establishment_id
                  ? ` · ${estMap.get(editingReport.establishment_id) ?? ''}`
                  : ' · Tous établissements'}
              </p>
              <h1 className="truncate font-display text-lg font-semibold text-[#0B1F3A]">
                {draftMeta.title || editingReport.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setEditorMode('edit')}
                className={`rounded px-3 py-1.5 ${
                  editorMode === 'edit' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-[#526580]'
                }`}
              >
                Édition
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('preview')}
                className={`inline-flex items-center gap-1 rounded px-3 py-1.5 ${
                  editorMode === 'preview' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-[#526580]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Aperçu A4
              </button>
            </div>
            <button
              type="button"
              onClick={handleRefreshRealData}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualiser données
            </button>
            <button
              type="button"
              onClick={() => void handleSaveEditor()}
              disabled={savingReport}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {savingReport ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
            <button
              type="button"
              onClick={() => void handleExportCurrent('docx')}
              disabled={Boolean(exporting)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {exporting === 'docx' ? 'Word...' : 'Word (.docx)'}
            </button>
            <button
              type="button"
              onClick={() => void handleExportCurrent('pdf')}
              disabled={Boolean(exporting)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-[#EFF6FF] disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {exporting === 'pdf' ? 'PDF...' : 'PDF'}
            </button>
          </div>
        </div>

        {editorMode === 'preview' ? (
          /* Aperçu fidèle style A4 */
          <div className="mx-auto max-w-[820px] rounded-lg border border-[#DCE3EE] bg-white p-8 sm:p-12 shadow-sm space-y-6">
            <div className="flex flex-col gap-4 border-b-2 pb-5 sm:flex-row sm:justify-between" style={{borderColor: draftHeader.accent_color}}>
              <div className="space-y-0.5 text-xs">
                <p className="font-bold uppercase" style={{color: draftHeader.accent_color}}>
                  {draftHeader.ministry_line}
                </p>
                <p className="text-[#64748B]">—————</p>
                <p className="font-semibold text-[#0B1F3A]">{draftHeader.drena_line}</p>
                <p className="text-[#475569]">{draftHeader.service_line}</p>
              </div>
              <div className="space-y-0.5 text-xs sm:text-right">
                <p className="font-bold uppercase" style={{color: draftHeader.accent_color}}>
                  {draftHeader.republic_line}
                </p>
                <p className="italic text-[#475569]">{draftHeader.motto_line}</p>
                <p className="pt-2 text-[#334155]">
                  {draftHeader.city}, le {formatDateFr(draftHeader.report_date)}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 text-xs sm:flex-row sm:items-start sm:justify-between">
              <p className="font-semibold text-[#334155]">
                {draftMeta.reference_number ? `Réf. : ${draftMeta.reference_number}` : ''}
              </p>
              {draftHeader.recipient && (
                <p className="max-w-xs sm:text-right text-[#334155]">
                  <span className="font-semibold">À l’attention de : </span>
                  {draftHeader.recipient}
                </p>
              )}
            </div>

            <div
              className="rounded px-6 py-5 text-center text-white"
              style={{backgroundColor: draftHeader.accent_color}}
            >
              <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                {draftMeta.title}
              </h2>
              <p className="mt-1 text-xs text-white/85">
                {[draftMeta.period_label, `Statut : ${draftMeta.status}`].filter(Boolean).join(' · ')}
              </p>
            </div>

            {visibleSections.map((sec) => (
              <section key={sec.id} className="space-y-3">
                <h3
                  className="border-b pb-1 font-display text-base font-semibold"
                  style={{color: draftHeader.accent_color, borderColor: draftHeader.accent_color}}
                >
                  {sec.title}
                </h3>
                <div className="whitespace-pre-line text-sm leading-relaxed text-[#1E293B]">
                  {sec.body}
                </div>
                {sec.tables.map((tbl) => (
                  <div key={tbl.id} className="space-y-1.5 overflow-x-auto">
                    {tbl.caption && (
                      <p className="text-xs italic font-medium text-[#475569]">{tbl.caption}</p>
                    )}
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr style={{backgroundColor: draftHeader.accent_color}}>
                          {tbl.headers.map((h, i) => (
                            <th key={i} className="border border-[#CBD5E1] px-2.5 py-2 text-left font-semibold text-white">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.rows.map((r, rIdx) => (
                          <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                            {tbl.headers.map((_, cIdx) => (
                              <td key={cIdx} className="border border-[#DCE3EE] px-2.5 py-1.5 text-[#0F1E33]">
                                {r[cIdx] ?? '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
                {sec.chart && sec.chart.data.length > 0 && (
                  <div className="rounded border border-[#DCE3EE] p-4">
                    <p className="text-xs font-semibold text-[#0B1F3A]">{sec.chart.title}</p>
                    <div className="mt-3 h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={sec.chart.data}
                          layout={sec.chart.type === 'horizontal_bar' ? 'vertical' : 'horizontal'}
                          margin={{top: 8, right: 16, left: sec.chart.type === 'horizontal_bar' ? 40 : -8, bottom: 0}}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          {sec.chart.type === 'horizontal_bar' ? (
                            <>
                              <XAxis type="number" tick={{fontSize: 11, fill: '#526580'}} />
                              <YAxis type="category" dataKey="label" width={140} tick={{fontSize: 11, fill: '#526580'}} />
                            </>
                          ) : (
                            <>
                              <XAxis dataKey="label" tick={{fontSize: 11, fill: '#526580'}} />
                              <YAxis tick={{fontSize: 11, fill: '#526580'}} />
                            </>
                          )}
                          <Tooltip />
                          <Bar dataKey="value" name={sec.chart.unit || 'Valeur'} fill={draftHeader.accent_color} radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </section>
            ))}

            <div className="pt-8 text-right text-sm">
              <p className="text-[#334155]">
                Fait à {draftHeader.city}, le {formatDateFr(draftHeader.report_date)}
              </p>
              <p className="mt-1 font-semibold" style={{color: draftHeader.accent_color}}>
                {draftHeader.signatory_title}
              </p>
              <p className="mt-10 font-semibold text-[#0B1F3A]">{draftHeader.signatory_name}</p>
              {draftHeader.signatory_matricule && (
                <p className="text-xs text-[#64748B]">Matricule : {draftHeader.signatory_matricule}</p>
              )}
            </div>

            <div className="border-t border-[#E2E8F0] pt-3 text-center text-[11px] text-[#64748B]">
              {draftHeader.show_page_numbers ? 'IO EXPERT · Page 1 / N (numérotation automatique Word & PDF)' : 'IO EXPERT'}
            </div>
          </div>
        ) : (
          /* Mode Édition */
          <div className="space-y-5">
            {/* Métadonnées du rapport */}
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Titre du rapport</label>
                <input
                  type="text"
                  value={draftMeta.title}
                  onChange={(e) => setDraftMeta({...draftMeta, title: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Période</label>
                <input
                  type="text"
                  value={draftMeta.period_label}
                  onChange={(e) => setDraftMeta({...draftMeta, period_label: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut</label>
                <select
                  value={draftMeta.status}
                  onChange={(e) => setDraftMeta({...draftMeta, status: e.target.value as ReportStatus})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                >
                  {REPORT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Référence administrative</label>
                <input
                  type="text"
                  value={draftMeta.reference_number}
                  onChange={(e) => setDraftMeta({...draftMeta, reference_number: e.target.value})}
                  placeholder="Ex. N° 004/MENA/DRENA/CIO"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2 flex items-end justify-end">
                <button
                  type="button"
                  onClick={() => setHeaderOpen((v) => !v)}
                  className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                >
                  {headerOpen ? 'Masquer l’en-tête officiel' : 'Personnaliser l’en-tête officiel & numérotation'}
                </button>
              </div>
            </div>

            {/* Personnalisation de l'en-tête officiel */}
            {headerOpen && (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#BFDBFE] bg-[#F8FAFC] p-5 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">République</label>
                  <input
                    type="text"
                    value={draftHeader.republic_line}
                    onChange={(e) => setDraftHeader({...draftHeader, republic_line: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Devise</label>
                  <input
                    type="text"
                    value={draftHeader.motto_line}
                    onChange={(e) => setDraftHeader({...draftHeader, motto_line: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Ministère</label>
                  <input
                    type="text"
                    value={draftHeader.ministry_line}
                    onChange={(e) => setDraftHeader({...draftHeader, ministry_line: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">DRENA</label>
                  <input
                    type="text"
                    value={draftHeader.drena_line}
                    onChange={(e) => setDraftHeader({...draftHeader, drena_line: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Service / CIO</label>
                  <input
                    type="text"
                    value={draftHeader.service_line}
                    onChange={(e) => setDraftHeader({...draftHeader, service_line: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Ville & date</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draftHeader.city}
                      onChange={(e) => setDraftHeader({...draftHeader, city: e.target.value})}
                      className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="date"
                      value={draftHeader.report_date}
                      onChange={(e) => setDraftHeader({...draftHeader, report_date: e.target.value})}
                      className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Destinataire</label>
                  <input
                    type="text"
                    value={draftHeader.recipient}
                    onChange={(e) => setDraftHeader({...draftHeader, recipient: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Couleur d’accentuation</label>
                  <select
                    value={draftHeader.accent_color}
                    onChange={(e) => setDraftHeader({...draftHeader, accent_color: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  >
                    {ACCENT_PRESETS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Signataire</label>
                  <input
                    type="text"
                    value={draftHeader.signatory_name}
                    onChange={(e) => setDraftHeader({...draftHeader, signatory_name: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Fonction</label>
                  <input
                    type="text"
                    value={draftHeader.signatory_title}
                    onChange={(e) => setDraftHeader({...draftHeader, signatory_title: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex flex-col justify-between gap-2">
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Matricule</label>
                    <input
                      type="text"
                      value={draftHeader.signatory_matricule}
                      onChange={(e) => setDraftHeader({...draftHeader, signatory_matricule: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1F3A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftHeader.show_page_numbers}
                      onChange={(e) => setDraftHeader({...draftHeader, show_page_numbers: e.target.checked})}
                      className="h-4 w-4 rounded border-[#CBD5E1]"
                    />
                    Afficher la numérotation des pages (Page X / Y)
                  </label>
                </div>
              </div>
            )}

            {/* Liste des sections éditables */}
            {draftSections.map((sec, sIdx) => (
              <div key={sec.id} className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <input
                    type="text"
                    value={sec.title}
                    onChange={(e) => updateSection(sIdx, {title: e.target.value})}
                    className="flex-1 rounded-md border border-[#CBD5E1] px-3 py-1.5 font-display text-sm font-semibold text-[#0B1F3A]"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#526580] mr-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sec.include_in_export}
                        onChange={(e) => updateSection(sIdx, {include_in_export: e.target.checked})}
                      />
                      Inclure
                    </label>
                    <button
                      type="button"
                      onClick={() => moveSection(sIdx, -1)}
                      disabled={sIdx === 0}
                      className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] disabled:opacity-30"
                      aria-label="Monter la section"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSection(sIdx, 1)}
                      disabled={sIdx === draftSections.length - 1}
                      className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] disabled:opacity-30"
                      aria-label="Descendre la section"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftSections((prev) => prev.filter((_, i) => i !== sIdx))}
                      className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      aria-label="Supprimer la section"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#526580]">Contenu rédigé de la section</span>
                    <button
                      type="button"
                      onClick={() => setAiSectionIdx(sIdx)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:bg-[#DBEAFE]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Rédiger / Enrichir
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={sec.body}
                    onChange={(e) => updateSection(sIdx, {body: e.target.value})}
                    placeholder="Rédigez le contenu de cette section..."
                    className="w-full rounded-md border border-[#CBD5E1] p-3 text-sm leading-relaxed text-[#1E293B] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                {/* Tableaux de la section */}
                {sec.tables.map((tbl, tIdx) => (
                  <div key={tbl.id} className="space-y-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={tbl.caption}
                        onChange={(e) => updateTable(sIdx, tIdx, {...tbl, caption: e.target.value})}
                        className="flex-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0B1F3A]"
                        placeholder="Légende du tableau"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateTable(sIdx, tIdx, {
                            ...tbl,
                            rows: [...tbl.rows, tbl.headers.map(() => '')],
                          })
                        }
                        className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs text-[#0B1F3A]"
                      >
                        + Ligne
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTable(sIdx, tIdx)}
                        className="rounded p-1 text-[#526580] hover:text-[#DC2626]"
                        aria-label="Supprimer ce tableau"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr>
                            {tbl.headers.map((h, hIdx) => (
                              <th key={hIdx} className="border border-[#CBD5E1] bg-[#0B1F3A] p-1">
                                <input
                                  type="text"
                                  value={h}
                                  onChange={(e) => {
                                    const nextH = [...tbl.headers];
                                    nextH[hIdx] = e.target.value;
                                    updateTable(sIdx, tIdx, {...tbl, headers: nextH});
                                  }}
                                  className="w-full bg-transparent px-1.5 py-0.5 text-xs font-semibold text-white focus:outline-none"
                                />
                              </th>
                            ))}
                            <th className="w-8 border border-[#CBD5E1] bg-[#0B1F3A]" />
                          </tr>
                        </thead>
                        <tbody>
                          {tbl.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="bg-white">
                              {tbl.headers.map((_, cIdx) => (
                                <td key={cIdx} className="border border-[#DCE3EE] p-0.5">
                                  <input
                                    type="text"
                                    value={row[cIdx] ?? ''}
                                    onChange={(e) => {
                                      const nextRows = tbl.rows.map((r, ri) =>
                                        ri === rIdx
                                          ? tbl.headers.map((_, ci) =>
                                              ci === cIdx ? e.target.value : r[ci] ?? ''
                                            )
                                          : r
                                      );
                                      updateTable(sIdx, tIdx, {...tbl, rows: nextRows});
                                    }}
                                    className="w-full px-1.5 py-1 text-xs focus:outline-none"
                                  />
                                </td>
                              ))}
                              <td className="border border-[#DCE3EE] text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTable(sIdx, tIdx, {
                                      ...tbl,
                                      rows: tbl.rows.filter((_, ri) => ri !== rIdx),
                                    })
                                  }
                                  className="p-1 text-[#64748B] hover:text-[#DC2626]"
                                  aria-label="Supprimer la ligne"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}

                {/* Graphique de la section */}
                {sec.chart && (
                  <div className="space-y-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={sec.chart.title}
                        onChange={(e) =>
                          updateSection(sIdx, {chart: {...sec.chart!, title: e.target.value}})
                        }
                        className="flex-1 min-w-[180px] rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium"
                      />
                      <select
                        value={sec.chart.type}
                        onChange={(e) =>
                          updateSection(sIdx, {
                            chart: {...sec.chart!, type: e.target.value as 'bar' | 'horizontal_bar'},
                          })
                        }
                        className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                      >
                        <option value="bar">Barres verticales</option>
                        <option value="horizontal_bar">Barres horizontales</option>
                      </select>
                      <input
                        type="text"
                        value={sec.chart.unit}
                        placeholder="Unité"
                        onChange={(e) =>
                          updateSection(sIdx, {chart: {...sec.chart!, unit: e.target.value}})
                        }
                        className="w-28 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => updateSection(sIdx, {chart: null})}
                        className="rounded p-1 text-[#526580] hover:text-[#DC2626]"
                        aria-label="Retirer le graphique"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {sec.chart.data.map((pt, pIdx) => (
                        <div key={pIdx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={pt.label}
                            onChange={(e) => {
                              const next = sec.chart!.data.map((d, di) =>
                                di === pIdx ? {...d, label: e.target.value} : d
                              );
                              updateSection(sIdx, {chart: {...sec.chart!, data: next}});
                            }}
                            className="flex-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                          />
                          <input
                            type="number"
                            value={pt.value}
                            onChange={(e) => {
                              const next = sec.chart!.data.map((d, di) =>
                                di === pIdx ? {...d, value: Number(e.target.value) || 0} : d
                              );
                              updateSection(sIdx, {chart: {...sec.chart!, data: next}});
                            }}
                            className="w-20 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = sec.chart!.data.filter((_, di) => di !== pIdx);
                              updateSection(sIdx, {chart: {...sec.chart!, data: next}});
                            }}
                            className="p-1 text-[#64748B] hover:text-[#DC2626]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(sIdx, {
                          chart: {
                            ...sec.chart!,
                            data: [...sec.chart!.data, {label: 'Nouvelle barre', value: 0}],
                          },
                        })
                      }
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      + Ajouter une donnée au graphique
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => addTableToSection(sIdx)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    Ajouter un tableau
                  </button>
                  {!sec.chart && (
                    <button
                      type="button"
                      onClick={() => addChartToSection(sIdx)}
                      className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Ajouter un graphique
                    </button>
                  )}
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={addSection}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#94A3B8] bg-white py-3 text-sm font-medium text-[#0B1F3A] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" />
              Ajouter une section manuelle
            </button>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // Rendu Bibliothèque de modèles & Liste des rapports
  // ===========================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Modèles officiels Côte d’Ivoire · Données réelles sans invention · Export Word (.docx) et PDF
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Rapports professionnels
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setTplForm({
              name: '',
              base_report_type: 'trimestriel',
              description: '',
              default_title: '',
              default_period: '',
              sections_text: '1. Contexte | Présentez le périmètre\n2. Indicateurs | Commentez les données réelles\n3. Recommandations | Proposez des actions',
            });
            setTplModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52]"
        >
          <BookMarked className="h-4 w-4" />
          Nouveau modèle personnalisé
        </button>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 border-b border-[#DCE3EE]">
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'library'
              ? 'border-[#1D4ED8] text-[#0B1F3A]'
              : 'border-transparent text-[#526580] hover:text-[#0B1F3A]'
          }`}
        >
          Bibliothèque de modèles ({BUILTIN_REPORT_TEMPLATES.length + customTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('saved')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'saved'
              ? 'border-[#1D4ED8] text-[#0B1F3A]'
              : 'border-transparent text-[#526580] hover:text-[#0B1F3A]'
          }`}
        >
          Mes rapports ({reports.length})
        </button>
      </div>

      {tab === 'library' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                placeholder="Rechercher un modèle (rentrée, diagnostic, carrières, annuel...)"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={libraryCat}
              onChange={(e) => setLibraryCat(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
            >
              <option value="all">Toutes catégories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
              Modèles officiels intégrés ({filteredBuiltin.length})
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredBuiltin.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5"
                >
                  <div>
                    <p className="text-xs font-medium text-[#1D4ED8]">
                      {tpl.category} · {tpl.sections_outline.length} sections
                    </p>
                    <h3 className="mt-1 font-display text-base font-semibold text-[#0B1F3A]">
                      {tpl.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#526580]">{tpl.description}</p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E8EEF6] pt-3">
                    <button
                      type="button"
                      onClick={() => openGenerateFromBuiltin(tpl)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Générer depuis mes données
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateBuiltinAsTemplate(tpl)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Personnaliser le plan
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {filteredCustom.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
                Mes modèles personnalisés ({filteredCustom.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredCustom.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5"
                  >
                    <div>
                      <p className="text-xs text-[#526580]">
                        Base : {REPORT_TYPE_LABELS[tpl.base_report_type]}
                      </p>
                      <h3 className="mt-1 font-display text-base font-semibold text-[#0B1F3A]">
                        {tpl.name}
                      </h3>
                      {tpl.description && (
                        <p className="mt-1 text-xs text-[#526580]">{tpl.description}</p>
                      )}
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#E8EEF6] pt-3">
                      <button
                        type="button"
                        onClick={() => openGenerateFromCustom(tpl)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#112C52]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Utiliser ce modèle
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({kind: 'template', id: tpl.id, label: tpl.name})
                        }
                        className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        aria-label={`Supprimer ${tpl.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'saved' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                placeholder="Rechercher un rapport..."
                value={savedSearch}
                onChange={(e) => setSavedSearch(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={savedStatus}
              onChange={(e) => setSavedStatus(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
            >
              <option value="all">Tous les statuts</option>
              {REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#E8EEF6] rounded-lg border border-[#DCE3EE] bg-white">
            {filteredReports.length === 0 ? (
              <div className="p-10 text-center">
                <p className="font-medium text-[#0B1F3A]">Aucun rapport enregistré</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Choisissez un modèle dans la bibliothèque pour générer votre premier rapport à partir de vos données réelles.
                </p>
              </div>
            ) : (
              filteredReports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-[#526580] tabular-nums">
                      {REPORT_TYPE_LABELS[r.report_type]} · {yearMap.get(r.academic_year_id) ?? ''} ·{' '}
                      <span className="font-medium text-[#0B1F3A]">{r.status}</span> · Modifié le{' '}
                      {formatDateFr(r.updated_at)}
                    </p>
                    <h3 className="truncate font-display text-base font-semibold text-[#0B1F3A]">
                      {r.title}
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      {r.reference_number || 'Sans référence'}
                      {r.establishment_id
                        ? ` · ${estMap.get(r.establishment_id) ?? ''}`
                        : ' · Tous établissements'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditor(r)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#112C52]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Ouvrir
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickExport(r, 'docx')}
                      disabled={Boolean(exporting)}
                      className="rounded-md border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                    >
                      Word
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickExport(r, 'pdf')}
                      disabled={Boolean(exporting)}
                      className="rounded-md border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicateReport(r)}
                      className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8]"
                      aria-label="Dupliquer"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete({kind: 'report', id: r.id, label: r.title})}
                      className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      aria-label="Supprimer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal paramètres de génération */}
      {genTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                Générer le rapport depuis vos données réelles
              </h2>
              <button type="button" onClick={() => setGenTarget(null)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmGenerate} className="mt-4 space-y-4">
              <p className="text-xs text-[#526580]">
                Les tableaux et graphiques seront calculés uniquement à partir des données enregistrées dans IO EXPERT. Aucune donnée manquante ne sera inventée.
              </p>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Titre du rapport *</label>
                <input
                  type="text"
                  required
                  value={genForm.title}
                  onChange={(e) => setGenForm({...genForm, title: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                  <select
                    required
                    value={genForm.academic_year_id}
                    onChange={(e) => setGenForm({...genForm, academic_year_id: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Périmètre</label>
                  <select
                    value={genForm.establishment_id}
                    onChange={(e) => setGenForm({...genForm, establishment_id: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Tous les établissements</option>
                    {establishments.map((est) => (
                      <option key={est.id} value={est.id}>
                        {est.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Période</label>
                  <input
                    type="text"
                    value={genForm.period_label}
                    onChange={(e) => setGenForm({...genForm, period_label: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Référence</label>
                  <input
                    type="text"
                    value={genForm.reference_number}
                    onChange={(e) => setGenForm({...genForm, reference_number: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setGenTarget(null)}
                  className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="rounded-md bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {generating ? 'Génération...' : 'Créer & éditer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal création modèle personnalisé */}
      {tplModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                Nouveau modèle personnalisé
              </h2>
              <button type="button" onClick={() => setTplModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomTemplate} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Nom du modèle *</label>
                  <input
                    type="text"
                    required
                    value={tplForm.name}
                    onChange={(e) => setTplForm({...tplForm, name: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Source de données</label>
                  <select
                    value={tplForm.base_report_type}
                    onChange={(e) => setTplForm({...tplForm, base_report_type: e.target.value as ReportType})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    {(Object.keys(REPORT_TYPE_LABELS) as ReportType[]).map((k) => (
                      <option key={k} value={k}>
                        {REPORT_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Description</label>
                <input
                  type="text"
                  value={tplForm.description}
                  onChange={(e) => setTplForm({...tplForm, description: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Titre par défaut</label>
                  <input
                    type="text"
                    value={tplForm.default_title}
                    onChange={(e) => setTplForm({...tplForm, default_title: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Période par défaut</label>
                  <input
                    type="text"
                    value={tplForm.default_period}
                    onChange={(e) => setTplForm({...tplForm, default_period: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">
                  Plan des sections (une ligne par section : Titre | Guide) *
                </label>
                <textarea
                  rows={5}
                  required
                  value={tplForm.sections_text}
                  onChange={(e) => setTplForm({...tplForm, sections_text: e.target.value})}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] p-2.5 text-sm font-mono"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTplModalOpen(false)}
                  className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white"
                >
                  Enregistrer le modèle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {aiSectionIdx !== null && draftSections[aiSectionIdx] && (
        <AiDraftModal
          open
          title={`Rédiger : ${draftSections[aiSectionIdx].title}`}
          subtitle={`Rapport : ${draftMeta.title} (${draftMeta.period_label || 'période non précisée'})`}
          task="report_draft"
          defaultPrompt={`Rédige un paragraphe administratif fluide et humanisé (sans trace d’IA) pour la section « ${draftSections[aiSectionIdx].title} » du rapport intitulé « ${draftMeta.title} ». Appuie-toi uniquement sur les tableaux chiffrés ci-dessous et les documents importés pertinents.`}
          dataContext={[
            reportAiContext,
            draftSections[aiSectionIdx].tables.length > 0
              ? `Tableaux réels de la section :\n${draftSections[aiSectionIdx].tables
                  .map(
                    (t) =>
                      `- ${t.caption}\nColonnes : ${t.headers.join(' | ')}\n${t.rows
                        .slice(0, 15)
                        .map((r) => r.join(' | '))
                        .join('\n')}`
                  )
                  .join('\n\n')}`
              : '',
            draftSections[aiSectionIdx].body.trim()
              ? `Texte déjà saisi par l’Inspecteur :\n${draftSections[aiSectionIdx].body.slice(0, 2000)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n\n')}
          chunks={documentChunks}
          geminiConfigured={geminiConfigured}
          applyLabel="Appliquer à la section"
          onApply={(text) => {
            updateSection(aiSectionIdx, {body: text});
            onToast('Texte inséré dans la section. Relisez et enregistrez le rapport.', 'success');
          }}
          onClose={() => setAiSectionIdx(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Confirmer la suppression"
        description={`Voulez-vous supprimer « ${pendingDelete?.label ?? ''} » ?`}
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
