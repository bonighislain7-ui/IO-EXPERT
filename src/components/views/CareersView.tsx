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
  BookOpen,
  Building2,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  importReferenceCatalog,
  saveOccupation,
  saveTrainingProgram,
  softDeleteOccupation,
  softDeleteTrainingProgram,
} from '../../db/localDb';
import {CAREER_SECTORS} from '../../lib/ciOrientationCatalog';
import {ESTABLISHMENT_SECTORS} from '../../lib/ciReferentials';
import {exportRowsToCsv, formatFcfa, formatNumberFr} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  EstablishmentSector,
  Occupation,
  TrainingProgram,
  TrainingProgramType,
} from '../../types/domain';

interface CareersViewProps {
  ownerId: string;
  occupations: Occupation[];
  trainingPrograms: TrainingProgram[];
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type CareersTab = 'occupations' | 'programs' | 'outlooks' | 'stats';

const PROGRAM_TYPES: TrainingProgramType[] = [
  'Secondaire général',
  'Technique',
  'Professionnel (CAP/BT)',
  'BTS / Supérieur',
  'Licence / Master',
  'Grande école / Concours',
];

export function CareersView({
  ownerId,
  occupations,
  trainingPrograms,
  onToast,
}: CareersViewProps) {
  const [tab, setTab] = useState<CareersTab>('occupations');
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [programTypeFilter, setProgramTypeFilter] = useState('all');
  const [importingRef, setImportingRef] = useState(false);

  const [occModalOpen, setOccModalOpen] = useState(false);
  const [editingOccId, setEditingOccId] = useState<string | null>(null);
  const [occForm, setOccForm] = useState({
    title: '',
    sector: CAREER_SECTORS[0],
    description: '',
    required_level: '',
    recommended_series: '',
    key_skills: '',
    outlook_ci: '',
    salary_range_fcfa: '',
    is_priority_sector: false,
  });

  const [progModalOpen, setProgModalOpen] = useState(false);
  const [editingProgId, setEditingProgId] = useState<string | null>(null);
  const [progForm, setProgForm] = useState({
    program_name: '',
    program_type: 'BTS / Supérieur' as TrainingProgramType,
    sector: CAREER_SECTORS[0],
    institution_name: '',
    institution_sector: 'Public' as EstablishmentSector,
    city_drena: 'Abidjan',
    entry_requirements: '',
    duration_years: '2',
    estimated_cost_fcfa: '',
    career_outcomes: '',
    website_or_contact: '',
  });

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'occupation' | 'program';
    id: string;
    label: string;
  } | null>(null);

  const filteredOccupations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return occupations
      .filter((o) => sectorFilter === 'all' || o.sector === sectorFilter)
      .filter((o) => !priorityOnly || o.is_priority_sector)
      .filter((o) => {
        if (!q) return true;
        return (
          o.title.toLowerCase().includes(q) ||
          o.sector.toLowerCase().includes(q) ||
          o.recommended_series.toLowerCase().includes(q) ||
          o.outlook_ci.toLowerCase().includes(q) ||
          o.key_skills.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [occupations, sectorFilter, priorityOnly, search]);

  const filteredPrograms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainingPrograms
      .filter((p) => sectorFilter === 'all' || p.sector === sectorFilter)
      .filter((p) => programTypeFilter === 'all' || p.program_type === programTypeFilter)
      .filter((p) => {
        if (!q) return true;
        return (
          p.program_name.toLowerCase().includes(q) ||
          p.institution_name.toLowerCase().includes(q) ||
          p.city_drena.toLowerCase().includes(q) ||
          p.career_outcomes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.program_name.localeCompare(b.program_name));
  }, [trainingPrograms, sectorFilter, programTypeFilter, search]);

  const sectorsPresent = useMemo(() => {
    const s = new Set<string>([
      ...CAREER_SECTORS,
      ...occupations.map((o) => o.sector).filter(Boolean),
      ...trainingPrograms.map((p) => p.sector).filter(Boolean),
    ]);
    return Array.from(s).sort();
  }, [occupations, trainingPrograms]);

  const outlookBySector = useMemo(() => {
    const map = new Map<string, {sector: string; jobs: Occupation[]; programs: TrainingProgram[]}>();
    for (const o of occupations) {
      const key = o.sector || 'Autre';
      const entry = map.get(key) ?? {sector: key, jobs: [], programs: []};
      entry.jobs.push(o);
      map.set(key, entry);
    }
    for (const p of trainingPrograms) {
      const key = p.sector || 'Autre';
      const entry = map.get(key) ?? {sector: key, jobs: [], programs: []};
      entry.programs.push(p);
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.jobs.length + b.programs.length - (a.jobs.length + a.programs.length));
  }, [occupations, trainingPrograms]);

  const chartBySector = useMemo(() => {
    return outlookBySector.slice(0, 8).map((s) => ({
      secteur: s.sector.length > 16 ? `${s.sector.slice(0, 16)}…` : s.sector,
      metiers: s.jobs.length,
      filieres: s.programs.length,
    }));
  }, [outlookBySector]);

  const institutionCount = useMemo(
    () => new Set(trainingPrograms.map((p) => p.institution_name.trim().toLowerCase())).size,
    [trainingPrograms]
  );

  const handleImportCatalog = async () => {
    setImportingRef(true);
    try {
      const res = await importReferenceCatalog(ownerId);
      if (res.occupationsAdded === 0 && res.programsAdded === 0) {
        onToast('Le référentiel indicatif Côte d’Ivoire est déjà présent dans votre base.', 'info');
      } else {
        onToast(
          `Référentiel importé : ${res.occupationsAdded} métier(s) et ${res.programsAdded} filière(s) ajoutés.`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’import du référentiel.', 'error');
    } finally {
      setImportingRef(false);
    }
  };

  const openNewOccupation = () => {
    setEditingOccId(null);
    setOccForm({
      title: '',
      sector: CAREER_SECTORS[0],
      description: '',
      required_level: '',
      recommended_series: '',
      key_skills: '',
      outlook_ci: '',
      salary_range_fcfa: '',
      is_priority_sector: false,
    });
    setOccModalOpen(true);
  };

  const openEditOccupation = (o: Occupation) => {
    setEditingOccId(o.id);
    setOccForm({
      title: o.title,
      sector: o.sector,
      description: o.description,
      required_level: o.required_level,
      recommended_series: o.recommended_series,
      key_skills: o.key_skills,
      outlook_ci: o.outlook_ci,
      salary_range_fcfa: o.salary_range_fcfa,
      is_priority_sector: o.is_priority_sector,
    });
    setOccModalOpen(true);
  };

  const handleSaveOccupation = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveOccupation(ownerId, occForm, editingOccId ?? undefined);
      setOccModalOpen(false);
      onToast(editingOccId ? 'Fiche métier mise à jour.' : 'Métier ajouté au répertoire.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    }
  };

  const openNewProgram = () => {
    setEditingProgId(null);
    setProgForm({
      program_name: '',
      program_type: 'BTS / Supérieur',
      sector: CAREER_SECTORS[0],
      institution_name: '',
      institution_sector: 'Public',
      city_drena: 'Abidjan',
      entry_requirements: '',
      duration_years: '2',
      estimated_cost_fcfa: '',
      career_outcomes: '',
      website_or_contact: '',
    });
    setProgModalOpen(true);
  };

  const openEditProgram = (p: TrainingProgram) => {
    setEditingProgId(p.id);
    setProgForm({
      program_name: p.program_name,
      program_type: p.program_type,
      sector: p.sector,
      institution_name: p.institution_name,
      institution_sector: p.institution_sector,
      city_drena: p.city_drena,
      entry_requirements: p.entry_requirements,
      duration_years: String(p.duration_years),
      estimated_cost_fcfa: p.estimated_cost_fcfa !== null ? String(p.estimated_cost_fcfa) : '',
      career_outcomes: p.career_outcomes,
      website_or_contact: p.website_or_contact,
    });
    setProgModalOpen(true);
  };

  const handleSaveProgram = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveTrainingProgram(
        ownerId,
        {
          ...progForm,
          duration_years: Math.max(0.5, Number(progForm.duration_years) || 1),
          estimated_cost_fcfa: progForm.estimated_cost_fcfa ? Number(progForm.estimated_cost_fcfa) : null,
        },
        editingProgId ?? undefined
      );
      setProgModalOpen(false);
      onToast(editingProgId ? 'Filière mise à jour.' : 'Filière ajoutée.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.kind === 'occupation') await softDeleteOccupation(ownerId, pendingDelete.id);
      else await softDeleteTrainingProgram(ownerId, pendingDelete.id);
      onToast('Fiche supprimée.', 'success');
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
            Module 06 · Orientation professionnelle · Côte d’Ivoire (FCFA)
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Métiers, filières et débouchés
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleImportCatalog()}
            disabled={importingRef}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {importingRef ? 'Import...' : 'Charger référentiel CI'}
          </button>
          <button
            type="button"
            onClick={openNewOccupation}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau métier
          </button>
          <button
            type="button"
            onClick={openNewProgram}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Building2 className="h-3.5 w-3.5" />
            Nouvelle filière
          </button>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 overflow-x-auto rounded-lg border border-[#DCE3EE] bg-white p-1">
        {(
          [
            {id: 'occupations', label: `Répertoire métiers (${occupations.length})`},
            {id: 'programs', label: `Filières & écoles (${trainingPrograms.length})`},
            {id: 'outlooks', label: 'Débouchés par secteur'},
            {id: 'stats', label: 'Statistiques'},
          ] as {id: CareersTab; label: string}[]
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

      {/* Filtres */}
      {(tab === 'occupations' || tab === 'programs') && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'occupations'
                  ? 'Rechercher un métier, une série, compétence...'
                  : 'Rechercher une filière, école, ville, débouché...'
              }
              className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A]"
            >
              <option value="all">Tous secteurs</option>
              {sectorsPresent.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            {tab === 'occupations' && (
              <label className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={priorityOnly}
                  onChange={(e) => setPriorityOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded"
                />
                Secteurs porteurs
              </label>
            )}

            {tab === 'programs' && (
              <select
                value={programTypeFilter}
                onChange={(e) => setProgramTypeFilter(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A]"
              >
                <option value="all">Tous types</option>
                {PROGRAM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() =>
                tab === 'occupations'
                  ? exportRowsToCsv(
                      'io-expert-metiers.csv',
                      ['Métier', 'Secteur', 'Niveau requis', 'Séries recommandées', 'Fourchette FCFA', 'Débouchés CI'],
                      filteredOccupations.map((o) => [
                        o.title,
                        o.sector,
                        o.required_level,
                        o.recommended_series,
                        o.salary_range_fcfa,
                        o.outlook_ci,
                      ])
                    )
                  : exportRowsToCsv(
                      'io-expert-filieres-formations.csv',
                      ['Filière', 'Type', 'Établissement', 'Statut', 'Ville / DRENA', 'Durée (ans)', 'Coût indicatif FCFA', 'Débouchés'],
                      filteredPrograms.map((p) => [
                        p.program_name,
                        p.program_type,
                        p.institution_name,
                        p.institution_sector,
                        p.city_drena,
                        String(p.duration_years),
                        p.estimated_cost_fcfa !== null ? String(p.estimated_cost_fcfa) : '',
                        p.career_outcomes,
                      ])
                    )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>
      )}

      {/* ONGLET 1 : Répertoire des métiers */}
      {tab === 'occupations' && (
        <div className="space-y-4">
          {filteredOccupations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-10 text-center">
              <p className="text-sm font-medium text-[#0B1F3A]">Aucun métier dans votre répertoire</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Cliquez sur « Charger référentiel CI » pour importer une base indicative de métiers en Côte d’Ivoire, ou ajoutez vos propres fiches.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredOccupations.map((o) => (
                <article key={o.id} className="flex flex-col rounded-lg border border-[#DCE3EE] bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#526580]">
                        {o.sector}
                        {o.is_priority_sector ? ' · Secteur porteur' : ''}
                      </p>
                      <h3 className="mt-1 font-display text-base font-semibold text-[#0B1F3A]">
                        {o.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditOccupation(o)}
                        className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                        aria-label="Modifier"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete({kind: 'occupation', id: o.id, label: o.title})}
                        className="rounded p-1.5 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {o.description && <p className="mt-2 text-sm text-[#42556E]">{o.description}</p>}
                  <dl className="mt-4 space-y-1.5 border-t border-[#E8EEF6] pt-3 text-xs text-[#42556E]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#64748B]">Niveau / Séries :</dt>
                      <dd className="text-right font-medium text-[#0B1F3A]">
                        {o.required_level || '—'} · {o.recommended_series || 'Toutes séries'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#64748B]">Fourchette indicative :</dt>
                      <dd className="text-right font-mono text-[#0B1F3A] tabular-nums">
                        {o.salary_range_fcfa || 'Non renseignée'}
                      </dd>
                    </div>
                    {o.outlook_ci && (
                      <div className="pt-1 text-[#526580]">
                        <span className="font-medium text-[#0B1F3A]">Débouchés CI : </span>
                        {o.outlook_ci}
                      </div>
                    )}
                  </dl>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ONGLET 2 : Filières & établissements de formation */}
      {tab === 'programs' && (
        <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
                <tr>
                  <th className="px-4 py-3">Filière / Diplôme</th>
                  <th className="px-4 py-3">Établissement de formation</th>
                  <th className="px-4 py-3">Accès & durée</th>
                  <th className="px-4 py-3">Coût indicatif</th>
                  <th className="px-4 py-3">Débouchés professionnels</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF6]">
                {filteredPrograms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                      Aucune filière enregistrée. Utilisez « Charger référentiel CI » ou ajoutez une filière.
                    </td>
                  </tr>
                ) : (
                  filteredPrograms.map((p) => (
                    <tr key={p.id} className="align-top hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0B1F3A]">{p.program_name}</p>
                        <p className="text-xs text-[#64748B]">
                          {p.program_type} · {p.sector}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-[#0F1E33]">{p.institution_name}</p>
                        <p className="text-[#64748B]">
                          {p.institution_sector} · {p.city_drena}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E] max-w-xs">
                        <p className="font-mono font-medium text-[#0B1F3A] tabular-nums">
                          {p.duration_years} an{p.duration_years > 1 ? 's' : ''}
                        </p>
                        <p className="text-[#64748B]">{p.entry_requirements || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#0B1F3A] tabular-nums whitespace-nowrap">
                        {p.estimated_cost_fcfa !== null ? formatFcfa(p.estimated_cost_fcfa) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#42556E] max-w-xs">
                        {p.career_outcomes || '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditProgram(p)}
                          className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete({kind: 'program', id: p.id, label: p.program_name})}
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

      {/* ONGLET 3 : Débouchés professionnels par secteur */}
      {tab === 'outlooks' && (
        <div className="space-y-4">
          {outlookBySector.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-10 text-center text-sm text-[#64748B]">
              Ajoutez ou chargez le référentiel métiers et filières pour explorer les débouchés par secteur.
            </div>
          ) : (
            outlookBySector.map((group) => (
              <section key={group.sector} className="rounded-lg border border-[#DCE3EE] bg-white p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E8EEF6] pb-3">
                  <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                    {group.sector}
                  </h2>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    {group.jobs.length} métier(s) · {group.programs.length} filière(s)
                  </p>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#526580]">Métiers associés</h3>
                    <ul className="mt-2 space-y-2 text-sm">
                      {group.jobs.length === 0 ? (
                        <li className="text-xs text-[#64748B]">Aucun métier renseigné.</li>
                      ) : (
                        group.jobs.map((j) => (
                          <li key={j.id} className="border-l-2 border-[#1D4ED8]/40 pl-3">
                            <p className="font-medium text-[#0B1F3A]">{j.title}</p>
                            <p className="text-xs text-[#64748B]">
                              Séries : {j.recommended_series || 'Toutes'} · {j.outlook_ci || j.required_level}
                            </p>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-[#526580]">Écoles & filières d’accès</h3>
                    <ul className="mt-2 space-y-2 text-sm">
                      {group.programs.length === 0 ? (
                        <li className="text-xs text-[#64748B]">Aucune filière renseignée.</li>
                      ) : (
                        group.programs.map((p) => (
                          <li key={p.id} className="border-l-2 border-[#0B1F3A]/30 pl-3">
                            <p className="font-medium text-[#0B1F3A]">{p.program_name}</p>
                            <p className="text-xs text-[#64748B]">
                              {p.institution_name} · {p.city_drena}
                              {p.estimated_cost_fcfa !== null ? ` · ${formatFcfa(p.estimated_cost_fcfa)}` : ''}
                            </p>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* ONGLET 4 : Statistiques */}
      {tab === 'stats' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Fiches métiers</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
                {formatNumberFr(occupations.length)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {occupations.filter((o) => o.is_priority_sector).length} en secteur porteur
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Filières de formation</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#1D4ED8] tabular-nums">
                {formatNumberFr(trainingPrograms.length)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {trainingPrograms.filter((p) => p.institution_sector === 'Public').length} publiques ·{' '}
                {trainingPrograms.filter((p) => p.institution_sector !== 'Public').length} privées / conv.
              </p>
            </div>
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
              <p className="text-xs font-medium text-[#526580]">Établissements recensés</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums">
                {formatNumberFr(institutionCount)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Répartis sur {outlookBySector.length} secteur(s)
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE3EE] bg-white p-6">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Couverture métiers et filières par secteur économique
            </h2>
            <div className="mt-5 h-72">
              {chartBySector.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-xs text-[#64748B]">
                  Aucune donnée disponible.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartBySector} margin={{top: 8, right: 8, left: -12, bottom: 0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="secteur" tick={{fill: '#526580', fontSize: 11}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{fill: '#526580', fontSize: 12}} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Bar dataKey="metiers" name="Métiers" fill="#0B1F3A" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="filieres" name="Filières" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE : Métier */}
      {occModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingOccId ? 'Modifier la fiche métier' : 'Ajouter un métier'}
              </h3>
              <button type="button" onClick={() => setOccModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveOccupation} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Intitulé du métier *</label>
                <input type="text" required value={occForm.title} onChange={(e) => setOccForm({...occForm, title: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Secteur d’activité</label>
                <select value={occForm.sector} onChange={(e) => setOccForm({...occForm, sector: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm">
                  {CAREER_SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Niveau requis</label>
                <input type="text" placeholder="Ex. BT / BTS / Bac +5" value={occForm.required_level} onChange={(e) => setOccForm({...occForm, required_level: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Séries recommandées</label>
                <input type="text" placeholder="Ex. C, D, F3" value={occForm.recommended_series} onChange={(e) => setOccForm({...occForm, recommended_series: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Fourchette salariale (FCFA)</label>
                <input type="text" placeholder="Ex. 250 000 – 600 000 FCFA" value={occForm.salary_range_fcfa} onChange={(e) => setOccForm({...occForm, salary_range_fcfa: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Description</label>
                <textarea rows={2} value={occForm.description} onChange={(e) => setOccForm({...occForm, description: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Débouchés en Côte d’Ivoire</label>
                <textarea rows={2} value={occForm.outlook_ci} onChange={(e) => setOccForm({...occForm, outlook_ci: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-sm text-[#0B1F3A] cursor-pointer">
                  <input type="checkbox" checked={occForm.is_priority_sector} onChange={(e) => setOccForm({...occForm, is_priority_sector: e.target.checked})} className="h-4 w-4 rounded" />
                  Secteur porteur / prioritaire
                </label>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setOccModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white">Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE : Filière de formation */}
      {progModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingProgId ? 'Modifier la filière' : 'Ajouter une filière de formation'}
              </h3>
              <button type="button" onClick={() => setProgModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProgram} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Nom de la filière / diplôme *</label>
                <input type="text" required value={progForm.program_name} onChange={(e) => setProgForm({...progForm, program_name: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Type de formation</label>
                <select value={progForm.program_type} onChange={(e) => setProgForm({...progForm, program_type: e.target.value as TrainingProgramType})} className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm">
                  {PROGRAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Secteur</label>
                <select value={progForm.sector} onChange={(e) => setProgForm({...progForm, sector: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm">
                  {CAREER_SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Établissement de formation *</label>
                <input type="text" required value={progForm.institution_name} onChange={(e) => setProgForm({...progForm, institution_name: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Statut</label>
                <select value={progForm.institution_sector} onChange={(e) => setProgForm({...progForm, institution_sector: e.target.value as EstablishmentSector})} className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm">
                  {ESTABLISHMENT_SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Ville / DRENA</label>
                <input type="text" value={progForm.city_drena} onChange={(e) => setProgForm({...progForm, city_drena: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Durée (années)</label>
                <input type="number" step="0.5" min="0.5" max="12" value={progForm.duration_years} onChange={(e) => setProgForm({...progForm, duration_years: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1F3A]">Coût indicatif / an (FCFA)</label>
                <input type="number" min="0" value={progForm.estimated_cost_fcfa} onChange={(e) => setProgForm({...progForm, estimated_cost_fcfa: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Conditions d’accès</label>
                <input type="text" value={progForm.entry_requirements} onChange={(e) => setProgForm({...progForm, entry_requirements: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B1F3A]">Débouchés professionnels</label>
                <textarea rows={2} value={progForm.career_outcomes} onChange={(e) => setProgForm({...progForm, career_outcomes: e.target.value})} className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setProgModalOpen(false)} className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]">Annuler</button>
                <button type="submit" className="rounded-md bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white">Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Confirmer la suppression"
        description={`Voulez-vous supprimer « ${pendingDelete?.label ?? ''} » ?`}
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
