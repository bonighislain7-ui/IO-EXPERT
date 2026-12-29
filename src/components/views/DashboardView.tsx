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
  ArrowRight,
  Briefcase,
  Building2,
  CalendarCheck2,
  Compass,
  FileText,
  GraduationCap,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import {formatDateFr, formatDateTimeFr, formatNumberFr} from '../../lib/format';
import {isFirebaseConfigured} from '../../lib/firebase';
import {isSupabaseConfigured} from '../../lib/supabase';
import type {
  AcademicYear,
  AuditLogEntry,
  Establishment,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  NavSection,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  ReorientationRequest,
  SchoolClass,
  ServiceHealth,
  Student,
} from '../../types/domain';

interface DashboardViewProps {
  profile: InspectorProfile;
  academicYears: AcademicYear[];
  establishments: Establishment[];
  classes: SchoolClass[];
  students: Student[];
  interviews: Interview[];
  followups: InterviewFollowup[];
  orientationChoices: OrientationChoice[];
  orientationDecisions: OrientationDecision[];
  reorientations: ReorientationRequest[];
  occupationsCount: number;
  trainingProgramsCount: number;
  activities: ProfessionalActivity[];
  reportsCount: number;
  documentsCount: number;
  chunksCount: number;
  pendingSyncCount: number;
  auditLogs: AuditLogEntry[];
  serviceHealth: ServiceHealth;
  onNavigate: (section: NavSection) => void;
  onTriggerSync: () => void;
  syncing: boolean;
}

export function DashboardView({
  profile,
  academicYears,
  establishments,
  classes,
  students,
  interviews,
  followups,
  orientationChoices,
  orientationDecisions,
  reorientations,
  occupationsCount,
  trainingProgramsCount,
  activities,
  reportsCount,
  documentsCount,
  chunksCount,
  pendingSyncCount,
  auditLogs,
  serviceHealth,
  onNavigate,
  onTriggerSync,
  syncing,
}: DashboardViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? null;
  const activeYearClasses = activeYear
    ? classes.filter((c) => c.academic_year_id === activeYear.id)
    : classes;

  const totalBoys = activeYearClasses.reduce((sum, c) => sum + c.boys_count, 0);
  const totalGirls = activeYearClasses.reduce((sum, c) => sum + c.girls_count, 0);
  const totalStudents = totalBoys + totalGirls;
  const distinctDrenaCount = new Set(establishments.map((e) => e.drena)).size;

  const studentGirls = students.filter((s) => s.gender === 'F').length;
  const studentBoys = students.filter((s) => s.gender === 'M').length;
  const doneInterviews = interviews.filter((iv) => iv.status === 'Réalisé').length;
  const plannedInterviews = interviews.filter((iv) => iv.status === 'Planifié').length;
  const openFollowups = followups
    .filter((f) => !f.is_resolved && f.next_due_date)
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));

  const officialDecisions = orientationDecisions.filter(
    (d) => d.decision_stage === 'Décision officielle'
  );
  const proposalsCount = orientationDecisions.length - officialDecisions.length;
  const pendingReorientations = reorientations.filter(
    (r) => r.status === 'En étude' || r.status === 'Complément requis'
  ).length;
  const rank1Choices = orientationChoices.filter((c) => c.choice_rank === 1);
  const rank1Concordant = rank1Choices.filter((choice) =>
    officialDecisions.some(
      (dec) =>
        dec.student_id === choice.student_id &&
        dec.proposed_series_or_program.trim().toLowerCase() ===
          choice.target_series_or_program.trim().toLowerCase()
    )
  ).length;
  const concordanceRate =
    rank1Choices.length > 0 ? Math.round((rank1Concordant / rank1Choices.length) * 100) : null;

  const doneActivities = activities.filter((a) => a.status === 'Réalisée').length;
  const totalParticipants = activities.reduce((sum, a) => sum + a.participants_count, 0);

  // Données graphiques réelles calculées depuis IndexedDB
  const levelMap = new Map<string, {level: string; garcons: number; filles: number; classes: number}>();
  for (const c of activeYearClasses) {
    const existing = levelMap.get(c.level) ?? {level: c.level, garcons: 0, filles: 0, classes: 0};
    existing.garcons += c.boys_count;
    existing.filles += c.girls_count;
    existing.classes += 1;
    levelMap.set(c.level, existing);
  }
  const levelChartData = Array.from(levelMap.values());

  const estChartData = establishments.slice(0, 8).map((e) => {
    const estClasses = activeYearClasses.filter((c) => c.establishment_id === e.id);
    const enrolled = estClasses.reduce((s, c) => s + c.boys_count + c.girls_count, 0);
    return {
      name: e.name.length > 18 ? `${e.name.slice(0, 18)}…` : e.name,
      capacite: e.capacity,
      effectif: enrolled,
    };
  });

  const displayName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email;

  return (
    <div className="space-y-8">
      {/* En-tête éditorial */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            {profile.drena || 'DRENA non renseignée'} · {activeYear ? `Année ${activeYear.label}` : 'Aucune année active'} · Africa/Abidjan
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0B1F3A]">
            Tableau de bord — {displayName}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onTriggerSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] transition-colors hover:bg-[#EFF3F8] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronisation...' : `Synchroniser (${pendingSyncCount})`}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('establishments')}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            Gérer les établissements
          </button>
        </div>
      </div>

      {/* KPI Principaux (grille plate, élévation simple) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Établissements</span>
            <Building2 className="h-4 w-4" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(establishments.length)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {distinctDrenaCount} DRENA couverte(s)
          </p>
        </div>

        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Classes configurées</span>
            <GraduationCap className="h-4 w-4" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(activeYearClasses.length)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {activeYear ? `Année ${activeYear.label}` : 'Toutes années confondues'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Dossiers élèves</span>
            <Users className="h-4 w-4" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(students.length)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {students.length > 0
              ? `${studentGirls} F · ${studentBoys} G enregistrés`
              : `${formatNumberFr(totalStudents)} en effectif classes`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('interviews')}
          className="rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Entretiens & suivis</span>
            <MessageSquareText className="h-4 w-4" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(interviews.length)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {doneInterviews} réalisé(s) · {plannedInterviews} planifié(s) · {openFollowups.length} rappel(s)
          </p>
        </button>
      </section>

      {/* Synthèse Orientation scolaire & professionnelle */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('orientation')}
          className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Orientation scolaire</span>
            <Compass className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <p className="font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
              {formatNumberFr(officialDecisions.length)}{' '}
              <span className="font-sans text-xs font-normal text-[#64748B]">
                décision(s) officielle(s)
              </span>
            </p>
            {concordanceRate !== null && (
              <span className="text-xs font-medium text-[#1D4ED8] tabular-nums">
                {concordanceRate}% concordance vœu n°1
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {orientationChoices.length} vœu(x) · {proposalsCount} recommandation(s) / proposition(s) ·{' '}
            {pendingReorientations} réorientation(s) en cours
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('careers')}
          className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Orientation professionnelle (Métiers & formations)</span>
            <Briefcase className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <p className="font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
              {formatNumberFr(occupationsCount)}{' '}
              <span className="font-sans text-xs font-normal text-[#64748B]">métier(s)</span>
            </p>
            <p className="font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
              {formatNumberFr(trainingProgramsCount)}{' '}
              <span className="font-sans text-xs font-normal text-[#64748B]">filière(s)</span>
            </p>
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Répertoire des professions, écoles de formation, coûts FCFA et débouchés CI
          </p>
        </button>
      </section>

      {/* Synthèse Activités professionnelles & Production de rapports */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('activities')}
          className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Activités professionnelles</span>
            <CalendarCheck2 className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <p className="font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
              {formatNumberFr(activities.length)}{' '}
              <span className="font-sans text-xs font-normal text-[#64748B]">
                activité(s)
              </span>
            </p>
            <span className="text-xs font-medium text-[#1D4ED8] tabular-nums">
              {formatNumberFr(totalParticipants)} participant(s) touché(s)
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {doneActivities} réalisée(s) · Séances d’information, journées carrières, réunions et conférences
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40"
        >
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Production de rapports officiels</span>
            <FileText className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <p className="font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
              {formatNumberFr(reportsCount)}{' '}
              <span className="font-sans text-xs font-normal text-[#64748B]">
                rapport(s) produit(s)
              </span>
            </p>
            <span className="text-xs font-medium text-[#1D4ED8]">
              10 modèles officiels CI
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Données réelles uniquement · Édition manuelle, tableaux, graphiques, export Word (.docx) et PDF
          </p>
        </button>
      </section>

      {/* Accès Assistant rédactionnel & Documentation RAG */}
      <section>
        <button
          type="button"
          onClick={() => onNavigate('assistant')}
          className="flex w-full flex-col gap-2 rounded-lg border border-[#DCE3EE] bg-white p-5 text-left transition-colors hover:border-[#1D4ED8]/40 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <div className="flex items-center gap-2 text-[#526580]">
              <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
              <span className="text-xs font-medium">
                Assistant rédactionnel & Recherche documentaire (RAG)
              </span>
            </div>
            <p className="mt-1.5 text-sm text-[#0B1F3A]">
              Rédaction institutionnelle humanisée, analyse statistique, synthèse d’activités, recommandations et interrogation de vos documents PDF/Word avec sources vérifiables.
            </p>
          </div>
          <div className="flex items-center gap-5 shrink-0 font-mono text-xs text-[#526580] tabular-nums">
            <span>
              <strong className="text-lg font-semibold text-[#0B1F3A]">
                {formatNumberFr(documentsCount)}
              </strong>{' '}
              doc(s)
            </span>
            <span>
              <strong className="text-lg font-semibold text-[#0B1F3A]">
                {formatNumberFr(chunksCount)}
              </strong>{' '}
              passage(s)
            </span>
          </div>
        </button>
      </section>

      {/* Graphiques Recharts */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Effectifs par niveau (Filles / Garçons)
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Calculé dynamiquement à partir des classes enregistrées
              </p>
            </div>
          </div>

          <div className="mt-6 h-64">
            {levelChartData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                <p className="text-sm font-medium text-[#0B1F3A]">Aucune classe enregistrée</p>
                <p className="mt-1 max-w-xs text-xs text-[#64748B]">
                  Ajoutez une année scolaire, un établissement et des classes pour afficher la répartition réelle des effectifs.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('classes')}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:underline"
                >
                  Créer une classe
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={levelChartData} margin={{top: 8, right: 8, left: -12, bottom: 0}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="level" tick={{fill: '#526580', fontSize: 12}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                  <YAxis tick={{fill: '#526580', fontSize: 12}} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #DCE3EE',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="filles" name="Filles" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="garcons" name="Garçons" fill="#0B1F3A" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Effectif saisi et capacité par établissement
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Comparaison directe entre la capacité déclarée et les classes saisies
            </p>
          </div>

          <div className="mt-6 h-64">
            {estChartData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                <p className="text-sm font-medium text-[#0B1F3A]">Aucun établissement enregistré</p>
                <p className="mt-1 max-w-xs text-xs text-[#64748B]">
                  Enregistrez vos lycées, collèges et établissements techniques de la DRENA.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('establishments')}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4ED8] hover:underline"
                >
                  Ajouter un établissement
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={estChartData} margin={{top: 8, right: 8, left: -12, bottom: 0}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{fill: '#526580', fontSize: 11}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                  <YAxis tick={{fill: '#526580', fontSize: 12}} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #DCE3EE',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="capacite" name="Capacité" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="effectif" name="Effectif saisi" fill="#2563EB" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Activités récentes & État réel des services externes */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 rounded-lg border border-[#DCE3EE] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Journal d’activité récent
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Voir tout
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E8EEF6]">
            {auditLogs.length === 0 ? (
              <p className="py-6 text-sm text-[#64748B]">
                Aucune opération enregistrée pour le moment.
              </p>
            ) : (
              auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-[#0F1E33]">{log.summary}</p>
                    <p className="text-xs text-[#64748B]">
                      {log.action} · {log.entity_table}
                    </p>
                  </div>
                  <span className="text-xs text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
                    {formatDateTimeFr(log.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="xl:col-span-5 rounded-lg border border-[#DCE3EE] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              État réel des services
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Configurer
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E8EEF6] text-sm">
            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-[#0B1F3A]">Base locale IndexedDB (Dexie)</p>
                <p className="text-xs text-[#64748B]">Persistance hors ligne prioritaire</p>
              </div>
              <span className="text-xs font-medium text-[#16A34A] whitespace-nowrap">Opérationnelle</span>
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-[#0B1F3A]">Firebase Cloud (Firestore / Auth)</p>
                <p className="text-xs text-[#64748B]">Synchronisation sécurisée par compte Google</p>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  isFirebaseConfigured ? 'text-[#16A34A]' : 'text-[#B45309]'
                }`}
              >
                {isFirebaseConfigured ? 'Configuré' : 'Non configuré'}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-[#0B1F3A]">Supabase Cloud (PostgreSQL / Auth)</p>
                <p className="text-xs text-[#64748B]">Migrations SQL et RLS prêtes</p>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  isSupabaseConfigured ? 'text-[#16A34A]' : 'text-[#B45309]'
                }`}
              >
                {isSupabaseConfigured ? 'Configuré' : 'Non configuré'}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-[#0B1F3A]">API Gemini (fonction serveur)</p>
                <p className="text-xs text-[#64748B]">Route /api/gemini/assist</p>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  serviceHealth.geminiConfigured ? 'text-[#16A34A]' : 'text-[#B45309]'
                }`}
              >
                {serviceHealth.geminiConfigured ? 'Clé détectée' : 'Non configurée'}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-[#0B1F3A]">Paiement Wave (serveur)</p>
                <p className="text-xs text-[#64748B]">Webhook signé requis</p>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  serviceHealth.waveConfigured ? 'text-[#16A34A]' : 'text-[#B45309]'
                }`}
              >
                {serviceHealth.waveConfigured ? 'Configuré' : 'Non configuré'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Rappels réels d'échéances de suivis */}
      {openFollowups.length > 0 && (
        <section className="rounded-lg border border-[#DCE3EE] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Rappels et suivis d’entretiens à venir ({openFollowups.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('interviews')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Ouvrir les entretiens
            </button>
          </div>
          <div className="mt-4 divide-y divide-[#E8EEF6]">
            {openFollowups.slice(0, 5).map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <p className="truncate text-[#0F1E33]">{f.action_taken}</p>
                <span className="font-mono text-xs text-[#B45309] tabular-nums whitespace-nowrap shrink-0">
                  Échéance {formatDateFr(f.next_due_date)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rappel de mise en route Phase 1 */}
      {academicYears.length === 0 || establishments.length === 0 ? (
        <section className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-5">
          <h3 className="font-display text-sm font-semibold text-[#0B1F3A]">
            Prochaines étapes pour démarrer votre espace Phase 1
          </h3>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#1E3A8A]">
            <button
              type="button"
              onClick={() => onNavigate('academic-years')}
              className="font-medium underline underline-offset-4 hover:text-[#0B1F3A]"
            >
              1. Créer l’année scolaire active ({academicYears.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('establishments')}
              className="font-medium underline underline-offset-4 hover:text-[#0B1F3A]"
            >
              2. Ajouter vos établissements ({establishments.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="font-medium underline underline-offset-4 hover:text-[#0B1F3A]"
            >
              3. Configurer les classes ({classes.length})
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
