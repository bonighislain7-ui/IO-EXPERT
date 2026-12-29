import {CI_TIMEZONE} from './ciReferentials';

export function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-CI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: CI_TIMEZONE,
  }).format(d);
}

export function formatDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-CI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CI_TIMEZONE,
  }).format(d);
}

export function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-CI').format(amount)} FCFA`;
}

export function formatNumberFr(value: number): string {
  return new Intl.NumberFormat('fr-CI').format(value);
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const raw = String(val ?? '');
    const neutralized =
      typeof val === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (/[;"\n\r]/.test(neutralized)) {
      return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
  };
  const csv = [
    headers.map(escape).join(';'),
    ...rows.map((r) => r.map(escape).join(';')),
  ].join('\r\n');
  // BOM UTF-8 pour Excel francophone
  downloadFile(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8;');
}

export function syncStatusLabel(status: string): string {
  switch (status) {
    case 'synced':
      return 'Synchronisé';
    case 'conflict':
      return 'Conflit';
    case 'failed':
      return 'Échec sync';
    default:
      return 'En attente';
  }
}
