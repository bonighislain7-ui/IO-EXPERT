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
  CalendarCheck2,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {saveActivity, softDeleteActivity} from '../../db/localDb';
import {exportRowsToCsv, formatDateFr, formatNumberFr} from '../../lib/format';
import {ConfirmDialog} from '../ConfirmDialog';
import type {
  AcademicYear,
  ActivityStatus,
  ActivityType,
  Establishment,
  ProfessionalActivity,
} from '../../types/domain';

interface ActivitiesViewProps {
  ownerId: string;
  academicYears: AcademicYear[];
  establishments: Establishment[];
  activities: ProfessionalActivity[];
  onOpenReports: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const ACTIVITY_TYPES: ActivityType[] = [
  'Réunion',
  'Séance d’information',
  'Conférence',
  'Journée carrières',
  'Intervention en classe',
  'Atelier projet',
  'Commission d’orientation',
  'Visite d’établissement',
  'Autre',
];

const ACTIVITY_STATUSES: ActivityStatus[] = ['Planifiée', 'Réalisée', 'Reportée', 'Annulée'];

export function ActivitiesView({
  ownerId,
  academicYears,
  establishments,
  activities,
  onOpenReports,
  onToast,
}: ActivitiesViewProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0] ?? null;

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProfessionalActivity | null>(null);

  const [form, setForm] = useState({
    academic_year_id: activeYear?.id ?? '',
    establishment_id: '',
    activity_type: 'Séance d’information' as ActivityType,
    title: '',
    activity_date: new Date().toISOString().slice(0, 10),
    start_time: '09:00',
    duration_minutes: '90',
    location: '',
    target_audience: '',
    participants_count: '0',
    girls_count: '',
    boys_count: '',
    objectives: '',
    summary: '',
    outcomes: '',
    recommendations: '',
    status: 'Planifiée' as ActivityStatus,
  });

  const yearMap = useMemo(() => new Map(academicYears.map((y) => [y.id, y.label])), [academicYears]);
  const estMap = useMemo(() => new Map(establishments.map((e) => [e.id, e.name])), [establishments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities
      .filter((a) => {
        if (typeFilter !== 'all' && a.activity_type !== typeFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (yearFilter !== 'all' && a.academic_year_id !== yearFilter) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          a.location.toLowerCase().includes(q) ||
          a.target_audience.toLowerCase().includes(q) ||
          a.activity_type.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.activity_date.localeCompare(a.activity_date));
  }, [activities, search, typeFilter, statusFilter, yearFilter]);

  const stats = useMemo(() => {
    const done = filtered.filter((a) => a.status === 'Réalisée').length;
    const planned = filtered.filter((a) => a.status === 'Planifiée').length;
    const careerDays = filtered.filter((a) => a.activity_type === 'Journée carrières').length;
    const totalParticipants = filtered.reduce((sum, a) => sum + a.participants_count, 0);

    const byTypeMap = new Map<string, {type: string; activites: number; participants: number}>();
    for (const a of filtered) {
      const short = a.activity_type.length > 18 ? `${a.activity_type.slice(0, 17)}…` : a.activity_type;
      const cur = byTypeMap.get(short) ?? {type: short, activites: 0, participants: 0};
      cur.activites += 1;
      cur.participants += a.participants_count;
      byTypeMap.set(short, cur);
    }
    return {
      done,
      planned,
      careerDays,
      totalParticipants,
      chartData: Array.from(byTypeMap.values()),
    };
  }, [filtered]);

  const openCreate = () => {
    if (!activeYear) {
      onToast('Créez d’abord une année scolaire avant d’enregistrer une activité.', 'error');
      return;
    }
    setEditingId(null);
    setForm({
      academic_year_id: activeYear.id,
      establishment_id: establishments[0]?.id ?? '',
      activity_type: 'Séance d’information',
      title: '',
      activity_date: new Date().toISOString().slice(0, 10),
      start_time: '09:00',
      duration_minutes: '90',
      location: '',
      target_audience: '',
      participants_count: '0',
      girls_count: '',
      boys_count: '',
      objectives: '',
      summary: '',
      outcomes: '',
      recommendations: '',
      status: 'Planifiée',
    });
    setModalOpen(true);
  };

  const openEdit = (a: ProfessionalActivity) => {
    setEditingId(a.id);
    setForm({
      academic_year_id: a.academic_year_id,
      establishment_id: a.establishment_id ?? '',
      activity_type: a.activity_type,
      title: a.title,
      activity_date: a.activity_date,
      start_time: a.start_time,
      duration_minutes: a.duration_minutes !== null ? String(a.duration_minutes) : '',
      location: a.location,
      target_audience: a.target_audience,
      participants_count: String(a.participants_count),
      girls_count: a.girls_count !== null ? String(a.girls_count) : '',
      boys_count: a.boys_count !== null ? String(a.boys_count) : '',
      objectives: a.objectives,
      summary: a.summary,
      outcomes: a.outcomes,
      recommendations: a.recommendations,
      status: a.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.academic_year_id) {
      onToast('Sélectionnez une année scolaire.', 'error');
      return;
    }
    setSaving(true);
    try {
      const girls = form.girls_count.trim() !== '' ? Math.max(0, Number(form.girls_count) || 0) : null;
      const boys = form.boys_count.trim() !== '' ? Math.max(0, Number(form.boys_count) || 0) : null;
      const explicitTotal = Math.max(0, Number(form.participants_count) || 0);
      const participantsTotal =
        explicitTotal === 0 && (girls !== null || boys !== null)
          ? (girls ?? 0) + (boys ?? 0)
          : explicitTotal;

      await saveActivity(
        ownerId,
        {
          academic_year_id: form.academic_year_id,
          establishment_id: form.establishment_id || null,
          activity_type: form.activity_type,
          title: form.title,
          activity_date: form.activity_date,
          start_time: form.start_time,
          duration_minutes: form.duration_minutes.trim() !== '' ? Math.max(0, Number(form.duration_minutes) || 0) : null,
          location: form.location,
          target_audience: form.target_audience,
          participants_count: participantsTotal,
          girls_count: girls,
          boys_count: boys,
          objectives: form.objectives,
          summary: form.summary,
          outcomes: form.outcomes,
          recommendations: form.recommendations,
          status: form.status,
        },
        editingId ?? undefined
      );
      onToast(editingId ? 'Activité mise à jour.' : 'Activité enregistrée.', 'success');
      setModalOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur d’enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await softDeleteActivity(ownerId, deleteTarget.id);
      onToast('Activité supprimée.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur de suppression.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'activites_professionnelles_io_expert.csv',
      ['Date', 'Année', 'Type', 'Intitulé', 'Établissement', 'Lieu', 'Public', 'Participants', 'Filles', 'Garçons', 'Statut'],
      filtered.map((a) => [
        a.activity_date,
        yearMap.get(a.academic_year_id) ?? '',
        a.activity_type,
        a.title,
        a.establishment_id ? estMap.get(a.establishment_id) ?? '' : 'Transversal / CIO',
        a.location,
        a.target_audience,
        String(a.participants_count),
        a.girls_count !== null ? String(a.girls_count) : '',
        a.boys_count !== null ? String(a.boys_count) : '',
        a.status,
      ])
    );
    onToast('Export CSV généré.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#526580]">
            Réunions · Séances d’information · Conférences · Journées carrières · Interventions
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
            Activités professionnelles
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenReports}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
          >
            <FileText className="h-4 w-4" />
            Produire un rapport
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            Nouvelle activité
          </button>
        </div>
      </div>

      {/* KPI */}
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Total activités</span>
            <CalendarCheck2 className="h-4 w-4" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(filtered.length)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {stats.done} réalisée(s) · {stats.planned} planifiée(s)
          </p>
        </div>
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <div className="flex items-center justify-between text-[#526580]">
            <span className="text-xs font-medium">Participants déclarés</span>
            <Users className="h-4 w-4" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(stats.totalParticipants)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Cumul sur le filtre actif</p>
        </div>
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <span className="text-xs font-medium text-[#526580]">Journées carrières</span>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
            {formatNumberFr(stats.careerDays)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Éditions enregistrées</p>
        </div>
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <span className="text-xs font-medium text-[#526580]">Taux de réalisation</span>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F3A] tabular-nums">
            {filtered.length > 0 ? `${Math.round((stats.done / filtered.length) * 100)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Activités au statut Réalisée</p>
        </div>
      </section>

      {/* Graphique */}
      {stats.chartData.length > 0 && (
        <section className="rounded-lg border border-[#DCE3EE] bg-white p-5">
          <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
            Participants déclarés par type d’activité
          </h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.chartData} margin={{top: 8, right: 12, left: -8, bottom: 0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="type" tick={{fill: '#526580', fontSize: 11}} axisLine={{stroke: '#CBD5E1'}} tickLine={false} />
                <YAxis tick={{fill: '#526580', fontSize: 11}} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="participants" name="Participants" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Filtres */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            placeholder="Rechercher une activité, un lieu, un public..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Tous les types</option>
          {ACTIVITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Tous les statuts</option>
          {ACTIVITY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
        >
          <option value="all">Toutes les années</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.label}
            </option>
          ))}
        </select>
      </div>

      {/* Liste */}
      <div className="divide-y divide-[#E8EEF6] rounded-lg border border-[#DCE3EE] bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-medium text-[#0B1F3A]">Aucune activité professionnelle enregistrée</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Enregistrez vos réunions, séances d’information, conférences et journées carrières pour alimenter automatiquement vos rapports officiels.
            </p>
          </div>
        ) : (
          filtered.map((a) => (
            <div key={a.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-[#526580] tabular-nums">
                  {formatDateFr(a.activity_date)}
                  {a.start_time ? ` à ${a.start_time}` : ''} · {a.activity_type} ·{' '}
                  <span
                    className={
                      a.status === 'Réalisée'
                        ? 'font-medium text-[#16A34A]'
                        : a.status === 'Annulée'
                        ? 'font-medium text-[#DC2626]'
                        : 'font-medium text-[#1D4ED8]'
                    }
                  >
                    {a.status}
                  </span>
                </p>
                <h3 className="font-display text-base font-semibold text-[#0B1F3A]">{a.title}</h3>
                <p className="text-xs text-[#42556E] tabular-nums">
                  {a.establishment_id ? estMap.get(a.establishment_id) ?? 'Établissement' : 'Activité transversale / CIO'}
                  {a.location ? ` · ${a.location}` : ''}
                  {a.target_audience ? ` · Public : ${a.target_audience}` : ''} ·{' '}
                  {formatNumberFr(a.participants_count)} participant(s)
                  {a.girls_count !== null || a.boys_count !== null
                    ? ` (${a.girls_count ?? 0} F / ${a.boys_count ?? 0} G)`
                    : ''}
                </p>
                {a.summary && <p className="pt-1 text-sm text-[#42556E] line-clamp-2">{a.summary}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(a)}
                  className="rounded p-2 text-[#526580] hover:bg-[#EFF3F8] hover:text-[#0B1F3A]"
                  aria-label={`Modifier ${a.title}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(a)}
                  className="rounded p-2 text-[#526580] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  aria-label={`Supprimer ${a.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal création / édition */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/60 p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
            <div className="flex items-center justify-between border-b border-[#E8EEF6] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                {editingId ? 'Modifier l’activité' : 'Nouvelle activité professionnelle'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Intitulé de l’activité *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({...form, title: e.target.value})}
                    placeholder="Ex. Journée d’information sur les filières scientifiques"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Type d’activité *</label>
                  <select
                    value={form.activity_type}
                    onChange={(e) => setForm({...form, activity_type: e.target.value as ActivityType})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    {ACTIVITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Statut</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({...form, status: e.target.value as ActivityStatus})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    {ACTIVITY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire *</label>
                  <select
                    required
                    value={form.academic_year_id}
                    onChange={(e) => setForm({...form, academic_year_id: e.target.value})}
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
                  <label className="block text-xs font-medium text-[#0B1F3A]">Établissement (optionnel)</label>
                  <select
                    value={form.establishment_id}
                    onChange={(e) => setForm({...form, establishment_id: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Activité transversale / DRENA / CIO</option>
                    {establishments.map((est) => (
                      <option key={est.id} value={est.id}>
                        {est.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Date *</label>
                  <input
                    type="date"
                    required
                    value={form.activity_date}
                    onChange={(e) => setForm({...form, activity_date: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Heure</label>
                    <input
                      type="time"
                      value={form.start_time}
                      onChange={(e) => setForm({...form, start_time: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Durée (min)</label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={form.duration_minutes}
                      onChange={(e) => setForm({...form, duration_minutes: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Lieu</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({...form, location: e.target.value})}
                    placeholder="Ex. Salle polyvalente, cour, CIO"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Public cible</label>
                  <input
                    type="text"
                    value={form.target_audience}
                    onChange={(e) => setForm({...form, target_audience: e.target.value})}
                    placeholder="Ex. Élèves 3e, Parents, Professeurs"
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Total participants</label>
                    <input
                      type="number"
                      min={0}
                      value={form.participants_count}
                      onChange={(e) => setForm({...form, participants_count: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Dont filles</label>
                    <input
                      type="number"
                      min={0}
                      value={form.girls_count}
                      onChange={(e) => setForm({...form, girls_count: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0B1F3A]">Dont garçons</label>
                    <input
                      type="number"
                      min={0}
                      value={form.boys_count}
                      onChange={(e) => setForm({...form, boys_count: e.target.value})}
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Objectifs</label>
                  <textarea
                    rows={2}
                    value={form.objectives}
                    onChange={(e) => setForm({...form, objectives: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B1F3A]">Compte rendu / déroulement</label>
                  <textarea
                    rows={3}
                    value={form.summary}
                    onChange={(e) => setForm({...form, summary: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Résultats / acquis</label>
                  <textarea
                    rows={2}
                    value={form.outcomes}
                    onChange={(e) => setForm({...form, outcomes: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1F3A]">Recommandations</label>
                  <textarea
                    rows={2}
                    value={form.recommendations}
                    onChange={(e) => setForm({...form, recommendations: e.target.value})}
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm text-[#0B1F3A]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#1D4ED8] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cette activité ?"
        description={`Voulez-vous supprimer « ${deleteTarget?.title ?? ''} » ?`}
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
