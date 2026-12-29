import {useState} from 'react';
import {Check, Copy, Download} from 'lucide-react';
import schemaSql from '../../../supabase/migrations/202612280001_io_expert_schema.sql?raw';
import rlsSql from '../../../supabase/migrations/202612280002_io_expert_rls.sql?raw';
import hybridSql from '../../../supabase/migrations/202612280003_io_expert_hybrid_sync.sql?raw';
import billingSql from '../../../supabase/migrations/202612280004_io_expert_billing_wave.sql?raw';
import rbacSql from '../../../supabase/migrations/202612280005_io_expert_rbac_establishments.sql?raw';
import singleEstSql from '../../../supabase/migrations/202612280006_io_expert_single_establishment.sql?raw';
import {ROADMAP_MODULES, SUPABASE_TABLE_INVENTORY} from '../../lib/ciReferentials';
import {downloadFile} from '../../lib/format';

export function ModulesOverviewView() {
  const [selectedSql, setSelectedSql] = useState<'schema' | 'rls' | 'hybrid' | 'billing' | 'rbac' | 'singleEst'>('schema');
  const [copied, setCopied] = useState(false);

  const activeContent =
    selectedSql === 'schema'
      ? schemaSql
      : selectedSql === 'rls'
      ? rlsSql
      : selectedSql === 'hybrid'
      ? hybridSql
      : selectedSql === 'billing'
      ? billingSql
      : selectedSql === 'rbac'
      ? rbacSql
      : singleEstSql;
  const activeFilename =
    selectedSql === 'schema'
      ? '202612280001_io_expert_schema.sql'
      : selectedSql === 'rls'
      ? '202612280002_io_expert_rls.sql'
      : selectedSql === 'hybrid'
      ? '202612280003_io_expert_hybrid_sync.sql'
      : selectedSql === 'billing'
      ? '202612280004_io_expert_billing_wave.sql'
      : selectedSql === 'rbac'
      ? '202612280005_io_expert_rbac_establishments.sql'
      : '202612280006_io_expert_single_establishment.sql';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-medium text-[#526580]">
          Architecture progressive · 28 tables PostgreSQL, RLS par établissement, règle 1 compte = 1 établissement et paiements Wave
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#0B1F3A]">
          Modules, migrations SQL et politiques RLS
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#526580]">
          Exécutez les six migrations SQL ci-dessous dans l’ordre (0001 → 0002 → 0003 → 0004 → 0005 → 0006) dans l’éditeur SQL de votre projet Supabase pour activer l’ensemble des tables, l’isolation stricte 1 compte = 1 établissement, la supervision nationale, la synchronisation hybride et la gestion des licences Wave.
        </p>
      </div>

      {/* Inspecteur et téléchargement direct des migrations SQL & RLS */}
      <section className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E8EEF6] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1 rounded-md bg-[#E8EEF6] p-1 self-start">
            <button
              type="button"
              onClick={() => setSelectedSql('schema')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'schema'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0001 · Schéma (26 tables)
            </button>
            <button
              type="button"
              onClick={() => setSelectedSql('rls')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'rls'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0002 · Sécurité RLS & Storage
            </button>
            <button
              type="button"
              onClick={() => setSelectedSql('hybrid')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'hybrid'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0003 · Stockage hybride & conflits
            </button>
            <button
              type="button"
              onClick={() => setSelectedSql('billing')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'billing'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0004 · Abonnements & Wave
            </button>
            <button
              type="button"
              onClick={() => setSelectedSql('rbac')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'rbac'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0005 · Affectations & Supervision
            </button>
            <button
              type="button"
              onClick={() => setSelectedSql('singleEst')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedSql === 'singleEst'
                  ? 'bg-white text-[#0B1F3A]'
                  : 'text-[#526580] hover:text-[#0B1F3A]'
              }`}
            >
              0006 · 1 compte = 1 étab.
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-[#F8FAFC]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copié' : 'Copier SQL'}
            </button>
            <button
              type="button"
              onClick={() => downloadFile(activeFilename, activeContent, 'text/sql;charset=utf-8')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#112C52]"
            >
              <Download className="h-3.5 w-3.5" />
              Télécharger .sql
            </button>
          </div>
        </div>
        <pre className="max-h-96 overflow-auto bg-[#071529] p-5 font-mono text-xs leading-relaxed text-[#E2E8F0]">
          {activeContent}
        </pre>
      </section>

      <section className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        <div className="border-b border-[#E8EEF6] px-5 py-4">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Inventaire des tables Supabase (RLS activé)
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Exécutez les fichiers SQL 0001 à 0004 dans l’éditeur SQL de votre projet Supabase (inclut <span className="font-mono">reorientations</span>, <span className="font-mono">device_id</span>, <span className="font-mono">wave_webhook_events</span> et les droits RLS lecture seule sur les licences et paiements).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E8EEF6] text-left text-sm">
            <thead className="bg-[#F8FAFC] text-xs font-medium text-[#526580]">
              <tr>
                <th className="px-4 py-2.5">Table PostgreSQL</th>
                <th className="px-4 py-2.5">Module</th>
                <th className="px-4 py-2.5">Phase</th>
                <th className="px-4 py-2.5">Politique de sécurité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8EEF6]">
              {SUPABASE_TABLE_INVENTORY.map((row) => (
                <tr key={row.name} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-[#0B1F3A]">
                    {row.name}
                  </td>
                  <td className="px-4 py-2.5 text-[#42556E]">{row.module}</td>
                  <td className="px-4 py-2.5 text-xs text-[#526580]">{row.phase}</td>
                  <td className="px-4 py-2.5 text-xs text-[#526580]">{row.security}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ROADMAP_MODULES.map((m) => (
          <article key={m.number} className="rounded-lg border border-[#DCE3EE] bg-white p-5">
            <p className="text-xs font-medium text-[#526580]">
              Module {m.number} · {m.phase}
            </p>
            <h2 className="mt-1.5 font-display text-base font-semibold text-[#0B1F3A]">
              {m.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#42556E]">{m.description}</p>
            <p className="mt-3 font-mono text-xs text-[#64748B]">{m.tables}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
