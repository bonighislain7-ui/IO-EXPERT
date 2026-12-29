import type {
  EstablishmentSector,
  SchoolResult,
  TrainingProgramType,
} from '../types/domain';

export const ORIENTATION_TRACKS: string[] = [
  'Second cycle général (2nde / 1ère / Tle)',
  'Enseignement technique (AB / T1 / T2 / T3 / F / G)',
  'Formation professionnelle (CAP / BT)',
  'Enseignement supérieur (BTS / Licence / Ingénieur)',
  'Grandes écoles & concours nationaux',
];

export const ORIENTATION_SERIES_EXAMPLES: string[] = [
  '2nde A',
  '2nde C',
  '2nde AB',
  '2nde T1 / T2 / T3',
  '1ère / Tle A1',
  '1ère / Tle A2',
  '1ère / Tle B',
  '1ère / Tle C',
  '1ère / Tle D',
  '1ère / Tle G1 (Secrétariat)',
  '1ère / Tle G2 (Comptabilité)',
  '1ère / Tle F1 / F2 / F3',
  'CAP Électricité / Mécanique / Secrétariat',
  'BT Électrotechnique / Bâtiment / Comptabilité / Transit',
  'BTS Informatique / Gestion / Génie civil',
];

export const CAREER_SECTORS: string[] = [
  'Agriculture & Agro-industrie',
  'Numérique & Technologies',
  'Santé & Sciences médicales',
  'Éducation & Recherche',
  'BTP, Génie civil & Énergie',
  'Commerce, Gestion & Finance',
  'Transport, Logistique & Transit',
  'Droit, Administration & Sécurité',
  'Industrie & Maintenance',
  'Tourisme, Hôtellerie & Culture',
];

export interface StudentAcademicAnalysis {
  resultCount: number;
  overallAverage: number | null;
  latestAverage: number | null;
  trendDelta: number | null;
  trendLabel: 'Progression' | 'Stable' | 'Baisse' | 'Données insuffisantes';
  bestSubject: string | null;
  weakSubject: string | null;
  suggestedTracks: string[];
  vigilanceNote: string;
}

/**
 * Analyse déterministe des résultats saisis pour éclairer le travail de l'Inspecteur.
 * Ne remplace jamais l'avis du conseil de classe ni une décision officielle.
 */
export function analyzeStudentResults(results: SchoolResult[]): StudentAcademicAnalysis {
  const numeric = results.filter((r) => r.general_average !== null || r.score !== null);
  if (numeric.length === 0) {
    return {
      resultCount: 0,
      overallAverage: null,
      latestAverage: null,
      trendDelta: null,
      trendLabel: 'Données insuffisantes',
      bestSubject: null,
      weakSubject: null,
      suggestedTracks: [],
      vigilanceNote: 'Saisissez au moins un résultat trimestriel ou semestriel pour calculer l’analyse.',
    };
  }

  const getVal = (r: SchoolResult) => r.general_average ?? r.score ?? 0;
  const generalRows = numeric
    .filter((r) => r.general_average !== null)
    .sort((a, b) => a.period_label.localeCompare(b.period_label));

  const basis = generalRows.length > 0 ? generalRows : numeric;
  const avg = basis.reduce((sum, r) => sum + getVal(r), 0) / basis.length;
  const roundedAvg = Math.round(avg * 100) / 100;
  const latest = basis[basis.length - 1];
  const latestAvg = Math.round(getVal(latest) * 100) / 100;

  let trendDelta: number | null = null;
  let trendLabel: StudentAcademicAnalysis['trendLabel'] = 'Données insuffisantes';
  if (basis.length >= 2) {
    trendDelta = Math.round((getVal(basis[basis.length - 1]) - getVal(basis[0])) * 100) / 100;
    if (trendDelta >= 0.5) trendLabel = 'Progression';
    else if (trendDelta <= -0.5) trendLabel = 'Baisse';
    else trendLabel = 'Stable';
  }

  const subjectRows = numeric.filter((r) => r.subject && r.subject.toLowerCase() !== 'moyenne générale' && r.score !== null);
  let bestSubject: string | null = null;
  let weakSubject: string | null = null;
  if (subjectRows.length > 0) {
    const bySubj = new Map<string, number[]>();
    for (const r of subjectRows) {
      const key = r.subject.trim();
      const arr = bySubj.get(key) ?? [];
      arr.push(r.score ?? 0);
      bySubj.set(key, arr);
    }
    const ranked = Array.from(bySubj.entries())
      .map(([name, scores]) => ({name, mean: scores.reduce((a, b) => a + b, 0) / scores.length}))
      .sort((a, b) => b.mean - a.mean);
    bestSubject = `${ranked[0].name} (${ranked[0].mean.toFixed(1)}/20)`;
    if (ranked.length >= 2) {
      weakSubject = `${ranked[ranked.length - 1].name} (${ranked[ranked.length - 1].mean.toFixed(1)}/20)`;
    }
  }

  const suggestedTracks: string[] = [];
  let vigilanceNote = '';
  if (roundedAvg >= 13) {
    suggestedTracks.push('2nde C / Séries scientifiques (C, D)', 'Séries littéraires & économiques (A1, B)', 'Lycée technique (T1/T2/F)');
    vigilanceNote = 'Profil solide permettant d’envisager des filières sélectives et classes scientifiques ou techniques.';
  } else if (roundedAvg >= 10) {
    suggestedTracks.push('2nde A / B / D selon points forts', 'Séries techniques tertiaires/industrielles (G1, G2, AB)', 'BT / Formations professionnalisantes');
    vigilanceNote = 'Moyenne satisfaisante : croiser avec les matières dominantes, la motivation et l’entretien individuel.';
  } else if (roundedAvg >= 8.5) {
    suggestedTracks.push('CAP / BT (voie professionnelle)', 'Accompagnement méthodologique avant passage', 'Étude de redoublement ou réorientation');
    vigilanceNote = 'Zone de vigilance : un entretien élève-parents et une étude de la filière professionnelle sont recommandés.';
  } else {
    suggestedTracks.push('Dispositif de remédiation / Redoublement', 'Filières courtes pratiques (CAP / Apprentissage)');
    vigilanceNote = 'Moyenne inférieure à 8,5/20 : prioriser un suivi rapproché et l’évaluation du projet d’apprentissage.';
  }

  return {
    resultCount: numeric.length,
    overallAverage: roundedAvg,
    latestAverage: latestAvg,
    trendDelta,
    trendLabel,
    bestSubject,
    weakSubject,
    suggestedTracks,
    vigilanceNote,
  };
}

export interface OccupationSeed {
  title: string;
  sector: string;
  description: string;
  required_level: string;
  recommended_series: string;
  key_skills: string;
  outlook_ci: string;
  salary_range_fcfa: string;
  is_priority_sector: boolean;
}

export interface TrainingProgramSeed {
  program_name: string;
  program_type: TrainingProgramType;
  sector: string;
  institution_name: string;
  institution_sector: EstablishmentSector;
  city_drena: string;
  entry_requirements: string;
  duration_years: number;
  estimated_cost_fcfa: number | null;
  career_outcomes: string;
  website_or_contact: string;
}

/** Référentiel indicatif Côte d'Ivoire — importé uniquement sur action explicite de l'Inspecteur */
export const CI_REFERENCE_OCCUPATIONS: OccupationSeed[] = [
  {
    title: 'Ingénieur agronome (Cacao, Café, Anacarde)',
    sector: 'Agriculture & Agro-industrie',
    description: 'Pilotage des exploitations agricoles, amélioration des rendements, transformation locale et durabilité.',
    required_level: 'Bac +5 (Ingénieur)',
    recommended_series: 'C, D',
    key_skills: 'Biologie végétale, gestion de projet, analyse de sol, agroéconomie',
    outlook_ci: 'Forte demande dans la transformation locale, les coopératives et l’ANADER / CNRA.',
    salary_range_fcfa: '350 000 – 900 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Développeur d’applications & Cloud',
    sector: 'Numérique & Technologies',
    description: 'Conception et maintenance d’applications web, mobiles et systèmes d’information.',
    required_level: 'Bac +2 (BTS) à Bac +5',
    recommended_series: 'C, D, F2, E',
    key_skills: 'Algorithmique, programmation, bases de données, cybersécurité de base',
    outlook_ci: 'Croissance soutenue à Abidjan (banques, télécoms, startups, services publics numériques).',
    salary_range_fcfa: '250 000 – 850 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Infirmier diplômé d’État / Sage-femme',
    sector: 'Santé & Sciences médicales',
    description: 'Soins infirmiers, suivi maternel et infantile, prévention et santé communautaire.',
    required_level: 'Bac +3 (Concours INFAS)',
    recommended_series: 'D, C, A2 (selon concours)',
    key_skills: 'Rigueur clinique, écoute, éthique médicale, gestion des urgences',
    outlook_ci: 'Besoins nationaux constants dans les CHU, CHR, centres de santé urbains et ruraux.',
    salary_range_fcfa: '180 000 – 450 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Technicien supérieur en Électrotechnique / Énergie solaire',
    sector: 'BTP, Génie civil & Énergie',
    description: 'Installation, diagnostic et maintenance des réseaux électriques et systèmes photovoltaïques.',
    required_level: 'BT / BTS / Bac +2',
    recommended_series: 'F3, BT Électrotechnique, C, D',
    key_skills: 'Schémas électriques, normes de sécurité, maintenance industrielle, énergie renouvelable',
    outlook_ci: 'Opportunités importantes avec l’électrification rurale et les projets d’énergie solaire.',
    salary_range_fcfa: '180 000 – 500 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Comptable & Contrôleur de gestion',
    sector: 'Commerce, Gestion & Finance',
    description: 'Tenue comptable SYSCOHADA, fiscalité, élaboration des budgets et analyse financière.',
    required_level: 'BTS / Licence / Master',
    recommended_series: 'G2, B, C, D',
    key_skills: 'SYSCOHADA, Excel avancé, fiscalité ivoirienne, analyse financière',
    outlook_ci: 'Recrutements réguliers dans les PME, cabinets, banques et microfinances.',
    salary_range_fcfa: '200 000 – 650 000 FCFA / mois',
    is_priority_sector: false,
  },
  {
    title: 'Déclarant en douane & Responsable Transit',
    sector: 'Transport, Logistique & Transit',
    description: 'Gestion des opérations d’import-export, dédouanement et chaîne logistique portuaire.',
    required_level: 'BT Transit / BTS Logistique',
    recommended_series: 'G1, G2, B, A2',
    key_skills: 'Procédures douanières, incoterms, anglais commercial, gestion documentaire',
    outlook_ci: 'Secteur dynamique autour des ports autonomes d’Abidjan et de San-Pedro.',
    salary_range_fcfa: '220 000 – 600 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Inspecteur d’Orientation / Professeur certifié',
    sector: 'Éducation & Recherche',
    description: 'Accompagnement psychopédagogique, orientation scolaire ou enseignement dans le secondaire.',
    required_level: 'Licence / Master + Concours ENS',
    recommended_series: 'A1, A2, B, C, D',
    key_skills: 'Pédagogie, écoute active, méthodologie de recherche, statistiques éducatives',
    outlook_ci: 'Débouchés dans la fonction publique (MENA, MESRS) et les établissements privés.',
    salary_range_fcfa: '250 000 – 550 000 FCFA / mois',
    is_priority_sector: true,
  },
  {
    title: 'Conducteur de travaux BTP',
    sector: 'BTP, Génie civil & Énergie',
    description: 'Coordination technique des chantiers de bâtiments, routes et ouvrages d’art.',
    required_level: 'BTS Génie civil / Ingénieur',
    recommended_series: 'C, D, F4, BT Bâtiment',
    key_skills: 'Lecture de plans, métré, gestion d’équipe, sécurité chantier',
    outlook_ci: 'Demande élevée portée par les infrastructures routières et immobilières.',
    salary_range_fcfa: '250 000 – 750 000 FCFA / mois',
    is_priority_sector: true,
  },
];

export const CI_REFERENCE_PROGRAMS: TrainingProgramSeed[] = [
  {
    program_name: 'Ingénieur Agronome / Génie Rural (ESA)',
    program_type: 'Grande école / Concours',
    sector: 'Agriculture & Agro-industrie',
    institution_name: 'INP-HB (Institut National Félix Houphouët-Boigny)',
    institution_sector: 'Public',
    city_drena: 'Yamoussoukro',
    entry_requirements: 'Bac C, D ou E sur concours national / Classes préparatoires',
    duration_years: 5,
    estimated_cost_fcfa: 150000,
    career_outcomes: 'Ingénieur agronome, chef de projet agro-industriel, chercheur CNRA',
    website_or_contact: 'inphb.ci',
  },
  {
    program_name: 'BTS Informatique Développeur d’Applications (IDA)',
    program_type: 'BTS / Supérieur',
    sector: 'Numérique & Technologies',
    institution_name: 'Établissements supérieurs publics et privés agréés',
    institution_sector: 'Public',
    city_drena: 'Abidjan / Yamoussoukro / Bouaké',
    entry_requirements: 'Bac toutes séries (priorité C, D, F2, E)',
    duration_years: 2,
    estimated_cost_fcfa: 350000,
    career_outcomes: 'Développeur web/mobile, administrateur bases de données, technicien support',
    website_or_contact: 'orientationsup.net',
  },
  {
    program_name: 'Diplôme d’État Infirmier / Sage-Femme',
    program_type: 'Grande école / Concours',
    sector: 'Santé & Sciences médicales',
    institution_name: 'INFAS (Institut National de Formation des Agents de Santé)',
    institution_sector: 'Public',
    city_drena: 'Abidjan / Bouaké / Korhogo / Daloa / Abengourou',
    entry_requirements: 'Baccalauréat + concours national d’entrée INFAS',
    duration_years: 3,
    estimated_cost_fcfa: 120000,
    career_outcomes: 'Infirmier diplômé d’État, sage-femme, agent de santé publique',
    website_or_contact: 'infas.ci',
  },
  {
    program_name: 'BT Électrotechnique / Maintenance industrielle',
    program_type: 'Professionnel (CAP/BT)',
    sector: 'BTP, Génie civil & Énergie',
    institution_name: 'Lycées Professionnels & CET (METFPA)',
    institution_sector: 'Public',
    city_drena: 'Abidjan / Bouaké / San-Pedro / Man',
    entry_requirements: 'Niveau 3ème (BEPC) sur orientation ou concours METFPA',
    duration_years: 3,
    estimated_cost_fcfa: 50000,
    career_outcomes: 'Électricien industriel, technicien solaire, maintenancier réseaux',
    website_or_contact: 'ersys.ci',
  },
  {
    program_name: 'BTS Finance-Comptabilité et Gestion des Entreprises',
    program_type: 'BTS / Supérieur',
    sector: 'Commerce, Gestion & Finance',
    institution_name: 'CBCG / Lycées techniques & Instituts agréés',
    institution_sector: 'Public',
    city_drena: 'Abidjan / Bouaké / Daloa / Korhogo',
    entry_requirements: 'Bac G2, B, C, D, A (selon établissement)',
    duration_years: 2,
    estimated_cost_fcfa: 300000,
    career_outcomes: 'Assistant comptable, gestionnaire PME, agent bancaire',
    website_or_contact: 'orientationsup.net',
  },
  {
    program_name: 'BT Transit et Transport',
    program_type: 'Professionnel (CAP/BT)',
    sector: 'Transport, Logistique & Transit',
    institution_name: 'Lycée Professionnel Commercial / CFP agréés',
    institution_sector: 'Public',
    city_drena: 'Abidjan / San-Pedro',
    entry_requirements: 'Niveau 3ème (BEPC) ou 2nde sur affectation',
    duration_years: 3,
    estimated_cost_fcfa: 60000,
    career_outcomes: 'Agent de transit, déclarant en douane adjoint, gestionnaire entrepôt',
    website_or_contact: 'ersys.ci',
  },
  {
    program_name: 'Licence Sciences de l’Éducation / Psychologie',
    program_type: 'Licence / Master',
    sector: 'Éducation & Recherche',
    institution_name: 'Université Félix Houphouët-Boigny (UFHB) / UAO / UJLoG',
    institution_sector: 'Public',
    city_drena: 'Abidjan / Bouaké / Daloa',
    entry_requirements: 'Baccalauréat (orientation MESRS)',
    duration_years: 3,
    estimated_cost_fcfa: 90000,
    career_outcomes: 'Concours ENS (Inspecteur d’Orientation, Professeur), RH, formation',
    website_or_contact: 'orientationsup.net',
  },
];
