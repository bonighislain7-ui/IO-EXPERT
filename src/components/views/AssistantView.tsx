import {useMemo, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Check,
  Copy,
  Download,
  Eye,
  FileSearch,
  FileText,
  Lightbulb,
  Loader2,
  MessageSquareText,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  localDb,
  saveDocumentWithChunks,
  softDeleteDocument,
  updateDocumentChunkEmbeddings,
} from '../../db/localDb';
import {requestEmbeddings, requestPdfOcr, requestRagAssistance, type AiTone} from '../../lib/aiClient';
import {
  chunkExtractedPages,
  fileToBase64,
  MAX_OCR_SIZE_BYTES,
  parseUploadedDocument,
  splitOcrTextIntoPages,
} from '../../lib/documentParser';
import {downloadFile, formatDateFr, formatNumberFr} from '../../lib/format';
import {buildAnonymizedStatsContext, retrieveRelevantChunks} from '../../lib/ragEngine';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AcademicYear,
  AiTaskType,
  Assignment,
  DocumentCategory,
  DocumentChunk,
  DocumentSourceType,
  Establishment,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  ProfessionalDocument,
  RagCitation,
  ReorientationRequest,
  SchoolClass,
  SchoolResult,
  Student,
  TrainingProgram,
} from '../../types/domain';

interface AssistantViewProps {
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
  documents: ProfessionalDocument[];
  documentChunks: DocumentChunk[];
  geminiConfigured: boolean;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type AssistantTab = 'studio' | 'rag' | 'library';

const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Circulaire / Décret',
  'Guide d’orientation',
  'Référentiel métiers',
  'Procès-verbal / CR',
  'Statistiques / Étude',
  'Filières & Écoles',
  'Autre',
];

const SOURCE_TYPES: {value: DocumentSourceType; label: string}[] = [
  {value: 'officiel', label: 'Texte officiel'},
  {value: 'importe', label: 'Document importé'},
  {value: 'note_service', label: 'Note de service'},
];

const STUDIO_TASKS: {
  id: Exclude<AiTaskType, 'doc_search' | 'doc_qa'>;
  label: string;
  shortDesc: string;
  icon: typeof FileText;
  defaultPrompt: string;
}[] = [
  {
    id: 'report_draft',
    label: 'Rédaction de rapport',
    shortDesc: 'Section administrative rédigée sans trace IA',
    icon: FileText,
    defaultPrompt:
      'Rédige une note de synthèse institutionnelle présentant la situation générale du suivi d’orientation pour l’année scolaire active, en t’appuyant exclusivement sur les chiffres réels fournis et les textes disponibles.',
  },
  {
    id: 'stats_analysis',
    label: 'Analyse statistique',
    shortDesc: 'Lecture rigoureuse des effectifs et taux',
    icon: BarChart3,
    defaultPrompt:
      'Analyse de manière rigoureuse les statistiques réelles de mon périmètre (équilibre filles/garçons, concordance vœu n°1 / décision officielle, taux de suivi des entretiens, activité des établissements). Distingue les constats établis des limites de données.',
  },
  {
    id: 'activities_synthesis',
    label: 'Synthèse des activités',
    shortDesc: 'Bilan des séances, réunions et journées carrières',
    icon: CalendarCheck2,
    defaultPrompt:
      'Produis une synthèse professionnelle et structurée des activités réalisées et planifiées (types d’interventions, publics touchés, résultats et continuité d’action).',
  },
  {
    id: 'recommendations',
    label: 'Recommandations',
    shortDesc: 'Mesures concrètes hiérarchisées par acteur',
    icon: Lightbulb,
    defaultPrompt:
      'Formule des recommandations opérationnelles, réalistes et priorisées (court terme et moyen terme) à l’attention des chefs d’établissement, professeurs principaux, familles et DRENA, à partir des seuls constats chiffrés disponibles.',
  },
  {
    id: 'interview_minutes',
    label: 'Compte rendu d’entretien',
    shortDesc: 'Mise en forme factuelle et anonymisée',
    icon: MessageSquareText,
    defaultPrompt:
      'À partir de mes notes brutes ci-dessous (sans mentionner de nom ni de matricule), rédige un compte rendu professionnel sobre et des pistes d’accompagnement adaptées :\n- Type d’entretien : \n- Thème abordé : \n- Points principaux soulevés : \n- Engagements convenus : ',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function AssistantView({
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
  documents,
  documentChunks,
  geminiConfigured,
  onToast,
}: AssistantViewProps) {
  const [tab, setTab] = useState<AssistantTab>('studio');

  // --- Onglet Studio rédaction & analyse ---
  const [selectedTask, setSelectedTask] = useState<Exclude<AiTaskType, 'doc_search' | 'doc_qa'>>('report_draft');
  const [studioPrompt, setStudioPrompt] = useState(STUDIO_TASKS[0].defaultPrompt);
  const [tone, setTone] = useState<AiTone>('institutionnel');
  const [includeStats, setIncludeStats] = useState(true);
  const [includeDocs, setIncludeDocs] = useState(true);
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioOutput, setStudioOutput] = useState('');
  const [studioKeyPoints, setStudioKeyPoints] = useState<string[]>([]);
  const [studioMissing, setStudioMissing] = useState<string[]>([]);
  const [studioCitations, setStudioCitations] = useState<RagCitation[]>([]);
  const [studioUsedIds, setStudioUsedIds] = useState<string[]>([]);
  const [studioValidated, setStudioValidated] = useState(false);
  const [copied, setCopied] = useState(false);

  // --- Onglet Recherche & Q/R RAG ---
  const [ragMode, setRagMode] = useState<'doc_qa' | 'doc_search'>('doc_qa');
  const [ragQuery, setRagQuery] = useState('');
  const [ragFilterDocId, setRagFilterDocId] = useState('all');
  const [ragIncludeStats, setRagIncludeStats] = useState(true);
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragAnswer, setRagAnswer] = useState('');
  const [ragKeyPoints, setRagKeyPoints] = useState<string[]>([]);
  const [ragMissing, setRagMissing] = useState<string[]>([]);
  const [ragCitations, setRagCitations] = useState<RagCitation[]>([]);
  const [ragUsedIds, setRagUsedIds] = useState<string[]>([]);

  // --- Onglet Bibliothèque documentaire ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [libSearch, setLibSearch] = useState('');
  const [libCategory, setLibCategory] = useState('all');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    file_format: 'pdf' | 'docx' | 'txt' | 'md';
    page_count: number;
    chunks: {page_label: string; content: string}[];
    needsOcr: boolean;
    title: string;
    reference_code: string;
    category: DocumentCategory;
    source_type: DocumentSourceType;
    issuer: string;
    publication_year: string;
    tags: string;
    summary: string;
  } | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [indexingDocId, setIndexingDocId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ProfessionalDocument | null>(null);
  const [previewChunks, setPreviewChunks] = useState<DocumentChunk[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ProfessionalDocument | null>(null);

  const anonymizedStats = useMemo(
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

  const embeddedChunksCount = useMemo(
    () => documentChunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0).length,
    [documentChunks]
  );

  const filteredDocs = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (libCategory !== 'all' && d.category !== libCategory) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.reference_code.toLowerCase().includes(q) ||
        d.issuer.toLowerCase().includes(q) ||
        d.tags.toLowerCase().includes(q) ||
        d.file_name.toLowerCase().includes(q)
      );
    });
  }, [documents, libSearch, libCategory]);

  const handleSelectStudioTask = (taskId: Exclude<AiTaskType, 'doc_search' | 'doc_qa'>) => {
    setSelectedTask(taskId);
    const meta = STUDIO_TASKS.find((t) => t.id === taskId);
    if (meta) setStudioPrompt(meta.defaultPrompt);
    setStudioValidated(false);
  };

  const handleRunStudio = async () => {
    setStudioError(null);
    setStudioValidated(false);
    if (!studioPrompt.trim()) {
      setStudioError('Saisissez une consigne précise avant de lancer la rédaction.');
      return;
    }
    setStudioLoading(true);
    try {
      let queryEmbedding: number[] | null = null;
      if (includeDocs && embeddedChunksCount > 0 && geminiConfigured) {
        try {
          const [emb] = await requestEmbeddings([studioPrompt.trim()]);
          queryEmbedding = emb ?? null;
        } catch {
          queryEmbedding = null;
        }
      }

      const retrieved =
        includeDocs && documentChunks.length > 0
          ? retrieveRelevantChunks(studioPrompt, documentChunks, {queryEmbedding, topK: 6})
          : [];
      setStudioCitations(retrieved);

      const res = await requestRagAssistance({
        task: selectedTask,
        prompt: studioPrompt.trim(),
        dataContext: includeStats ? anonymizedStats : '',
        tone,
        sources: retrieved,
      });

      setStudioOutput(res.content);
      setStudioKeyPoints(res.key_points);
      setStudioMissing(res.missing_data_notes);
      setStudioUsedIds(res.used_source_ids);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
    } finally {
      setStudioLoading(false);
    }
  };

  const handleRunRag = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setRagError(null);
    if (!ragQuery.trim()) {
      setRagError('Saisissez une question ou des mots-clés documentaires.');
      return;
    }
    setRagLoading(true);
    try {
      const docFilter = ragFilterDocId === 'all' ? null : [ragFilterDocId];
      let queryEmbedding: number[] | null = null;
      if (embeddedChunksCount > 0 && geminiConfigured) {
        try {
          const [emb] = await requestEmbeddings([ragQuery.trim()]);
          queryEmbedding = emb ?? null;
        } catch {
          queryEmbedding = null;
        }
      }

      const retrieved = retrieveRelevantChunks(ragQuery, documentChunks, {
        queryEmbedding,
        topK: 7,
        documentIds: docFilter,
      });
      setRagCitations(retrieved);

      if (retrieved.length === 0 && !ragIncludeStats) {
        setRagAnswer('');
        setRagKeyPoints([]);
        setRagMissing(['Aucun passage pertinent n’a été trouvé dans les documents importés pour cette requête.']);
        setRagUsedIds([]);
        setRagLoading(false);
        return;
      }

      if (!geminiConfigured) {
        // Mode hors ligne / sans clé serveur : affiche au moins les passages extraits localement sans inventer de réponse IA
        setRagAnswer('');
        setRagKeyPoints([]);
        setRagMissing([
          'Clé serveur Gemini non configurée : seuls les passages extraits localement ci-dessous sont affichés.',
        ]);
        setRagUsedIds(retrieved.map((r) => r.source_id));
        setRagLoading(false);
        return;
      }

      const res = await requestRagAssistance({
        task: ragMode,
        prompt: ragQuery.trim(),
        dataContext: ragIncludeStats ? anonymizedStats : '',
        tone: 'institutionnel',
        sources: retrieved,
      });

      setRagAnswer(res.content);
      setRagKeyPoints(res.key_points);
      setRagMissing(res.missing_data_notes);
      setRagUsedIds(res.used_source_ids);
    } catch (err) {
      setRagError(err instanceof Error ? err.message : 'Erreur lors de la recherche RAG.');
    } finally {
      setRagLoading(false);
    }
  };

  const handleFileChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const parsed = await parseUploadedDocument(file);
      const baseTitle = file.name.replace(/\.(pdf|docx|txt|md)$/i, '').replace(/[_-]+/g, ' ').trim();
      setPendingUpload({
        file,
        file_format: parsed.file_format,
        page_count: parsed.page_count,
        chunks: parsed.chunks,
        needsOcr: parsed.needsOcr,
        title: baseTitle || file.name,
        reference_code: '',
        category: 'Circulaire / Décret',
        source_type: 'importe',
        issuer: '',
        publication_year: String(new Date().getFullYear()),
        tags: '',
        summary: parsed.suggestedSummary,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Impossible d’analyser ce fichier.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunOcr = async () => {
    if (!pendingUpload) return;
    if (pendingUpload.file.size > MAX_OCR_SIZE_BYTES) {
      setUploadError('Ce PDF dépasse 6 Mo : la reconnaissance OCR serveur est limitée à 6 Mo.');
      return;
    }
    setUploadError(null);
    setOcrLoading(true);
    try {
      const b64 = await fileToBase64(pendingUpload.file);
      const text = await requestPdfOcr(pendingUpload.file.name, b64);
      const pages = splitOcrTextIntoPages(text);
      const chunks = chunkExtractedPages(pages);
      if (chunks.length === 0) {
        setUploadError('Aucun texte lisible n’a pu être extrait par OCR.');
        return;
      }
      setPendingUpload((prev) =>
        prev
          ? {
              ...prev,
              chunks,
              needsOcr: false,
              summary: prev.summary || chunks[0].content.slice(0, 350),
            }
          : null
      );
      onToast(`${chunks.length} passage(s) extrait(s) par OCR.`, 'success');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Échec de l’extraction OCR.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveUploadedDocument = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingUpload) return;
    if (!pendingUpload.title.trim()) {
      setUploadError('Le titre du document est obligatoire.');
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const saved = await saveDocumentWithChunks(
        ownerId,
        {
          title: pendingUpload.title.trim(),
          reference_code: pendingUpload.reference_code.trim(),
          category: pendingUpload.category,
          source_type: pendingUpload.source_type,
          issuer: pendingUpload.issuer.trim(),
          publication_year: pendingUpload.publication_year.trim(),
          file_name: pendingUpload.file.name,
          file_format: pendingUpload.file_format,
          file_size_bytes: pendingUpload.file.size,
          page_count: pendingUpload.page_count,
          chunk_count: pendingUpload.chunks.length,
          summary: pendingUpload.summary.trim(),
          tags: pendingUpload.tags.trim(),
          is_indexed: pendingUpload.chunks.length > 0,
          has_embeddings: false,
        },
        pendingUpload.chunks
      );
      setPendingUpload(null);
      onToast(
        `Document « ${saved.title} » indexé (${saved.chunk_count} passage(s) prêts pour la recherche).`,
        'success'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setUploading(false);
    }
  };

  const handleVectorizeDocument = async (docItem: ProfessionalDocument) => {
    if (!geminiConfigured) {
      onToast('Configurez la clé serveur Gemini pour activer l’indexation sémantique.', 'info');
      return;
    }
    setIndexingDocId(docItem.id);
    try {
      const chunks = await localDb.document_chunks.where('document_id').equals(docItem.id).toArray();
      if (chunks.length === 0) {
        onToast('Aucun passage texte à vectoriser pour ce document.', 'info');
        return;
      }
      const updates: {id: string; embedding: number[]}[] = [];
      const batchSize = 16;
      for (let i = 0; i < chunks.length; i += batchSize) {
        const slice = chunks.slice(i, i + batchSize);
        const vectors = await requestEmbeddings(
          slice.map((ch) => `${ch.document_title} (${ch.page_label}) : ${ch.content}`.slice(0, 2500))
        );
        for (let j = 0; j < slice.length; j++) {
          if (vectors[j]?.length) {
            updates.push({id: slice[j].id, embedding: vectors[j]});
          }
        }
      }
      await updateDocumentChunkEmbeddings(ownerId, docItem.id, updates);
      onToast(`Indexation sémantique terminée pour « ${docItem.title} » (${updates.length} vecteurs).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Échec de l’indexation sémantique.', 'error');
    } finally {
      setIndexingDocId(null);
    }
  };

  const handleOpenPreview = async (docItem: ProfessionalDocument) => {
    const chunks = await localDb.document_chunks
      .where('document_id')
      .equals(docItem.id)
      .sortBy('chunk_index');
    setPreviewDoc(docItem);
    setPreviewChunks(chunks);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await softDeleteDocument(ownerId, deleteTarget.id);
      onToast('Document et passages associés supprimés.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de suppression.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleCopyStudio = async () => {
    if (!studioOutput.trim()) return;
    try {
      await navigator.clipboard.writeText(studioOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Copie impossible dans ce navigateur.', 'error');
    }
  };

  const displayedStudioCitations =
    studioUsedIds.length > 0
      ? studioCitations.filter((c) => studioUsedIds.includes(c.source_id))
      : studioCitations;

  const displayedRagCitations =
    ragUsedIds.length > 0
      ? ragCitations.filter((c) => ragUsedIds.includes(c.source_id))
      : ragCitations;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Rédaction institutionnelle, analyse statistique & recherche documentaire (RAG)
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0B1F3A]">
            Assistant rédactionnel & Documentation
          </h1>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#526580] tabular-nums">
          <span>
            <strong className="font-mono text-[#0B1F3A]">{formatNumberFr(documents.length)}</strong>{' '}
            document(s)
          </span>
          <span>
            <strong className="font-mono text-[#0B1F3A]">{formatNumberFr(documentChunks.length)}</strong>{' '}
            passage(s) indexé(s)
          </span>
          <span className={geminiConfigured ? 'font-medium text-[#16A34A]' : 'font-medium text-[#B45309]'}>
            {geminiConfigured ? 'Service serveur actif' : 'Clé serveur non détectée'}
          </span>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-1 rounded-md bg-[#E8EEF6] p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('studio')}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'studio' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580] hover:text-[#0B1F3A]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Rédaction & analyse
        </button>
        <button
          type="button"
          onClick={() => setTab('rag')}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'rag' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580] hover:text-[#0B1F3A]'
          }`}
        >
          <FileSearch className="h-3.5 w-3.5" />
          Recherche & Q/R (RAG)
        </button>
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'library' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580] hover:text-[#0B1F3A]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Bibliothèque PDF / Word ({documents.length})
        </button>
      </div>

      {!geminiConfigured && (
        <div className="flex items-start gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#92400E]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Clé serveur Gemini non configurée</p>
            <p className="mt-0.5 text-xs">
              Toutes les requêtes passent par une route serveur sécurisée. Ajoutez la clé dans{' '}
              <strong>Settings &gt; Secrets</strong> pour activer la rédaction assistée, l’analyse statistique, l’indexation sémantique et l’OCR PDF. L’importation et la recherche textuelle locale restent opérationnelles hors ligne.
            </p>
          </div>
        </div>
      )}

      {/* ---------------- ONGLET 1 : STUDIO RÉDACTION & ANALYSE ---------------- */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="xl:col-span-4 space-y-2">
            {STUDIO_TASKS.map((item) => {
              const Icon = item.icon;
              const active = selectedTask === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectStudioTask(item.id)}
                  className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                      : 'border-[#DCE3EE] bg-white hover:border-[#CBD5E1]'
                  }`}
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#526580]'}`} />
                  <div>
                    <p className="text-sm font-semibold text-[#0B1F3A]">{item.label}</p>
                    <p className="mt-0.5 text-xs text-[#64748B]">{item.shortDesc}</p>
                  </div>
                </button>
              );
            })}

            <div className="rounded-lg border border-[#DCE3EE] bg-[#F8FAFC] p-4 text-xs text-[#526580]">
              <p className="font-semibold text-[#0B1F3A]">Garanties de confidentialité</p>
              <p className="mt-1 leading-relaxed">
                Seules des statistiques agrégées anonymisées et les extraits documentaires utiles sont transmis au serveur. Aucun nom d’élève, matricule ou note confidentielle chiffrée ne quitte votre appareil.
              </p>
            </div>
          </div>

          <div className="xl:col-span-8 space-y-5">
            <section className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A]">
                  Consigne adressée à l’assistant
                </label>
                <textarea
                  rows={5}
                  value={studioPrompt}
                  onChange={(e) => setStudioPrompt(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] px-3 py-2.5 text-sm leading-relaxed text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#526580]">Style :</span>
                  {(
                    [
                      ['institutionnel', 'Institutionnel CI'],
                      ['synthetique', 'Synthétique'],
                      ['operationnel', 'Opérationnel'],
                    ] as [AiTone, string][]
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTone(val)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                        tone === val
                          ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                          : 'border-[#DCE3EE] text-[#526580] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[#42556E]">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeStats}
                      onChange={(e) => setIncludeStats(e.target.checked)}
                    />
                    Inclure mes statistiques réelles
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeDocs}
                      disabled={documentChunks.length === 0}
                      onChange={(e) => setIncludeDocs(e.target.checked)}
                    />
                    Consulter mes PDF/Word ({documentChunks.length})
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleRunStudio()}
                  disabled={studioLoading || !geminiConfigured}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {studioLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {studioLoading ? 'Rédaction en cours...' : 'Générer le projet'}
                </button>
              </div>

              {studioError && (
                <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                  {studioError}
                </div>
              )}
            </section>

            {studioOutput && (
              <section className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                      Projet rédigé (soumis à votre validation)
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Vous pouvez modifier librement chaque phrase avant de l’utiliser dans un document officiel.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyStudio()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copié' : 'Copier'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `io-expert-${selectedTask}-${new Date().toISOString().slice(0, 10)}.txt`,
                          studioOutput,
                          'text/plain;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Télécharger .txt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudioValidated(true);
                        onToast('Texte marqué comme relu et validé pour usage professionnel.', 'success');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                        studioValidated
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-[#0B1F3A] text-white hover:bg-[#112C52]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {studioValidated ? 'Validé par l’Inspecteur' : 'Marquer comme validé'}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={12}
                  value={studioOutput}
                  onChange={(e) => {
                    setStudioOutput(e.target.value);
                    if (studioValidated) setStudioValidated(false);
                  }}
                  className="w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-sm leading-relaxed text-[#0F1E33] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />

                {studioKeyPoints.length > 0 && (
                  <div className="rounded-md border border-[#E8EEF6] bg-[#F8FAFC] p-3.5">
                    <p className="text-xs font-semibold text-[#0B1F3A]">Points clés vérifiables</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#42556E]">
                      {studioKeyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {studioMissing.length > 0 && (
                  <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]">
                    <p className="font-semibold">Données absentes ou à compléter</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {studioMissing.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {displayedStudioCitations.length > 0 && (
                  <div className="space-y-2 border-t border-[#E8EEF6] pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A]">
                      <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      Sources documentaires citées et références vérifiables
                    </p>
                    {displayedStudioCitations.map((c) => (
                      <div key={c.source_id} className="rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-3 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-semibold text-[#0B1F3A]">
                            [{c.source_id}] {c.document_title}
                            {c.reference_code ? ` · Réf. ${c.reference_code}` : ''}
                          </p>
                          <span className="font-mono text-[11px] text-[#526580] tabular-nums">
                            {c.page_label} · {c.retrieval_mode} · {c.score}%
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-line text-[#42556E]">{c.excerpt}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {/* ---------------- ONGLET 2 : RECHERCHE & Q/R RAG ---------------- */}
      {tab === 'rag' && (
        <div className="space-y-5">
          <form onSubmit={(e) => void handleRunRag(e)} className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1 rounded-md bg-[#E8EEF6] p-1">
                <button
                  type="button"
                  onClick={() => setRagMode('doc_qa')}
                  className={`rounded px-3 py-1.5 text-xs font-medium ${
                    ragMode === 'doc_qa' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580]'
                  }`}
                >
                  Interroger les documents (Q/R)
                </button>
                <button
                  type="button"
                  onClick={() => setRagMode('doc_search')}
                  className={`rounded px-3 py-1.5 text-xs font-medium ${
                    ragMode === 'doc_search' ? 'bg-white text-[#0B1F3A]' : 'text-[#526580]'
                  }`}
                >
                  Recherche de passages
                </button>
              </div>
              <span className="text-xs text-[#526580] tabular-nums">
                {embeddedChunksCount > 0
                  ? `RAG hybride actif (${embeddedChunksCount}/${documentChunks.length} passages vectorisés)`
                  : `Recherche lexicale locale (${documentChunks.length} passages)`}
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  placeholder="Ex. : Quelles sont les conditions de réorientation ou les critères cités dans la circulaire importée ?"
                  className="w-full rounded-md border border-[#CBD5E1] py-2.5 pl-9 pr-3 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <select
                value={ragFilterDocId}
                onChange={(e) => setRagFilterDocId(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F1E33] sm:w-64"
              >
                <option value="all">Tous les documents ({documents.length})</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.file_format.toUpperCase()})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={ragLoading}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap"
              >
                {ragLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
                {ragLoading ? 'Analyse...' : 'Rechercher'}
              </button>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#42556E]">
              <input
                type="checkbox"
                checked={ragIncludeStats}
                onChange={(e) => setRagIncludeStats(e.target.checked)}
              />
              Croiser avec les statistiques agrégées réelles de IO EXPERT
            </label>

            {documents.length === 0 && (
              <div className="rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs text-[#526580]">
                Aucun fichier PDF ou Word n’est encore importé. Rendez-vous dans l’onglet{' '}
                <button
                  type="button"
                  onClick={() => setTab('library')}
                  className="font-medium text-[#1D4ED8] underline"
                >
                  Bibliothèque PDF / Word
                </button>{' '}
                pour ajouter vos circulaires, guides d’orientation ou procès-verbaux et obtenir des références vérifiables.
              </div>
            )}

            {ragError && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                {ragError}
              </div>
            )}
          </form>

          {ragAnswer && (
            <section className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  Synthèse documentaire (à vérifier par l’Inspecteur)
                </h2>
                <span className="text-xs text-[#526580] tabular-nums">
                  {displayedRagCitations.length} source(s) retenue(s)
                </span>
              </div>
              <div className="whitespace-pre-line text-sm leading-relaxed text-[#0F1E33]">
                {ragAnswer}
              </div>

              {ragKeyPoints.length > 0 && (
                <div className="rounded-md border border-[#E8EEF6] bg-[#F8FAFC] p-3.5">
                  <p className="text-xs font-semibold text-[#0B1F3A]">Éléments saillants</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#42556E]">
                    {ragKeyPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {ragMissing.length > 0 && (
                <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  {ragMissing.join(' · ')}
                </div>
              )}
            </section>
          )}

          {ragCitations.length > 0 && (
            <section className="rounded-lg border border-[#DCE3EE] bg-white p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Passages sources vérifiables ({ragCitations.length})
              </h2>
              <div className="space-y-3">
                {ragCitations.map((c) => {
                  const cited = ragUsedIds.includes(c.source_id);
                  return (
                    <div
                      key={`${c.document_id}-${c.source_id}`}
                      className={`rounded-md border p-3.5 text-xs ${
                        cited ? 'border-[#1D4ED8]/50 bg-[#EFF6FF]/40' : 'border-[#DCE3EE] bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-[#0B1F3A]">
                          [{c.source_id}] {c.document_title}
                          {c.reference_code ? ` · Réf. ${c.reference_code}` : ''}
                        </p>
                        <span className="font-mono text-[11px] text-[#526580] tabular-nums">
                          {c.page_label} · {c.retrieval_mode === 'hybrid' ? 'hybride' : c.retrieval_mode === 'semantic' ? 'sémantique' : 'lexical'} · {c.score}%{cited ? ' · cité' : ''}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-line leading-relaxed text-[#334155]">
                        {c.excerpt}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------------- ONGLET 3 : BIBLIOTHÈQUE DOCUMENTAIRE PDF / WORD ---------------- */}
      {tab === 'library' && (
        <div className="space-y-5">
          {/* Zone d’importation */}
          <section className="rounded-lg border border-dashed border-[#93C5FD] bg-[#EFF6FF]/60 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  Importer un document PDF, Word (.docx) ou Texte
                </h2>
                <p className="mt-1 text-xs text-[#42556E]">
                  Le texte est extrait localement page par page pour garantir des citations vérifiables. Les PDF scannés peuvent être transcrits via OCR serveur sécurisé (max. 6 Mo). Taille maximale : 15 Mo.
                </p>
              </div>
              <div className="shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  onChange={(e) => void handleFileChosen(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap"
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {uploading ? 'Analyse du fichier...' : 'Choisir un fichier'}
                </button>
              </div>
            </div>

            {uploadError && (
              <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                {uploadError}
              </div>
            )}

            {pendingUpload && (
              <form
                onSubmit={(e) => void handleSaveUploadedDocument(e)}
                className="mt-5 space-y-4 rounded-lg border border-[#DCE3EE] bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0B1F3A]">
                      Fichier analysé : {pendingUpload.file.name}
                    </p>
                    <p className="text-xs text-[#526580] tabular-nums">
                      {pendingUpload.file_format.toUpperCase()} · {formatFileSize(pendingUpload.file.size)} ·{' '}
                      {pendingUpload.page_count} page(s)/section(s) · {pendingUpload.chunks.length} passage(s) prêt(s)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingUpload(null)}
                    className="rounded p-1 text-[#64748B] hover:bg-[#EFF3F8]"
                    aria-label="Annuler l’import"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {pendingUpload.needsOcr && (
                  <div className="flex flex-col gap-3 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      Ce PDF semble scanné (peu ou pas de texte extractible directement). Lancez la reconnaissance de texte (OCR) pour l’indexer dans la recherche documentaire.
                    </span>
                    <button
                      type="button"
                      disabled={ocrLoading || !geminiConfigured}
                      onClick={() => void handleRunOcr()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#112C52] disabled:opacity-50 whitespace-nowrap"
                    >
                      {ocrLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
                      {ocrLoading ? 'OCR en cours...' : 'Extraire par OCR'}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#0B1F3A]">Titre officiel *</label>
                    <input
                      type="text"
                      required
                      value={pendingUpload.title}
                      onChange={(e) => setPendingUpload({...pendingUpload, title: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">
                      Référence officielle (n° circulaire, décret…)
                    </label>
                    <input
                      type="text"
                      value={pendingUpload.reference_code}
                      onChange={(e) => setPendingUpload({...pendingUpload, reference_code: e.target.value})}
                      placeholder="Ex. Circulaire n° ..."
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Catégorie</label>
                    <select
                      value={pendingUpload.category}
                      onChange={(e) =>
                        setPendingUpload({...pendingUpload, category: e.target.value as DocumentCategory})
                      }
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                    >
                      {DOCUMENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Type de source</label>
                    <select
                      value={pendingUpload.source_type}
                      onChange={(e) =>
                        setPendingUpload({...pendingUpload, source_type: e.target.value as DocumentSourceType})
                      }
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                    >
                      {SOURCE_TYPES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Émetteur / Institution</label>
                    <input
                      type="text"
                      value={pendingUpload.issuer}
                      onChange={(e) => setPendingUpload({...pendingUpload, issuer: e.target.value})}
                      placeholder="Ex. MENA / DOB / DRENA"
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Année de publication</label>
                    <input
                      type="text"
                      value={pendingUpload.publication_year}
                      onChange={(e) => setPendingUpload({...pendingUpload, publication_year: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Mots-clés (séparés par virgules)</label>
                    <input
                      type="text"
                      value={pendingUpload.tags}
                      onChange={(e) => setPendingUpload({...pendingUpload, tags: e.target.value})}
                      placeholder="orientation, 3e, affectation..."
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#0B1F3A]">Résumé / Aperçu</label>
                    <textarea
                      rows={2}
                      value={pendingUpload.summary}
                      onChange={(e) => setPendingUpload({...pendingUpload, summary: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingUpload(null)}
                    className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#0B1F3A]"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    Enregistrer et indexer
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Filtres & Liste */}
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="Rechercher par titre, référence, émetteur ou mot-clé..."
                className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={libCategory}
              onChange={(e) => setLibCategory(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm sm:w-56"
            >
              <option value="all">Toutes catégories</option>
              {DOCUMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <section className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            {filteredDocs.length === 0 ? (
              <div className="p-10 text-center">
                <BookOpen className="mx-auto h-8 w-8 text-[#94A3B8]" />
                <p className="mt-3 text-sm font-medium text-[#0B1F3A]">
                  Aucun document dans votre bibliothèque
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Importez vos circulaires officielles, guides d’orientation ou rapports PDF/Word pour les interroger avec citations vérifiables.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E8EEF6]">
                {filteredDocs.map((d) => (
                  <div key={d.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <p className="truncate text-sm font-semibold text-[#0B1F3A]">{d.title}</p>
                        <span className="font-mono text-[11px] uppercase text-[#526580]">
                          {d.file_format} · {formatFileSize(d.file_size_bytes)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#526580] tabular-nums">
                        {d.category}
                        {d.reference_code ? ` · Réf. ${d.reference_code}` : ''}
                        {d.issuer ? ` · ${d.issuer}` : ''}
                        {d.publication_year ? ` (${d.publication_year})` : ''} · {d.page_count} p./sect. ·{' '}
                        {d.chunk_count} passage(s) · {formatDateFr(d.updated_at)}
                      </p>
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        {d.has_embeddings
                          ? 'Indexation sémantique active (RAG hybride)'
                          : d.is_indexed
                          ? 'Indexation lexicale locale active'
                          : 'Aucun passage texte extrait'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!d.has_embeddings && d.is_indexed && (
                        <button
                          type="button"
                          disabled={indexingDocId === d.id || !geminiConfigured}
                          onClick={() => void handleVectorizeDocument(d)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] hover:bg-[#DBEAFE] disabled:opacity-50"
                        >
                          {indexingDocId === d.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          Vectoriser (RAG)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleOpenPreview(d)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Passages
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(d)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] px-2.5 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
                        aria-label={`Supprimer ${d.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modale d’aperçu des passages indexés */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8EEF6] px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-semibold text-[#0B1F3A]">
                  {previewDoc.title}
                </h3>
                <p className="text-xs text-[#526580] tabular-nums">
                  {previewDoc.reference_code ? `Réf. ${previewDoc.reference_code} · ` : ''}
                  {previewChunks.length} passage(s) extrait(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8]"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {previewChunks.length === 0 ? (
                <p className="text-sm text-[#64748B]">Aucun passage texte disponible pour ce document.</p>
              ) : (
                previewChunks.map((ch) => (
                  <div key={ch.id} className="rounded-md border border-[#E8EEF6] bg-[#F8FAFC] p-3 text-xs">
                    <p className="font-mono text-[11px] font-medium text-[#1D4ED8]">
                      {ch.page_label} · Extrait #{ch.chunk_index + 1}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line leading-relaxed text-[#334155]">
                      {ch.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce document ?"
        description={
          deleteTarget
            ? `Le document « ${deleteTarget.title} » et ses ${deleteTarget.chunk_count} passage(s) indexé(s) seront retirés de la bibliothèque RAG.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
