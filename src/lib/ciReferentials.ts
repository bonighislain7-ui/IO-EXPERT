import type {EstablishmentSector, EstablishmentType, SchoolCycle} from '../types/domain';

export const CI_TIMEZONE = 'Africa/Abidjan';
export const CI_CURRENCY = 'FCFA';

/** Liste officielle des DRENA de Côte d'Ivoire (41 directions régionales) */
export const CI_DRENA_LIST: string[] = [
  'DRENA Abengourou',
  'DRENA Abidjan 1',
  'DRENA Abidjan 2',
  'DRENA Abidjan 3',
  'DRENA Abidjan 4',
  'DRENA Aboisso',
  'DRENA Adzopé',
  'DRENA Agboville',
  'DRENA Bondoukou',
  'DRENA Bongouanou',
  'DRENA Bouaflé',
  'DRENA Bouaké 1',
  'DRENA Bouaké 2',
  'DRENA Bouna',
  'DRENA Boundiali',
  'DRENA Dabou',
  'DRENA Daloa',
  'DRENA Danané',
  'DRENA Daoukro',
  'DRENA Dimbokro',
  'DRENA Divo',
  'DRENA Duekoué',
  'DRENA Ferkessédougou',
  'DRENA Gagnoa',
  'DRENA Guiglo',
  'DRENA Issia',
  'DRENA Katiola',
  'DRENA Korhogo',
  'DRENA Man',
  'DRENA Mankono',
  'DRENA Minignan',
  'DRENA Odienné',
  'DRENA Oumé',
  'DRENA San-Pedro',
  'DRENA Sassandra',
  'DRENA Séguéla',
  'DRENA Sinfra',
  'DRENA Soubré',
  'DRENA Tiassalé',
  'DRENA Touba',
  'DRENA Yamoussoukro',
];

export const ESTABLISHMENT_TYPES: EstablishmentType[] = [
  'Lycée Moderne',
  'Lycée Classique',
  'Collège Moderne',
  'Lycée Technique',
  'Collège Privé',
  'Lycée Privé',
  'Centre de Formation Professionnelle',
  'Autre',
];

export const ESTABLISHMENT_SECTORS: EstablishmentSector[] = ['Public', 'Privé', 'Conventionné'];

export const SCHOOL_CYCLES: SchoolCycle[] = [
  'Premier cycle',
  'Second cycle',
  'Technique et Professionnel',
];

export interface LevelOption {
  level: string;
  cycle: SchoolCycle;
  defaultSeries: string[];
}

export const CI_LEVEL_OPTIONS: LevelOption[] = [
  {level: '6ème', cycle: 'Premier cycle', defaultSeries: ['Générale']},
  {level: '5ème', cycle: 'Premier cycle', defaultSeries: ['Générale']},
  {level: '4ème', cycle: 'Premier cycle', defaultSeries: ['Générale', 'Allemand', 'Espagnol']},
  {level: '3ème', cycle: 'Premier cycle', defaultSeries: ['Générale', 'Allemand', 'Espagnol']},
  {level: '2nde', cycle: 'Second cycle', defaultSeries: ['A', 'C', 'AB', 'T1', 'T2', 'T3']},
  {level: '1ère', cycle: 'Second cycle', defaultSeries: ['A1', 'A2', 'B', 'C', 'D', 'G1', 'G2', 'F1', 'F2', 'F3']},
  {level: 'Terminale', cycle: 'Second cycle', defaultSeries: ['A1', 'A2', 'B', 'C', 'D', 'G1', 'G2', 'F1', 'F2', 'F3']},
  {level: 'CAP 1', cycle: 'Technique et Professionnel', defaultSeries: ['Secrétariat', 'Comptabilité', 'Électricité', 'Mécanique', 'Menuiserie']},
  {level: 'CAP 2', cycle: 'Technique et Professionnel', defaultSeries: ['Secrétariat', 'Comptabilité', 'Électricité', 'Mécanique', 'Menuiserie']},
  {level: 'BT 1', cycle: 'Technique et Professionnel', defaultSeries: ['Comptabilité', 'Secrétariat', 'Électrotechnique', 'Bâtiment', 'Transit']},
  {level: 'BT 2', cycle: 'Technique et Professionnel', defaultSeries: ['Comptabilité', 'Secrétariat', 'Électrotechnique', 'Bâtiment', 'Transit']},
  {level: 'BT 3', cycle: 'Technique et Professionnel', defaultSeries: ['Comptabilité', 'Secrétariat', 'Électrotechnique', 'Bâtiment', 'Transit']},
];

export const SUPABASE_TABLE_INVENTORY: {name: string; module: string; phase: string; security: string}[] = [
  {name: 'profiles', module: 'Profil Inspecteur / Admin', phase: 'Phase 1', security: 'RLS auth.uid() / Admin Nat.'},
  {name: 'user_authorizations', module: 'Rôles & affectations étab.', phase: 'Gouvernance', security: 'RLS Admin National'},
  {name: 'academic_years', module: 'Années scolaires', phase: 'Phase 1', security: 'RLS owner_id'},
  {name: 'establishments', module: 'Établissements & DRENA', phase: 'Phase 1', security: 'RLS affectation étab.'},
  {name: 'classes', module: 'Classes & niveaux', phase: 'Phase 1', security: 'RLS établissement affecté'},
  {name: 'students', module: 'Élèves', phase: 'Phase 2', security: 'RLS établissement affecté'},
  {name: 'guardians', module: 'Responsables légaux', phase: 'Phase 2', security: 'RLS établissement affecté'},
  {name: 'school_results', module: 'Résultats scolaires', phase: 'Phase 2', security: 'RLS établissement affecté'},
  {name: 'student_projects', module: 'Projets d’orientation', phase: 'Phase 2', security: 'RLS établissement affecté'},
  {name: 'interviews', module: 'Entretiens', phase: 'Phase 2', security: 'RLS étab. · Confidentiel'},
  {name: 'interview_followups', module: 'Suivis d’entretiens', phase: 'Phase 2', security: 'RLS étab. · Confidentiel'},
  {name: 'orientation_choices', module: 'Vœux d’orientation', phase: 'Phase 3', security: 'RLS établissement affecté'},
  {name: 'orientation_decisions', module: 'Décisions officielles', phase: 'Phase 3', security: 'RLS établissement affecté'},
  {name: 'assignments', module: 'Affectations', phase: 'Phase 3', security: 'RLS établissement affecté'},
  {name: 'reorientations', module: 'Réorientations', phase: 'Phase 3', security: 'RLS établissement affecté'},
  {name: 'activities', module: 'Activités professionnelles', phase: 'Phase 3', security: 'RLS établissement / owner'},
  {name: 'participants', module: 'Participants', phase: 'Phase 3', security: 'RLS owner_id'},
  {name: 'report_templates', module: 'Modèles de rapports', phase: 'Phase 4', security: 'Officiels (RO) / Privés'},
  {name: 'reports', module: 'Rapports Word/PDF', phase: 'Phase 4', security: 'RLS établissement / owner'},
  {name: 'documents', module: 'Documentation & RAG', phase: 'Phase 4', security: 'Officiels (RO) / Privés'},
  {name: 'occupations', module: 'Répertoire des métiers', phase: 'Phase 3', security: 'Officiels (RO) / Privés'},
  {name: 'training_programs', module: 'Filières et formations', phase: 'Phase 3', security: 'Officiels (RO) / Privés'},
  {name: 'appointments', module: 'Agenda & rappels', phase: 'Phase 3', security: 'RLS owner_id'},
  {name: 'notifications', module: 'Notifications', phase: 'Phase 3', security: 'RLS owner_id'},
  {name: 'subscriptions', module: 'Abonnements (FCFA)', phase: 'Phase 4', security: 'Lecture seule client'},
  {name: 'payments', module: 'Paiements Wave', phase: 'Phase 4', security: 'Lecture seule client'},
  {name: 'sync_logs', module: 'Journaux de sync', phase: 'Phase 1', security: 'RLS owner_id'},
  {name: 'audit_logs', module: 'Journaux d’audit', phase: 'Phase 1', security: 'RLS owner_id (append)'},
];

export const ROADMAP_MODULES = [
  {
    number: '03',
    title: 'Élèves et dossiers scolaires',
    phase: 'Phase 2',
    tables: 'students · guardians · school_results · student_projects',
    description: 'Identification complète, responsables légaux, moyennes par période, projets scolaires et parcours anonymisables avant tout appel IA.',
  },
  {
    number: '04',
    title: 'Entretiens et suivis confidentiels',
    phase: 'Phase 2',
    tables: 'interviews · interview_followups',
    description: 'Entretiens individuels, collectifs et parents avec fiches structurées, notes confidentielles isolées et échéances de suivi.',
  },
  {
    number: '05',
    title: 'Orientation scolaire et affectations',
    phase: 'Phase 3',
    tables: 'orientation_choices · orientation_decisions · assignments',
    description: 'Saisie des vœux hiérarchisés, propositions de commission, décisions officielles, réorientations et suivi des affectations.',
  },
  {
    number: '06',
    title: 'Métiers et formations',
    phase: 'Phase 3',
    tables: 'occupations · training_programs',
    description: 'Répertoire filtrable des professions, séries recommandées, établissements d’accueil, coûts en FCFA et débouchés en Côte d’Ivoire.',
  },
  {
    number: '07',
    title: 'Activités professionnelles',
    phase: 'Phase 3',
    tables: 'activities · participants',
    description: 'Planification et bilan des réunions, séances d’information, conférences, journées carrières et listes de présence.',
  },
  {
    number: '08',
    title: 'Rapports officiels Word et PDF',
    phase: 'Phase 4',
    tables: 'report_templates · reports',
    description: 'Bibliothèque complète (rentrée, diagnostic, trimestriel, entretiens, annuel), graphiques intégrés, édition manuelle et archivage de la version validée.',
  },
  {
    number: '09',
    title: 'Assistance IA Gemini et RAG documentaire',
    phase: 'Phase 4',
    tables: 'documents (indexation plein texte) · /api/gemini/assist',
    description: 'Rédaction assistée strictement via fonction serveur sans données nominatives de mineurs, citations des textes de référence et validation humaine obligatoire.',
  },
  {
    number: '10',
    title: 'Statistiques avancées',
    phase: 'Phase 3',
    tables: 'Agrégations multi-tables par DRENA, classe, sexe et période',
    description: 'Tableaux de bord analytiques croisant effectifs, taux de parité, taux de satisfaction des vœux et volume d’entretiens.',
  },
  {
    number: '11',
    title: 'Agenda et planification',
    phase: 'Phase 3',
    tables: 'appointments · notifications',
    description: 'Calendrier de terrain avec rappels configurables et synchronisation des rendez-vous d’établissement.',
  },
  {
    number: '12',
    title: 'Documentation officielle et privée',
    phase: 'Phase 4',
    tables: 'documents · Storage privé Supabase',
    description: 'Import PDF/DOCX, classement par catégorie/source/version, extraction de texte et recherche documentaire hybride.',
  },
];

export const SUBSCRIPTION_PLANS = [
  {
    code: 'free',
    name: 'Essentiel',
    audience: 'Pour démarrer sur un poste',
    monthlyFcfa: 0,
    annualFcfa: 0,
    highlights: [
      'Jusqu’à 2 établissements gérés localement',
      'Mode hors ligne IndexedDB et exports CSV',
      'Sauvegarde et restauration JSON manuelles',
      'Bibliothèque de base des modèles SQL',
    ],
  },
  {
    code: 'pro',
    name: 'Professionnel',
    audience: 'Pour un Inspecteur en activité',
    monthlyFcfa: 5000,
    annualFcfa: 50000,
    highlights: [
      'Établissements, classes et années illimités',
      'Synchronisation cloud multi-appareils (Supabase)',
      'Exports rapports Word (.docx) et PDF',
      'Assistance rédactionnelle Gemini (sans données nominatives)',
    ],
  },
  {
    code: 'premium',
    name: 'Premium',
    audience: 'Pour usage intensif et archives complètes',
    monthlyFcfa: 10000,
    annualFcfa: 100000,
    highlights: [
      'Toutes les fonctions Professionnel incluses',
      'Indexation documentaire RAG privée étendue',
      'Stockage cloud renforcé pour PDF et rapports archivés',
      'Historique d’audit complet et support prioritaire',
    ],
  },
];
