import {formatDateFr, formatFcfa, formatNumberFr} from './format';
import type {
  AcademicYear,
  Assignment,
  Establishment,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  ReorientationRequest,
  ReportHeaderConfig,
  ReportSection,
  ReportTable,
  ReportType,
  SchoolClass,
  SchoolResult,
  Student,
  TrainingProgram,
} from '../types/domain';

export interface BuiltInReportTemplate {
  id: string;
  report_type: ReportType;
  name: string;
  category: string;
  description: string;
  default_title: string;
  default_period: string;
  sections_outline: {title: string; guidance: string}[];
}

export const BUILTIN_REPORT_TEMPLATES: BuiltInReportTemplate[] = [
  {
    id: 'builtin-rentree',
    report_type: 'rentree',
    name: 'Rapport de rentrée scolaire',
    category: 'Pilotage',
    description:
      'État des lieux initial des établissements, classes, effectifs F/G, capacité d’accueil et priorités d’action de l’année scolaire.',
    default_title: 'Rapport de rentrée scolaire',
    default_period: 'Rentrée scolaire',
    sections_outline: [
      {title: '1. Contexte et périmètre d’intervention', guidance: 'Présentez la DRENA, le calendrier de rentrée et les établissements suivis.'},
      {title: '2. Établissements et capacités d’accueil', guidance: 'Analysez la couverture par type d’établissement et par secteur.'},
      {title: '3. Effectifs scolarisés et parité filles / garçons', guidance: 'Commentez la répartition réelle des classes et effectifs enregistrés.'},
      {title: '4. Besoins prioritaires et plan d’action', guidance: 'Précisez les besoins constatés et les actions planifiées (sans inventer de chiffres).'},
    ],
  },
  {
    id: 'builtin-diagnostic',
    report_type: 'diagnostic',
    name: 'Rapport diagnostic d’orientation',
    category: 'Analyse',
    description:
      'Diagnostic fondé sur les dossiers élèves, résultats scolaires saisis, projets d’orientation et situations de vigilance.',
    default_title: 'Rapport diagnostic scolaire et d’orientation',
    default_period: 'Diagnostic initial',
    sections_outline: [
      {title: '1. Profil des dossiers élèves enregistrés', guidance: 'Synthèse des statuts scolaires, redoublements et boursiers.'},
      {title: '2. Analyse des résultats scolaires saisis', guidance: 'Moyennes observées et matières ou niveaux demandant une vigilance.'},
      {title: '3. Projets et besoins d’accompagnement', guidance: 'Constats issus des entretiens et vœux déjà exprimés.'},
      {title: '4. Recommandations opérationnelles', guidance: 'Mesures de remédiation et d’information ciblées.'},
    ],
  },
  {
    id: 'builtin-entretiens',
    report_type: 'entretiens',
    name: 'Rapport des entretiens',
    category: 'Accompagnement',
    description:
      'Bilan quantitatif et thématique des entretiens individuels, collectifs, parents et téléphoniques (données non nominatives).',
    default_title: 'Rapport bilan des entretiens d’orientation',
    default_period: 'Période en cours',
    sections_outline: [
      {title: '1. Répartition des entretiens par type et statut', guidance: 'Commentez le volume réalisé par rapport au planifié.'},
      {title: '2. Durée moyenne et couverture par établissement', guidance: 'Analysez la charge d’entretien sur les établissements suivis.'},
      {title: '3. Suivis et échéances en cours', guidance: 'Point sur les rappels résolus et en attente (sans révéler de contenu confidentiel).'},
      {title: '4. Recommandations de suivi', guidance: 'Priorités pour la période suivante.'},
    ],
  },
  {
    id: 'builtin-suivi-eleves',
    report_type: 'suivi_eleves',
    name: 'Rapport de suivi des élèves',
    category: 'Accompagnement',
    description:
      'Suivi des élèves enregistrés : statuts de scolarisation, redoublants, boursiers, résultats disponibles et suivis d’entretien.',
    default_title: 'Rapport de suivi des élèves',
    default_period: 'Suivi périodique',
    sections_outline: [
      {title: '1. Effectif suivi et statuts de scolarisation', guidance: 'Analyse des élèves actifs, transférés, réorientés ou diplômés.'},
      {title: '2. Situations particulières (redoublement, bourses)', guidance: 'Indicateurs agrégés issus des fiches élèves.'},
      {title: '3. État des résultats et des accompagnements', guidance: 'Couverture des saisies trimestrielles et des entretiens.'},
      {title: '4. Mesures d’accompagnement proposées', guidance: 'Actions de soutien pédagogique, social ou parental.'},
    ],
  },
  {
    id: 'builtin-activites-info',
    report_type: 'activites_info',
    name: 'Rapport des activités d’information',
    category: 'Information',
    description:
      'Compte rendu consolidé des réunions, séances d’information, conférences, interventions en classe et ateliers réalisés.',
    default_title: 'Rapport des activités d’information et de sensibilisation',
    default_period: 'Période en cours',
    sections_outline: [
      {title: '1. Synthèse des activités menées', guidance: 'Bilan par type d’activité et par statut.'},
      {title: '2. Participation et publics touchés', guidance: 'Volume de participants enregistrés (filles / garçons lorsque renseigné).'},
      {title: '3. Retours, résultats et difficultés observées', guidance: 'Complétez avec vos observations de terrain.'},
      {title: '4. Perspectives et recommandations', guidance: 'Prochaines interventions à programmer.'},
    ],
  },
  {
    id: 'builtin-journees-carrieres',
    report_type: 'journees_carrieres',
    name: 'Rapport des journées carrières',
    category: 'Information',
    description:
      'Bilan spécifique des journées carrières, forums métiers et présentations de filières en Côte d’Ivoire.',
    default_title: 'Rapport des journées carrières',
    default_period: 'Édition annuelle',
    sections_outline: [
      {title: '1. Organisation et déroulement des journées carrières', guidance: 'Synthèse des éditions enregistrées dans les activités professionnelles.'},
      {title: '2. Mobilisation des élèves et des partenaires', guidance: 'Effectifs présents et publics ciblés.'},
      {title: '3. Métiers et filières mis en avant', guidance: 'Référencement des fiches métiers et formations de votre répertoire.'},
      {title: '4. Enseignements et recommandations', guidance: 'Axes d’amélioration pour les prochaines éditions.'},
    ],
  },
  {
    id: 'builtin-orientation',
    report_type: 'orientation',
    name: 'Rapport d’orientation scolaire',
    category: 'Orientation',
    description:
      'Comparaison rigoureuse entre vœux élèves, recommandations/propositions et décisions officielles validées, plus réorientations.',
    default_title: 'Rapport d’orientation scolaire',
    default_period: 'Session d’orientation',
    sections_outline: [
      {title: '1. Vœux exprimés par les élèves et familles', guidance: 'Répartition réelle des vœux par filière et par rang.'},
      {title: '2. Recommandations, propositions et décisions officielles', guidance: 'Distinction stricte entre avis consultatifs et décisions officielles validées.'},
      {title: '3. Concordance vœux / décisions officielles', guidance: 'Taux calculé uniquement sur les couples vœu n°1 / décision officielle disponibles.'},
      {title: '4. Demandes de réorientation', guidance: 'État d’avancement et principaux motifs enregistrés.'},
    ],
  },
  {
    id: 'builtin-affectations',
    report_type: 'affectations',
    name: 'Rapport des affectations',
    category: 'Orientation',
    description:
      'Suivi des affectations par statut, confirmation d’inscription, répartition par DRENA et recours signalés.',
    default_title: 'Rapport de suivi des affectations',
    default_period: 'Rentrée / Affectations',
    sections_outline: [
      {title: '1. Bilan global des affectations', guidance: 'Répartition par statut (affecté, confirmé, en attente, recours, reporté).'},
      {title: '2. Répartition par DRENA et établissements d’accueil', guidance: 'Analyse des flux enregistrés.'},
      {title: '3. Confirmations d’inscription et recours', guidance: 'Points d’attention à traiter avec la direction ou la commission.'},
      {title: '4. Recommandations', guidance: 'Mesures de régulation et d’accompagnement.'},
    ],
  },
  {
    id: 'builtin-trimestriel',
    report_type: 'trimestriel',
    name: 'Bilan trimestriel d’activité',
    category: 'Bilans',
    description:
      'Synthèse trimestrielle complète regroupant classes, dossiers élèves, entretiens, activités, orientation et affectations.',
    default_title: 'Bilan trimestriel d’activités d’orientation',
    default_period: 'Trimestre 1',
    sections_outline: [
      {title: '1. Indicateurs clés du trimestre', guidance: 'Vue d’ensemble issue exclusivement des données saisies.'},
      {title: '2. Entretiens et accompagnement des élèves', guidance: 'Synthèse des entretiens et rappels de suivi.'},
      {title: '3. Activités professionnelles et d’information', guidance: 'Activités réalisées et participation globale.'},
      {title: '4. Orientation, affectations et priorités', guidance: 'Décisions enregistrées et objectifs du trimestre suivant.'},
    ],
  },
  {
    id: 'builtin-annuel',
    report_type: 'annuel',
    name: 'Rapport annuel d’activités',
    category: 'Bilans',
    description:
      'Rapport annuel complet à l’attention de la DRENA / hiérarchie : synthèse chiffrée, orientation, activités, métiers et perspectives.',
    default_title: 'Rapport annuel d’activités de l’Inspecteur d’Orientation',
    default_period: 'Annuel',
    sections_outline: [
      {title: '1. Présentation générale et couverture territoriale', guidance: 'DRENA, établissements suivis, classes et effectifs scolarisés.'},
      {title: '2. Bilan des entretiens et suivis confidentiels', guidance: 'Statistiques agrégées sans données nominatives sensibles.'},
      {title: '3. Activités professionnelles et journées carrières', guidance: 'Récapitulatif annuel de toutes les interventions enregistrées.'},
      {title: '4. Orientation scolaire, réorientations et affectations', guidance: 'Distinction claire entre vœux, propositions et décisions officielles.'},
      {title: '5. Ressources métiers et formations mobilisées', guidance: 'État du répertoire métiers / filières / coûts indicatifs en FCFA.'},
      {title: '6. Difficultés rencontrées, acquis et perspectives', guidance: 'Analyse qualitative rédigée par l’Inspecteur d’Orientation.'},
    ],
  },
];

export interface RealDataSnapshot {
  profile: InspectorProfile;
  academicYear: AcademicYear | null;
  establishment: Establishment | null;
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
}

const NO_DATA = 'Aucune donnée enregistrée dans IO EXPERT pour ce périmètre.';

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function buildDefaultHeader(
  profile: InspectorProfile,
  establishment: Establishment | null
): ReportHeaderConfig {
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email;
  return {
    republic_line: 'RÉPUBLIQUE DE CÔTE D’IVOIRE',
    motto_line: 'Union - Discipline - Travail',
    ministry_line: 'MINISTÈRE DE L’ÉDUCATION NATIONALE ET DE L’ALPHABÉTISATION',
    drena_line: profile.drena || establishment?.drena || 'DRENA à préciser',
    service_line: profile.cio_antenna || 'Centre d’Information et d’Orientation (CIO)',
    city: establishment?.city || 'Abidjan',
    report_date: new Date().toISOString().slice(0, 10),
    recipient: 'Madame / Monsieur le Directeur Régional de l’Éducation Nationale et de l’Alphabétisation',
    signatory_name: fullName,
    signatory_title: profile.title || "Inspecteur d'Orientation",
    signatory_matricule: profile.matricule || '',
    show_page_numbers: true,
    accent_color: '#0B1F3A',
  };
}

function countBy<T>(items: T[], getKey: (item: T) => string): {label: string; value: number}[] {
  const map = new Map<string, number>();
  for (const item of items) {
    const k = getKey(item) || 'Non renseigné';
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, value]) => ({label, value}))
    .sort((a, b) => b.value - a.value);
}

function sumBy<T>(
  items: T[],
  getKey: (item: T) => string,
  getVal: (item: T) => number
): {label: string; value: number}[] {
  const map = new Map<string, number>();
  for (const item of items) {
    const k = getKey(item) || 'Non renseigné';
    map.set(k, (map.get(k) ?? 0) + getVal(item));
  }
  return Array.from(map.entries())
    .map(([label, value]) => ({label, value}))
    .sort((a, b) => b.value - a.value);
}

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

/**
 * Construit les sections d'un rapport à partir des seules données réellement enregistrées.
 * Ne génère jamais de faux chiffres ni de contenus fictifs.
 */
export function buildReportSectionsFromRealData(
  reportType: ReportType,
  snapshot: RealDataSnapshot,
  customOutline?: {title: string; guidance: string}[]
): ReportSection[] {
  const yearId = snapshot.academicYear?.id;
  const estId = snapshot.establishment?.id ?? null;

  const ests = estId
    ? snapshot.establishments.filter((e) => e.id === estId)
    : snapshot.establishments;
  const classes = snapshot.classes.filter(
    (c) => (!yearId || c.academic_year_id === yearId) && (!estId || c.establishment_id === estId)
  );
  const students = snapshot.students.filter(
    (s) => (!yearId || !s.academic_year_id || s.academic_year_id === yearId) && (!estId || s.establishment_id === estId)
  );
  const studentIds = new Set(students.map((s) => s.id));
  const results = snapshot.schoolResults.filter(
    (r) => (!yearId || r.academic_year_id === yearId) && (!estId || studentIds.has(r.student_id))
  );
  const interviews = snapshot.interviews.filter(
    (iv) => (!yearId || iv.academic_year_id === yearId) && (!estId || iv.establishment_id === estId)
  );
  const interviewIds = new Set(interviews.map((iv) => iv.id));
  const followups = snapshot.followups.filter((f) => interviewIds.has(f.interview_id));
  const choices = snapshot.choices.filter(
    (c) => (!yearId || c.academic_year_id === yearId) && (!estId || studentIds.has(c.student_id))
  );
  const decisions = snapshot.decisions.filter(
    (d) => (!yearId || d.academic_year_id === yearId) && (!estId || studentIds.has(d.student_id))
  );
  const assignments = snapshot.assignments.filter(
    (a) => (!yearId || a.academic_year_id === yearId) && (!estId || studentIds.has(a.student_id))
  );
  const reorientations = snapshot.reorientations.filter(
    (r) => (!yearId || r.academic_year_id === yearId) && (!estId || studentIds.has(r.student_id))
  );
  const activities = snapshot.activities.filter(
    (a) => (!yearId || a.academic_year_id === yearId) && (!estId || a.establishment_id === estId)
  );

  const totalBoysClasses = classes.reduce((s, c) => s + c.boys_count, 0);
  const totalGirlsClasses = classes.reduce((s, c) => s + c.girls_count, 0);
  const totalStudentsClasses = totalBoysClasses + totalGirlsClasses;
  const totalCapacityEst = ests.reduce((s, e) => s + e.capacity, 0);

  const avgValues = results
    .map((r) => r.general_average ?? r.score)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const overallAvg = averageOf(avgValues);

  const officialDecisions = decisions.filter((d) => d.decision_stage === 'Décision officielle');
  const proposalsOnly = decisions.filter((d) => d.decision_stage !== 'Décision officielle');
  const rank1Choices = choices.filter((c) => c.choice_rank === 1);
  const rank1Matched = rank1Choices.filter((ch) =>
    officialDecisions.some(
      (dec) =>
        dec.student_id === ch.student_id &&
        dec.proposed_series_or_program.trim().toLowerCase() ===
          ch.target_series_or_program.trim().toLowerCase()
    )
  ).length;
  const concordancePct =
    rank1Choices.length > 0 && officialDecisions.length > 0
      ? Math.round((rank1Matched / rank1Choices.length) * 100)
      : null;

  const totalParticipants = activities.reduce((s, a) => s + a.participants_count, 0);
  const scopeText = snapshot.establishment
    ? `Établissement ciblé : ${snapshot.establishment.name} (${snapshot.establishment.drena})`
    : `Périmètre : ensemble des établissements suivis (${ests.length})`;
  const yearText = snapshot.academicYear ? `Année scolaire : ${snapshot.academicYear.label}` : 'Année scolaire : toutes années enregistrées';

  const makeEstTable = (): ReportTable => ({
    id: makeId('tbl'),
    caption: 'Établissements suivis et capacités d’accueil',
    headers: ['Établissement', 'DRENA', 'Type', 'Secteur', 'Capacité'],
    rows: ests.map((e) => [e.name, e.drena, e.establishment_type, e.sector, formatNumberFr(e.capacity)]),
  });

  const makeClassLevelTable = (): ReportTable => {
    const map = new Map<string, {classes: number; girls: number; boys: number}>();
    for (const c of classes) {
      const cur = map.get(c.level) ?? {classes: 0, girls: 0, boys: 0};
      cur.classes += 1;
      cur.girls += c.girls_count;
      cur.boys += c.boys_count;
      map.set(c.level, cur);
    }
    return {
      id: makeId('tbl'),
      caption: 'Répartition des classes et effectifs par niveau',
      headers: ['Niveau', 'Nb classes', 'Filles', 'Garçons', 'Total'],
      rows: Array.from(map.entries()).map(([lvl, v]) => [
        lvl,
        String(v.classes),
        formatNumberFr(v.girls),
        formatNumberFr(v.boys),
        formatNumberFr(v.girls + v.boys),
      ]),
    };
  };

  const makeInterviewsTable = (): ReportTable => {
    const types = countBy(interviews, (i) => i.interview_type);
    return {
      id: makeId('tbl'),
      caption: 'Entretiens enregistrés par type',
      headers: ['Type d’entretien', 'Total', 'Réalisés', 'Planifiés', 'Reportés / Annulés'],
      rows: types.map((t) => {
        const sub = interviews.filter((i) => i.interview_type === t.label);
        return [
          t.label,
          String(sub.length),
          String(sub.filter((i) => i.status === 'Réalisé').length),
          String(sub.filter((i) => i.status === 'Planifié').length),
          String(sub.filter((i) => i.status === 'Reporté' || i.status === 'Annulé').length),
        ];
      }),
    };
  };

  const makeActivitiesTable = (list: ProfessionalActivity[], caption = 'Récapitulatif des activités enregistrées'): ReportTable => ({
    id: makeId('tbl'),
    caption,
    headers: ['Date', 'Type', 'Intitulé', 'Public cible', 'Participants', 'Statut'],
    rows: list.map((a) => [
      formatDateFr(a.activity_date),
      a.activity_type,
      a.title,
      a.target_audience || '—',
      formatNumberFr(a.participants_count),
      a.status,
    ]),
  });

  const makeStudentsSummaryTable = (): ReportTable => {
    const byStatus = countBy(students, (s) => s.enrollment_status);
    return {
      id: makeId('tbl'),
      caption: 'Dossiers élèves par statut de scolarisation',
      headers: ['Statut', 'Effectif', 'Filles', 'Garçons'],
      rows: byStatus.map((row) => {
        const sub = students.filter((s) => s.enrollment_status === row.label);
        return [
          row.label,
          String(sub.length),
          String(sub.filter((s) => s.gender === 'F').length),
          String(sub.filter((s) => s.gender === 'M').length),
        ];
      }),
    };
  };

  const makeOrientationComparisonTable = (): ReportTable => ({
    id: makeId('tbl'),
    caption: 'Synthèse vœux, recommandations/propositions et décisions officielles',
    headers: ['Catégorie', 'Nombre enregistré'],
    rows: [
      ['Vœux exprimés (tous rangs)', String(choices.length)],
      ['Vœux de rang 1', String(rank1Choices.length)],
      ['Recommandations Inspecteur & Propositions Conseil', String(proposalsOnly.length)],
      ['Décisions officielles enregistrées', String(officialDecisions.length)],
      ['Décisions officielles validées', String(officialDecisions.filter((d) => d.decision_status === 'Validée').length)],
      ['Concordance vœu n°1 / décision officielle', concordancePct !== null ? `${concordancePct}% (${rank1Matched}/${rank1Choices.length})` : 'Données insuffisantes'],
      ['Demandes de réorientation', String(reorientations.length)],
    ],
  });

  const makeAssignmentsTable = (): ReportTable => {
    const byStatus = countBy(assignments, (a) => a.assignment_status);
    return {
      id: makeId('tbl'),
      caption: 'Suivi des affectations par statut',
      headers: ['Statut d’affectation', 'Nombre', 'Inscriptions confirmées'],
      rows: byStatus.map((row) => {
        const sub = assignments.filter((a) => a.assignment_status === row.label);
        return [
          row.label,
          String(sub.length),
          String(sub.filter((a) => a.registration_confirmed).length),
        ];
      }),
    };
  };

  const buildStandardSections = (): ReportSection[] => {
    switch (reportType) {
      case 'rentree':
        return [
          {
            id: makeId('sec'),
            title: '1. Contexte et périmètre d’intervention',
            body: `${yearText}. ${scopeText}.\n\nDonnées constatées : ${ests.length} établissement(s), ${classes.length} classe(s) configurée(s) et ${formatNumberFr(totalStudentsClasses)} élève(s) comptabilisés dans les classes (capacité déclarée cumulée : ${formatNumberFr(totalCapacityEst)} places).\n\n[Complétez ici vos observations sur le déroulement de la rentrée.]`,
            tables: [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Établissements et capacités d’accueil',
            body: ests.length === 0 ? NO_DATA : `La liste ci-dessous récapitule les ${ests.length} établissement(s) enregistrés dans votre espace.`,
            tables: ests.length > 0 ? [makeEstTable()] : [],
            chart:
              ests.length > 0
                ? {
                    title: 'Capacité déclarée par établissement',
                    type: 'horizontal_bar',
                    unit: 'places',
                    data: ests.slice(0, 10).map((e) => ({label: e.name, value: e.capacity})),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Effectifs scolarisés et parité filles / garçons',
            body:
              classes.length === 0
                ? NO_DATA
                : `Sur ${classes.length} classe(s) saisie(s), on dénombre ${formatNumberFr(totalGirlsClasses)} fille(s) et ${formatNumberFr(totalBoysClasses)} garçon(s), soit un total de ${formatNumberFr(totalStudentsClasses)} élève(s).`,
            tables: classes.length > 0 ? [makeClassLevelTable()] : [],
            chart:
              classes.length > 0
                ? {
                    title: 'Effectifs totaux par niveau',
                    type: 'bar',
                    unit: 'élèves',
                    data: sumBy(classes, (c) => c.level, (c) => c.boys_count + c.girls_count),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '4. Besoins prioritaires et plan d’action',
            body: 'Indiquez ici les priorités pédagogiques, matérielles et d’orientation identifiées pour l’année scolaire.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'diagnostic':
        return [
          {
            id: makeId('sec'),
            title: '1. Profil des dossiers élèves enregistrés',
            body:
              students.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\n${students.length} dossier(s) élève(s) enregistré(s) : ${students.filter((s) => s.gender === 'F').length} fille(s), ${students.filter((s) => s.gender === 'M').length} garçon(s), ${students.filter((s) => s.repeating_grade).length} redoublant(s) et ${students.filter((s) => s.scholarship_holder).length} boursier(s).`,
            tables: students.length > 0 ? [makeStudentsSummaryTable()] : [],
            chart:
              students.length > 0
                ? {
                    title: 'Dossiers élèves par statut',
                    type: 'bar',
                    unit: 'élèves',
                    data: countBy(students, (s) => s.enrollment_status),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Analyse des résultats scolaires saisis',
            body:
              results.length === 0
                ? NO_DATA
                : `${results.length} note(s)/moyenne(s) saisie(s). Moyenne arithmétique des valeurs enregistrées : ${overallAvg !== null ? `${overallAvg}/20` : 'non calculable'}.`,
            tables:
              results.length > 0
                ? [
                    {
                      id: makeId('tbl'),
                      caption: 'Synthèse des résultats par période',
                      headers: ['Période', 'Nb saisies', 'Moyenne indicative (/20)'],
                      rows: Array.from(new Set(results.map((r) => r.period_label))).map((p) => {
                        const sub = results
                          .filter((r) => r.period_label === p)
                          .map((r) => r.general_average ?? r.score)
                          .filter((v): v is number => typeof v === 'number');
                        const m = averageOf(sub);
                        return [p, String(sub.length), m !== null ? `${m}/20` : '—'];
                      }),
                    },
                  ]
                : [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Projets et besoins d’accompagnement',
            body: `Vœux d’orientation déjà saisis : ${choices.length}. Entretiens enregistrés : ${interviews.length}. Demandes de réorientation : ${reorientations.length}.\n\n[Rédigez votre diagnostic qualitatif sans mentionner de données confidentielles nominatives.]`,
            tables: [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '4. Recommandations opérationnelles',
            body: 'Précisez les actions de remédiation, de sensibilisation et de suivi recommandées.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'entretiens': {
        const durations = interviews
          .map((i) => i.duration_minutes)
          .filter((d): d is number => typeof d === 'number' && d > 0);
        const avgDuration = averageOf(durations);
        const openFollowups = followups.filter((f) => !f.is_resolved).length;
        return [
          {
            id: makeId('sec'),
            title: '1. Répartition des entretiens par type et statut',
            body:
              interviews.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\nTotal enregistré : ${interviews.length} entretien(s), dont ${interviews.filter((i) => i.status === 'Réalisé').length} réalisé(s) et ${interviews.filter((i) => i.status === 'Planifié').length} planifié(s). Note : les contenus confidentiels chiffrés ne sont pas exportés dans ce rapport.`,
            tables: interviews.length > 0 ? [makeInterviewsTable()] : [],
            chart:
              interviews.length > 0
                ? {
                    title: 'Nombre d’entretiens par type',
                    type: 'bar',
                    unit: 'entretiens',
                    data: countBy(interviews, (i) => i.interview_type),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Durée moyenne et suivi',
            body: `Durée moyenne déclarée : ${avgDuration !== null ? `${avgDuration} min` : 'non renseignée'}. Actions de suivi enregistrées : ${followups.length}, dont ${openFollowups} en cours et ${followups.length - openFollowups} résolue(s).`,
            tables: [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Constats transversaux et recommandations',
            body: 'Rédigez les principaux constats observés au cours des entretiens et les orientations recommandées pour la période suivante.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];
      }

      case 'suivi_eleves':
        return [
          {
            id: makeId('sec'),
            title: '1. Effectif suivi et statuts de scolarisation',
            body:
              students.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\n${students.length} élève(s) suivis dans IO EXPERT.`,
            tables: students.length > 0 ? [makeStudentsSummaryTable()] : [],
            chart:
              students.length > 0
                ? {
                    title: 'Répartition des élèves suivis par statut',
                    type: 'bar',
                    unit: 'élèves',
                    data: countBy(students, (s) => s.enrollment_status),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Situations particulières (redoublement, bourses)',
            body:
              students.length === 0
                ? NO_DATA
                : `Redoublants : ${students.filter((s) => s.repeating_grade).length}. Boursiers : ${students.filter((s) => s.scholarship_holder).length}. Résultats scolaires saisis : ${results.length}. Entretiens rattachés : ${interviews.filter((i) => i.student_id).length}.`,
            tables: [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Mesures d’accompagnement proposées',
            body: 'Décrivez les dispositifs de soutien mis en œuvre ou recommandés pour les élèves à risque ou en réorientation.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'activites_info':
        return [
          {
            id: makeId('sec'),
            title: '1. Synthèse des activités d’information',
            body:
              activities.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\n${activities.length} activité(s) enregistrée(s), dont ${activities.filter((a) => a.status === 'Réalisée').length} réalisée(s), totalisant ${formatNumberFr(totalParticipants)} participant(s) déclarés.`,
            tables: activities.length > 0 ? [makeActivitiesTable(activities)] : [],
            chart:
              activities.length > 0
                ? {
                    title: 'Participants déclarés par type d’activité',
                    type: 'horizontal_bar',
                    unit: 'participants',
                    data: sumBy(activities, (a) => a.activity_type, (a) => a.participants_count),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Retours, résultats et difficultés',
            body: 'Synthétisez ici l’impact des séances d’information, les questions récurrentes des élèves et les contraintes logistiques rencontrées.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Perspectives et recommandations',
            body: 'Indiquez les thématiques et établissements prioritaires pour les prochaines interventions.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'journees_carrieres': {
        const careerDays = activities.filter((a) => a.activity_type === 'Journée carrières');
        const careerParticipants = careerDays.reduce((s, a) => s + a.participants_count, 0);
        return [
          {
            id: makeId('sec'),
            title: '1. Organisation et déroulement des journées carrières',
            body:
              careerDays.length === 0
                ? 'Aucune activité de type « Journée carrières » n’est enregistrée pour ce périmètre. Saisissez-les dans le module Activités professionnelles pour alimenter automatiquement ce rapport.'
                : `${careerDays.length} journée(s) carrières enregistrée(s), réunissant ${formatNumberFr(careerParticipants)} participant(s) déclarés.`,
            tables: careerDays.length > 0 ? [makeActivitiesTable(careerDays, 'Journées carrières enregistrées')] : [],
            chart:
              careerDays.length > 0
                ? {
                    title: 'Participants par journée carrières',
                    type: 'bar',
                    unit: 'participants',
                    data: careerDays.map((a) => ({label: a.title, value: a.participants_count})),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Métiers et filières référencés',
            body:
              snapshot.occupations.length === 0 && snapshot.trainingPrograms.length === 0
                ? NO_DATA
                : `Votre répertoire comporte ${snapshot.occupations.length} métier(s) et ${snapshot.trainingPrograms.length} filière(s) de formation mobilisables lors des journées carrières.`,
            tables:
              snapshot.occupations.length > 0
                ? [
                    {
                      id: makeId('tbl'),
                      caption: 'Répartition des métiers référencés par secteur',
                      headers: ['Secteur', 'Nombre de métiers'],
                      rows: countBy(snapshot.occupations, (o) => o.sector).map((x) => [x.label, String(x.value)]),
                    },
                  ]
                : [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Enseignements et recommandations',
            body: 'Précisez les retours des élèves, parents et professionnels intervenants, ainsi que les améliorations prévues.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];
      }

      case 'orientation':
        return [
          {
            id: makeId('sec'),
            title: '1. Vœux exprimés par les élèves et familles',
            body:
              choices.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\n${choices.length} vœu(x) enregistré(s), dont ${rank1Choices.length} vœu(x) de rang 1.`,
            tables: choices.length > 0 ? [makeOrientationComparisonTable()] : [],
            chart:
              choices.length > 0
                ? {
                    title: 'Vœux exprimés par filière / voie',
                    type: 'horizontal_bar',
                    unit: 'vœux',
                    data: countBy(choices, (c) => c.target_track || c.target_series_or_program),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Recommandations, propositions et décisions officielles',
            body:
              decisions.length === 0
                ? NO_DATA
                : `Distinction réglementaire : ${proposalsOnly.length} recommandation(s)/proposition(s) à titre consultatif et ${officialDecisions.length} décision(s) officielle(s) enregistrée(s) (dont ${officialDecisions.filter((d) => d.decision_status === 'Validée').length} validée(s)).`,
            tables:
              decisions.length > 0
                ? [
                    {
                      id: makeId('tbl'),
                      caption: 'Répartition par étape décisionnelle',
                      headers: ['Étape', 'Nombre', 'Validées', 'En attente / Recours'],
                      rows: countBy(decisions, (d) => d.decision_stage).map((st) => {
                        const sub = decisions.filter((d) => d.decision_stage === st.label);
                        return [
                          st.label,
                          String(sub.length),
                          String(sub.filter((d) => d.decision_status === 'Validée').length),
                          String(sub.filter((d) => d.decision_status === 'En attente' || d.decision_status === 'En recours').length),
                        ];
                      }),
                    },
                  ]
                : [],
            chart:
              officialDecisions.length > 0
                ? {
                    title: 'Décisions officielles par type',
                    type: 'bar',
                    unit: 'décisions',
                    data: countBy(officialDecisions, (d) => d.decision_type),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Demandes de réorientation',
            body:
              reorientations.length === 0
                ? NO_DATA
                : `${reorientations.length} demande(s) enregistrée(s) : ${reorientations.filter((r) => r.status === 'Approuvée').length} approuvée(s), ${reorientations.filter((r) => r.status === 'Refusée').length} refusée(s), ${reorientations.filter((r) => r.status === 'En étude' || r.status === 'Complément requis').length} en cours d’examen.`,
            tables:
              reorientations.length > 0
                ? [
                    {
                      id: makeId('tbl'),
                      caption: 'Motifs de réorientation enregistrés',
                      headers: ['Motif', 'Nombre'],
                      rows: countBy(reorientations, (r) => r.reason_category).map((x) => [x.label, String(x.value)]),
                    },
                  ]
                : [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '4. Analyse et recommandations de la commission',
            body: 'Commentez la concordance entre vœux, propositions et décisions officielles ainsi que les points nécessitant un suivi.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'affectations':
        return [
          {
            id: makeId('sec'),
            title: '1. Bilan global des affectations',
            body:
              assignments.length === 0
                ? NO_DATA
                : `${yearText}. ${scopeText}.\n\n${assignments.length} affectation(s) enregistrée(s), dont ${assignments.filter((a) => a.registration_confirmed).length} avec inscription confirmée.`,
            tables: assignments.length > 0 ? [makeAssignmentsTable()] : [],
            chart:
              assignments.length > 0
                ? {
                    title: 'Affectations par statut',
                    type: 'bar',
                    unit: 'élèves',
                    data: countBy(assignments, (a) => a.assignment_status),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Répartition par DRENA d’accueil',
            body:
              assignments.length === 0
                ? NO_DATA
                : 'Flux d’affectations agrégés selon les DRENA saisies.',
            tables:
              assignments.length > 0
                ? [
                    {
                      id: makeId('tbl'),
                      caption: 'Affectations par DRENA',
                      headers: ['DRENA', 'Nombre d’élèves'],
                      rows: countBy(assignments, (a) => a.assigned_drena || 'Non renseignée').map((x) => [x.label, String(x.value)]),
                    },
                  ]
                : [],
            chart: null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Recours, difficultés et recommandations',
            body: 'Rédigez le point sur les recours signalés, les reports et les mesures de régulation proposées.',
            tables: [],
            chart: null,
            include_in_export: true,
          },
        ];

      case 'trimestriel':
      case 'annuel': {
        const isAnnual = reportType === 'annuel';
        const sections: ReportSection[] = [
          {
            id: makeId('sec'),
            title: isAnnual ? '1. Présentation générale et couverture territoriale' : '1. Indicateurs clés de la période',
            body: `${yearText}. ${scopeText}.\n\nIndicateurs consolidés : ${ests.length} établissement(s), ${classes.length} classe(s) (${formatNumberFr(totalStudentsClasses)} élèves en effectif classes), ${students.length} dossier(s) élève(s), ${interviews.length} entretien(s), ${activities.length} activité(s) (${formatNumberFr(totalParticipants)} participants), ${officialDecisions.length} décision(s) officielle(s) et ${assignments.length} affectation(s).`,
            tables: [
              {
                id: makeId('tbl'),
                caption: 'Tableau de synthèse des indicateurs réels',
                headers: ['Indicateur', 'Valeur enregistrée'],
                rows: [
                  ['Établissements suivis', String(ests.length)],
                  ['Classes configurées', String(classes.length)],
                  ['Effectif classes (F / G)', `${formatNumberFr(totalGirlsClasses)} F · ${formatNumberFr(totalBoysClasses)} G`],
                  ['Dossiers élèves individuels', String(students.length)],
                  ['Entretiens (réalisés / total)', `${interviews.filter((i) => i.status === 'Réalisé').length} / ${interviews.length}`],
                  ['Activités professionnelles (réalisées / total)', `${activities.filter((a) => a.status === 'Réalisée').length} / ${activities.length}`],
                  ['Participants aux activités', formatNumberFr(totalParticipants)],
                  ['Vœux d’orientation saisis', String(choices.length)],
                  ['Décisions officielles / Propositions', `${officialDecisions.length} / ${proposalsOnly.length}`],
                  ['Affectations (confirmées / total)', `${assignments.filter((a) => a.registration_confirmed).length} / ${assignments.length}`],
                  ['Réorientations demandées', String(reorientations.length)],
                ],
              },
            ],
            chart:
              classes.length > 0
                ? {
                    title: 'Effectifs par niveau',
                    type: 'bar',
                    unit: 'élèves',
                    data: sumBy(classes, (c) => c.level, (c) => c.boys_count + c.girls_count),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '2. Entretiens et accompagnement',
            body:
              interviews.length === 0
                ? NO_DATA
                : `${interviews.length} entretien(s) enregistré(s) et ${followups.length} action(s) de suivi (${followups.filter((f) => !f.is_resolved).length} en cours). Les données confidentielles restent exclues par défaut.`,
            tables: interviews.length > 0 ? [makeInterviewsTable()] : [],
            chart:
              interviews.length > 0
                ? {
                    title: 'Entretiens par type',
                    type: 'bar',
                    unit: 'entretiens',
                    data: countBy(interviews, (i) => i.interview_type),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '3. Activités professionnelles et d’information',
            body:
              activities.length === 0
                ? NO_DATA
                : `${activities.length} activité(s) enregistrée(s) totalisant ${formatNumberFr(totalParticipants)} participant(s).`,
            tables: activities.length > 0 ? [makeActivitiesTable(activities)] : [],
            chart:
              activities.length > 0
                ? {
                    title: 'Participants par type d’activité',
                    type: 'horizontal_bar',
                    unit: 'participants',
                    data: sumBy(activities, (a) => a.activity_type, (a) => a.participants_count),
                  }
                : null,
            include_in_export: true,
          },
          {
            id: makeId('sec'),
            title: '4. Orientation scolaire, réorientations et affectations',
            body:
              choices.length === 0 && decisions.length === 0 && assignments.length === 0
                ? NO_DATA
                : `Bilan consolidé distinguant vœux (${choices.length}), recommandations/propositions (${proposalsOnly.length}) et décisions officielles (${officialDecisions.length}).`,
            tables: [makeOrientationComparisonTable(), ...(assignments.length > 0 ? [makeAssignmentsTable()] : [])],
            chart: null,
            include_in_export: true,
          },
        ];

        if (isAnnual) {
          const avgCostVals = snapshot.trainingPrograms
            .map((p) => p.estimated_cost_fcfa)
            .filter((v): v is number => typeof v === 'number' && v >= 0);
          const avgCost = averageOf(avgCostVals);
          sections.push({
            id: makeId('sec'),
            title: '5. Ressources métiers et formations mobilisées',
            body:
              snapshot.occupations.length === 0 && snapshot.trainingPrograms.length === 0
                ? NO_DATA
                : `${snapshot.occupations.length} métier(s) et ${snapshot.trainingPrograms.length} filière(s) référencés${avgCost !== null ? ` (coût annuel moyen indicatif des filières renseignées : ${formatFcfa(Math.round(avgCost))})` : ''}.`,
            tables: [],
            chart: null,
            include_in_export: true,
          });
          sections.push({
            id: makeId('sec'),
            title: '6. Difficultés rencontrées, acquis et perspectives',
            body: 'Rédigez votre synthèse qualitative annuelle, les difficultés majeures rencontrées et les priorités recommandées pour la rentrée suivante.',
            tables: [],
            chart: null,
            include_in_export: true,
          });
        }

        return sections;
      }
    }
  };

  const baseSections = buildStandardSections();
  if (!customOutline || customOutline.length === 0) return baseSections;

  // Si un modèle personnalisé définit un plan, on garde ses titres/guides et on attache les tableaux/graphiques réels correspondants
  return customOutline.map((o, idx) => {
    const matched = baseSections[idx];
    return {
      id: makeId('sec'),
      title: o.title,
      body: o.guidance ? `${o.guidance}\n\n${matched ? matched.body : ''}` : matched?.body ?? '',
      tables: matched?.tables ?? [],
      chart: matched?.chart ?? null,
      include_in_export: true,
    };
  });
}

export function safeParseHeader(json: string, profile: InspectorProfile): ReportHeaderConfig {
  try {
    const parsed = JSON.parse(json) as Partial<ReportHeaderConfig>;
    return {...buildDefaultHeader(profile, null), ...parsed};
  } catch {
    return buildDefaultHeader(profile, null);
  }
}

export function safeParseSections(json: string): ReportSection[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as ReportSection[]) : [];
  } catch {
    return [];
  }
}
