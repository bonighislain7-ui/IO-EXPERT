import {useRef, useState, type ChangeEvent} from 'react';
import * as XLSX from 'xlsx';
import {Download, FileSpreadsheet, Upload, X} from 'lucide-react';
import {importStudentsBatch, type ImportedStudentRow} from '../../db/localDb';
import type {
  AcademicYear,
  Establishment,
  SchoolClass,
  StudentEnrollmentStatus,
} from '../../types/domain';

interface ExcelImportModalProps {
  open: boolean;
  ownerId: string;
  establishments: Establishment[];
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  onClose: () => void;
  onImported: (message: string) => void;
}

const VALID_STATUSES: StudentEnrollmentStatus[] = [
  'Actif',
  'Transféré',
  'Réorienté',
  'Abandon',
  'Diplômé',
];

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseBool(v: unknown): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'oui' || s === 'yes' || s === 'true' || s === '1' || s === 'o';
}

function parseGender(v: unknown): 'F' | 'M' {
  const s = String(v ?? '').trim().toUpperCase();
  if (s.startsWith('F')) return 'F';
  return 'M';
}

function parseDateValue(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) {
      const mm = String(d.m).padStart(2, '0');
      const dd = String(d.d).padStart(2, '0');
      return `${d.y}-${mm}-${dd}`;
    }
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const fr = s.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  return '';
}

function pickColumn(row: Record<string, unknown>, candidates: string[]): unknown {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    map.set(normalizeHeader(k), v);
  }
  for (const c of candidates) {
    if (map.has(c)) return map.get(c);
  }
  return '';
}

export function ExcelImportModal({
  open,
  ownerId,
  establishments,
  academicYears,
  classes,
  onClose,
  onImported,
}: ExcelImportModalProps) {
  const activeYear = academicYears.find((y) => y.is_active) ?? academicYears[0];
  const [establishmentId, setEstablishmentId] = useState(establishments[0]?.id ?? '');
  const [academicYearId, setAcademicYearId] = useState(activeYear?.id ?? '');
  const [classId, setClassId] = useState('');
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [parsedRows, setParsedRows] = useState<ImportedStudentRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const filteredClasses = classes.filter(
    (c) =>
      (!establishmentId || c.establishment_id === establishmentId) &&
      (!academicYearId || c.academic_year_id === academicYearId)
  );

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        Matricule: '24001122A',
        Nom: 'KONE',
        Prenoms: 'Awa Mariam',
        Sexe: 'F',
        'Date de naissance': '2011-04-12',
        'Lieu de naissance': 'Abidjan',
        Nationalite: 'Ivoirienne',
        Statut: 'Actif',
        Redoublant: 'Non',
        Boursier: 'Non',
        Responsable: 'Koné Moussa',
        Lien: 'Père',
        'Telephone responsable': '+225 07 00 00 00 00',
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Eleves');
    XLSX.writeFile(wb, 'modele-import-eleves-io-expert.xlsx');
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setError(null);
    setParsedRows([]);
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setError('Le fichier dépasse la taille maximale de 10 Mo.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, {type: 'array'});
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error('Aucune feuille trouvée dans le classeur.');
      const sheet = workbook.Sheets[firstSheet];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {defval: ''});
      if (rawJson.length === 0) {
        throw new Error('Le fichier ne contient aucune ligne d’élèves.');
      }

      const mapped: ImportedStudentRow[] = rawJson.map((raw) => {
        const statusRaw = String(pickColumn(raw, ['statut', 'status', 'enrollmentstatus'])).trim();
        const enrollment_status = VALID_STATUSES.includes(statusRaw as StudentEnrollmentStatus)
          ? (statusRaw as StudentEnrollmentStatus)
          : 'Actif';
        return {
          matricule: String(pickColumn(raw, ['matricule', 'code', 'id', 'numero'])).trim(),
          last_name: String(pickColumn(raw, ['nom', 'lastname', 'nomdefamille'])).trim(),
          first_name: String(pickColumn(raw, ['prenoms', 'prenom', 'firstname'])).trim(),
          gender: parseGender(pickColumn(raw, ['sexe', 'genre', 'gender'])),
          birth_date: parseDateValue(pickColumn(raw, ['datedenaissance', 'naissance', 'birthdate', 'datenaissance'])),
          birth_place: String(pickColumn(raw, ['lieudenaissance', 'lieu', 'birthplace'])).trim(),
          nationality: String(pickColumn(raw, ['nationalite', 'nationality'])).trim() || 'Ivoirienne',
          enrollment_status,
          repeating_grade: parseBool(pickColumn(raw, ['redoublant', 'redoublement', 'repeating'])),
          scholarship_holder: parseBool(pickColumn(raw, ['boursier', 'bourse', 'scholarship'])),
          guardian_name: String(pickColumn(raw, ['responsable', 'parent', 'tuteur', 'guardian'])).trim(),
          guardian_relationship: String(pickColumn(raw, ['lien', 'lienparente', 'relationship'])).trim() || 'Parent',
          guardian_phone: String(pickColumn(raw, ['telephoneresponsable', 'telephone', 'tel', 'contact'])).trim(),
        };
      });

      setFileName(file.name);
      setParsedRows(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lecture du fichier Excel impossible.');
    }
  };

  const handleImport = async () => {
    if (!establishmentId) {
      setError('Sélectionnez un établissement cible.');
      return;
    }
    if (parsedRows.length === 0) {
      setError('Chargez d’abord un fichier Excel ou CSV.');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const result = await importStudentsBatch(
        ownerId,
        establishmentId,
        academicYearId || null,
        classId || null,
        parsedRows,
        skipDuplicates
      );
      if (result.created === 0 && result.errors.length > 0) {
        setError(`Aucun élève importé. ${result.errors.slice(0, 3).join(' ')}`);
        return;
      }
      const errSuffix =
        result.errors.length > 0 ? ` (${result.errors.length} ligne(s) invalide(s) ignorée(s))` : '';
      onImported(
        `Import terminé : ${result.created} élève(s) ajouté(s), ${result.skipped} doublon(s) ignoré(s)${errSuffix}.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur durant l’importation.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[#DCE3EE] bg-white p-6">
        <div className="flex items-start justify-between border-b border-[#E8EEF6] pb-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-[#1D4ED8]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                Importer des élèves (Excel .xlsx / .xls / .csv)
              </h2>
              <p className="text-xs text-[#64748B]">
                Traitement 100 % local dans le navigateur. Aucun fichier n’est envoyé à un service externe.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#526580] hover:bg-[#EFF3F8]"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-[#0B1F3A]">Établissement cible *</label>
            <select
              value={establishmentId}
              onChange={(e) => {
                setEstablishmentId(e.target.value);
                setClassId('');
              }}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
            >
              {establishments.map((est) => (
                <option key={est.id} value={est.id}>
                  {est.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0B1F3A]">Année scolaire</label>
            <select
              value={academicYearId}
              onChange={(e) => {
                setAcademicYearId(e.target.value);
                setClassId('');
              }}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="">Non assignée</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0B1F3A]">Classe cible (optionnel)</label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="">Sans classe pour l’instant</option>
              {filteredClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.level})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF]"
          >
            <Upload className="h-4 w-4" />
            Choisir un fichier Excel / CSV
          </button>
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
          >
            <Download className="h-4 w-4" />
            Télécharger modèle .xlsx
          </button>
          <label className="ml-auto inline-flex items-center gap-2 text-xs text-[#42556E] cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="h-4 w-4 rounded border-[#CBD5E1]"
            />
            Ignorer les matricules existants
          </label>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]">
            {error}
          </div>
        )}

        {parsedRows.length > 0 && (
          <div className="mt-5 overflow-hidden rounded-md border border-[#DCE3EE]">
            <div className="border-b border-[#E8EEF6] bg-[#F8FAFC] px-4 py-2.5 text-xs font-medium text-[#0B1F3A]">
              Aperçu : {fileName} · {parsedRows.length} ligne(s) détectée(s) (affichage des 8 premières)
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-xs">
                <thead className="bg-white text-[#526580]">
                  <tr>
                    <th className="px-3 py-2">Matricule</th>
                    <th className="px-3 py-2">Nom</th>
                    <th className="px-3 py-2">Prénoms</th>
                    <th className="px-3 py-2">Sexe</th>
                    <th className="px-3 py-2">Naissance</th>
                    <th className="px-3 py-2">Responsable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF6]">
                  {parsedRows.slice(0, 8).map((r, i) => (
                    <tr key={`${r.matricule}-${i}`}>
                      <td className="px-3 py-2 font-mono">{r.matricule || '—'}</td>
                      <td className="px-3 py-2 font-medium text-[#0B1F3A]">{r.last_name || '—'}</td>
                      <td className="px-3 py-2">{r.first_name || '—'}</td>
                      <td className="px-3 py-2">{r.gender}</td>
                      <td className="px-3 py-2 tabular-nums">{r.birth_date || '—'}</td>
                      <td className="px-3 py-2 text-[#526580]">{r.guardian_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3 border-t border-[#E8EEF6] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={importing || parsedRows.length === 0}
            onClick={() => void handleImport()}
            className="rounded-md bg-[#0B1F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-50"
          >
            {importing ? 'Importation...' : `Importer ${parsedRows.length} élève(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
