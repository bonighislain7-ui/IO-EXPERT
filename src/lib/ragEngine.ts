import type {
  AcademicYear,
  Assignment,
  DocumentChunk,
  Establishment,
  InspectorProfile,
  Interview,
  InterviewFollowup,
  Occupation,
  OrientationChoice,
  OrientationDecision,
  ProfessionalActivity,
  RagCitation,
  ReorientationRequest,
  SchoolClass,
  SchoolResult,
  Student,
  TrainingProgram,
} from '../types/domain';

const FRENCH_STOP_WORDS = new Set([
  'les', 'des', 'une', 'est', 'sont', 'pour', 'par', 'dans', 'sur', 'avec', 'sans',
  'plus', 'moins', 'tout', 'tous', 'toute', 'toutes', 'cette', 'ces', 'cet', 'leur',
  'leurs', 'nous', 'vous', 'ils', 'elles', 'elle', 'qui', 'que', 'quoi', 'dont', 'mais',
  'donc', 'car', 'pas', 'non', 'oui', 'etre', 'avoir', 'faire', 'fait', 'comme', 'aussi',
  'entre', 'vers', 'chez', 'selon', 'sous', 'apres', 'avant', 'ainsi', 'alors', 'depuis',
  'pendant', 'contre', 'peut', 'doit', 'aux', 'duna', 'estce', 'quelle', 'quelles',
  'quel', 'quels', 'comment', 'pourquoi', 'quand', 'combien', 'dun', 'dune',
]);

export function normalizeFrenchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeFrench(value: string): string[] {
  return normalizeFrenchText(value)
    .split(' ')
    .filter((token) => token.length >= 2 && !FRENCH_STOP_WORDS.has(token));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function lexicalScore(queryTokens: string[], rawQueryNorm: string, chunk: DocumentChunk, avgDocLen: number): number {
  if (queryTokens.length === 0) return 0;
  const hayText = `${chunk.document_title} ${chunk.reference_code} ${chunk.content}`;
  const tokens = tokenizeFrench(hayText);
  if (tokens.length === 0) return 0;

  const tfMap = new Map<string, number>();
  for (const t of tokens) {
    tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
  }

  const k1 = 1.4;
  const b = 0.7;
  const docLen = tokens.length;
  let bm25 = 0;

  for (const qt of new Set(queryTokens)) {
    const tf = tfMap.get(qt) ?? 0;
    if (tf > 0) {
      const denom = tf + k1 * (1 - b + (b * docLen) / Math.max(avgDocLen, 1));
      bm25 += (tf * (k1 + 1)) / denom;
    } else if (qt.length >= 4) {
      // Correspondance partielle de préfixe pour la morphologie française
      const prefix = qt.slice(0, Math.max(4, qt.length - 2));
      for (const [term, count] of tfMap.entries()) {
        if (term.startsWith(prefix)) {
          bm25 += Math.min(0.6, count * 0.25);
          break;
        }
      }
    }
  }

  const normalizedHay = normalizeFrenchText(hayText);
  if (rawQueryNorm.length >= 6 && normalizedHay.includes(rawQueryNorm)) {
    bm25 += 2.2;
  }

  return bm25;
}

export function retrieveRelevantChunks(
  query: string,
  chunks: DocumentChunk[],
  options?: {
    queryEmbedding?: number[] | null;
    topK?: number;
    documentIds?: string[] | null;
  }
): RagCitation[] {
  const topK = options?.topK ?? 6;
  const filterSet = options?.documentIds && options.documentIds.length > 0 ? new Set(options.documentIds) : null;
  const pool = filterSet ? chunks.filter((c) => filterSet.has(c.document_id)) : chunks;
  if (pool.length === 0) return [];

  const queryTokens = tokenizeFrench(query);
  const rawQueryNorm = normalizeFrenchText(query);
  const avgDocLen =
    pool.reduce((sum, c) => sum + Math.max(1, c.content.split(/\s+/).length), 0) / pool.length;

  const qEmb = options?.queryEmbedding && options.queryEmbedding.length > 0 ? options.queryEmbedding : null;

  const rawScored = pool.map((chunk) => {
    const lex = lexicalScore(queryTokens, rawQueryNorm, chunk, avgDocLen);
    const sem = qEmb && chunk.embedding && chunk.embedding.length === qEmb.length
      ? Math.max(0, cosineSimilarity(qEmb, chunk.embedding))
      : null;
    return {chunk, lex, sem};
  });

  const maxLex = rawScored.reduce((m, s) => Math.max(m, s.lex), 0.0001);

  const ranked = rawScored
    .map(({chunk, lex, sem}) => {
      const lexNorm = Math.min(1, lex / maxLex);
      let score = lexNorm;
      let retrieval_mode: RagCitation['retrieval_mode'] = 'lexical';

      if (sem !== null && lex > 0) {
        score = sem * 0.62 + lexNorm * 0.38;
        retrieval_mode = 'hybrid';
      } else if (sem !== null) {
        score = sem;
        retrieval_mode = 'semantic';
      }

      return {chunk, score, lex, sem, retrieval_mode};
    })
    .filter((entry) => entry.lex > 0 || (entry.sem !== null && entry.sem > 0.32))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return ranked.map((entry, idx) => ({
    source_id: `S${idx + 1}`,
    document_id: entry.chunk.document_id,
    document_title: entry.chunk.document_title,
    reference_code: entry.chunk.reference_code,
    page_label: entry.chunk.page_label,
    excerpt: entry.chunk.content.slice(0, 1600),
    score: Math.round(entry.score * 100),
    retrieval_mode: entry.retrieval_mode,
  }));
}

export interface AggregatedAppDataInput {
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
}

/**
 * Construit une synthèse strictement AGRÉGÉE ET ANONYMISÉE des données réelles de IO EXPERT.
 * Aucune identité d'élève, aucun matricule, aucune note médicale/confidentielle n'est transmise.
 */
export function buildAnonymizedStatsContext(data: AggregatedAppDataInput): string {
  const activeYear = data.academicYears.find((y) => y.is_active) ?? data.academicYears[0] ?? null;
  const yearClasses = activeYear
    ? data.classes.filter((c) => c.academic_year_id === activeYear.id)
    : data.classes;

  const totalBoys = yearClasses.reduce((s, c) => s + c.boys_count, 0);
  const totalGirls = yearClasses.reduce((s, c) => s + c.girls_count, 0);
  const totalEnrolled = totalBoys + totalGirls;
  const girlsPct = totalEnrolled > 0 ? ((totalGirls / totalEnrolled) * 100).toFixed(1) : 'N/A';

  const levelTotals = new Map<string, {girls: number; boys: number; classes: number}>();
  for (const c of yearClasses) {
    const cur = levelTotals.get(c.level) ?? {girls: 0, boys: 0, classes: 0};
    cur.girls += c.girls_count;
    cur.boys += c.boys_count;
    cur.classes += 1;
    levelTotals.set(c.level, cur);
  }

  const studentGirls = data.students.filter((s) => s.gender === 'F').length;
  const studentBoys = data.students.filter((s) => s.gender === 'M').length;
  const repeating = data.students.filter((s) => s.repeating_grade).length;
  const scholarships = data.students.filter((s) => s.scholarship_holder).length;

  const avgValues = data.schoolResults
    .map((r) => r.general_average)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const meanAvg =
    avgValues.length > 0
      ? (avgValues.reduce((s, v) => s + v, 0) / avgValues.length).toFixed(2)
      : 'Non renseignée';

  const doneInterviews = data.interviews.filter((i) => i.status === 'Réalisé').length;
  const plannedInterviews = data.interviews.filter((i) => i.status === 'Planifié').length;
  const ivByType = data.interviews.reduce<Record<string, number>>((acc, iv) => {
    acc[iv.interview_type] = (acc[iv.interview_type] ?? 0) + 1;
    return acc;
  }, {});
  const openFollowups = data.followups.filter((f) => !f.is_resolved).length;

  const officialDecisions = data.decisions.filter((d) => d.decision_stage === 'Décision officielle');
  const recommendations = data.decisions.filter((d) => d.decision_stage === 'Recommandation Inspecteur');
  const proposals = data.decisions.filter((d) => d.decision_stage === 'Proposition Conseil');
  const rank1Choices = data.choices.filter((c) => c.choice_rank === 1);
  const concordant = rank1Choices.filter((ch) =>
    officialDecisions.some(
      (dec) =>
        dec.student_id === ch.student_id &&
        dec.proposed_series_or_program.trim().toLowerCase() ===
          ch.target_series_or_program.trim().toLowerCase()
    )
  ).length;
  const concordancePct =
    rank1Choices.length > 0 ? `${Math.round((concordant / rank1Choices.length) * 100)}%` : 'Non calculable';

  const confirmedAssignments = data.assignments.filter(
    (a) => a.assignment_status === 'Confirmé' || a.registration_confirmed
  ).length;

  const reorByStatus = data.reorientations.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});

  const doneActivities = data.activities.filter((a) => a.status === 'Réalisée');
  const totalParticipants = doneActivities.reduce((s, a) => s + a.participants_count, 0);
  const actByType = data.activities.reduce<Record<string, number>>((acc, a) => {
    acc[a.activity_type] = (acc[a.activity_type] ?? 0) + 1;
    return acc;
  }, {});

  const lines: string[] = [
    `Périmètre : DRENA ${data.profile.drena || 'non renseignée'} | Antenne/CIO : ${data.profile.cio_antenna || 'non renseignée'} | Année scolaire active : ${activeYear?.label || 'aucune année active'}`,
    `Établissements suivis : ${data.establishments.length} (Public : ${data.establishments.filter((e) => e.sector === 'Public').length}, Privé : ${data.establishments.filter((e) => e.sector === 'Privé').length}, Conventionné : ${data.establishments.filter((e) => e.sector === 'Conventionné').length})`,
    `Classes actives : ${yearClasses.length} | Effectif saisi par classe : ${totalEnrolled} (Filles : ${totalGirls} [${girlsPct}%], Garçons : ${totalBoys})`,
    levelTotals.size > 0
      ? `Répartition par niveau : ${Array.from(levelTotals.entries())
          .map(([lvl, v]) => `${lvl} (${v.classes} cl., ${v.girls} F / ${v.boys} G)`)
          .join(' ; ')}`
      : 'Répartition par niveau : aucune classe enregistrée.',
    `Dossiers individuels élèves (anonymisés) : ${data.students.length} (Filles : ${studentGirls}, Garçons : ${studentBoys}, Redoublants : ${repeating}, Boursiers : ${scholarships})`,
    `Résultats scolaires saisis : ${avgValues.length} relevé(s) avec moyenne générale (moyenne globale : ${meanAvg}/20)`,
    `Entretiens : ${data.interviews.length} total (${doneInterviews} réalisé(s), ${plannedInterviews} planifié(s)) | Par type : ${Object.entries(ivByType).map(([k, v]) => `${k}: ${v}`).join(', ') || 'aucun'} | Suivis ouverts : ${openFollowups}`,
    `Orientation scolaire : ${data.choices.length} vœu(x) (dont ${rank1Choices.length} de rang 1), ${recommendations.length} recommandation(s) Inspecteur, ${proposals.length} proposition(s) Conseil, ${officialDecisions.length} décision(s) officielle(s), concordance vœu n°1 / décision officielle : ${concordancePct}`,
    `Affectations : ${data.assignments.length} enregistrée(s) (${confirmedAssignments} confirmée(s))`,
    `Réorientations : ${data.reorientations.length} demande(s) | Par statut : ${Object.entries(reorByStatus).map(([k, v]) => `${k}: ${v}`).join(', ') || 'aucune'}`,
    `Orientation professionnelle : ${data.occupations.length} métier(s) répertorié(s), ${data.trainingPrograms.length} filière(s) de formation`,
    `Activités professionnelles : ${data.activities.length} total (${doneActivities.length} réalisée(s), ${totalParticipants} participant(s) touché(s) sur les activités réalisées) | Par nature : ${Object.entries(actByType).map(([k, v]) => `${k}: ${v}`).join(', ') || 'aucune'}`,
  ];

  if (data.activities.length > 0) {
    lines.push('Détail récent des activités (sans données nominatives) :');
    for (const act of data.activities.slice(0, 12)) {
      lines.push(
        `- [${act.activity_date || 'date non précisée'}] ${act.activity_type} — « ${act.title} » (${act.status}, ${act.participants_count} participant(s))` +
          (act.outcomes ? ` | Résultats : ${act.outcomes.slice(0, 180)}` : '')
      );
    }
  }

  return lines.join('\n');
}
