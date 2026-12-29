import {useState} from 'react';
import {AlertCircle, BookOpen, Check, Loader2, RefreshCw, Sparkles, X} from 'lucide-react';
import {requestEmbeddings, requestRagAssistance, type AiTone} from '../lib/aiClient';
import {retrieveRelevantChunks} from '../lib/ragEngine';
import type {AiTaskType, DocumentChunk, RagCitation} from '../types/domain';

interface AiDraftModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  task: AiTaskType;
  defaultPrompt: string;
  dataContext: string;
  chunks: DocumentChunk[];
  geminiConfigured: boolean;
  applyLabel?: string;
  onApply: (text: string, citations: RagCitation[]) => void;
  onClose: () => void;
}

const TONE_OPTIONS: {value: AiTone; label: string}[] = [
  {value: 'institutionnel', label: 'Institutionnel CI'},
  {value: 'synthetique', label: 'Synthétique'},
  {value: 'operationnel', label: 'Opérationnel'},
];

export function AiDraftModal({
  open,
  title,
  subtitle,
  task,
  defaultPrompt,
  dataContext,
  chunks,
  geminiConfigured,
  applyLabel = 'Insérer le texte validé',
  onApply,
  onClose,
}: AiDraftModalProps) {
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [tone, setTone] = useState<AiTone>('institutionnel');
  const [useDocs, setUseDocs] = useState(chunks.length > 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [keyPoints, setKeyPoints] = useState<string[]>([]);
  const [missingNotes, setMissingNotes] = useState<string[]>([]);
  const [citations, setCitations] = useState<RagCitation[]>([]);
  const [usedIds, setUsedIds] = useState<string[]>([]);

  if (!open) return null;

  const handleGenerate = async () => {
    setError(null);
    if (!prompt.trim()) {
      setError('Précisez votre consigne rédactionnelle.');
      return;
    }
    setLoading(true);
    try {
      let queryEmbedding: number[] | null = null;
      const hasAnyEmb = useDocs && chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
      if (hasAnyEmb && geminiConfigured) {
        try {
          const [emb] = await requestEmbeddings([prompt.trim()]);
          queryEmbedding = emb ?? null;
        } catch {
          queryEmbedding = null;
        }
      }

      const retrieved = useDocs
        ? retrieveRelevantChunks(prompt, chunks, {queryEmbedding, topK: 5})
        : [];
      setCitations(retrieved);

      const res = await requestRagAssistance({
        task,
        prompt: prompt.trim(),
        dataContext,
        tone,
        sources: retrieved,
      });

      setDraft(res.content);
      setKeyPoints(res.key_points);
      setMissingNotes(res.missing_data_notes);
      setUsedIds(res.used_source_ids);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la génération.');
    } finally {
      setLoading(false);
    }
  };

  const usedCitations =
    usedIds.length > 0
      ? citations.filter((c) => usedIds.includes(c.source_id))
      : citations;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/55 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#DCE3EE] bg-white">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8EEF6] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[#1D4ED8]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="text-xs font-medium">Aide à la rédaction · Traitement serveur sécurisé</span>
            </div>
            <h2 className="mt-1 truncate font-display text-lg font-semibold text-[#0B1F3A]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#526580] hover:bg-[#EFF3F8]"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!geminiConfigured && (
            <div className="flex items-start gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                La clé serveur Gemini n’est pas détectée dans l’environnement actuel. Configurez-la dans{' '}
                <strong>Settings &gt; Secrets</strong> pour activer la génération.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#0B1F3A]">
              Consigne rédactionnelle
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F1E33] focus:border-[#1D4ED8] focus:outline-none"
              placeholder="Décrivez précisément le passage à rédiger..."
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#526580]">Registre :</span>
              {TONE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTone(opt.value)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    tone === opt.value
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#DCE3EE] bg-white text-[#526580] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#42556E]">
              <input
                type="checkbox"
                checked={useDocs}
                disabled={chunks.length === 0}
                onChange={(e) => setUseDocs(e.target.checked)}
                className="rounded border-[#CBD5E1] text-[#1D4ED8]"
              />
              Consulter mes documents PDF/Word ({chunks.length} passage(s))
            </label>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={loading || !geminiConfigured}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : draft ? (
                <RefreshCw className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {loading
                ? 'Rédaction en cours...'
                : draft
                ? 'Proposer une autre formulation'
                : 'Générer un projet rédigé'}
            </button>
            <span className="text-xs text-[#64748B]">
              Aucune donnée nominative d’élève ni note confidentielle n’est transmise.
            </span>
          </div>

          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {draft && (
            <div className="space-y-4 border-t border-[#E8EEF6] pt-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#0B1F3A]">
                    Projet rédigé — modifiable avant validation par l’Inspecteur
                  </label>
                  <span className="text-[11px] font-medium text-[#526580]">
                    Style administratif humanisé
                  </span>
                </div>
                <textarea
                  rows={8}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-sm leading-relaxed text-[#0F1E33] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>

              {keyPoints.length > 0 && (
                <div className="rounded-md border border-[#DCE3EE] bg-[#F8FAFC] p-3">
                  <p className="text-xs font-semibold text-[#0B1F3A]">Points clés relevés</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#42556E]">
                    {keyPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {missingNotes.length > 0 && (
                <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  <p className="font-semibold">Données manquantes ou limites signalées</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {missingNotes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              {usedCitations.length > 0 && (
                <div className="rounded-md border border-[#DCE3EE] bg-white p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A]">
                    <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    Sources documentaires vérifiables ({usedCitations.length})
                  </div>
                  <div className="mt-2 space-y-2">
                    {usedCitations.map((c) => (
                      <div key={c.source_id} className="rounded border border-[#E8EEF6] bg-[#F8FAFC] p-2.5 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-semibold text-[#0B1F3A]">
                            [{c.source_id}] {c.document_title}
                            {c.reference_code ? ` · Réf. ${c.reference_code}` : ''}
                          </span>
                          <span className="font-mono text-[11px] text-[#526580] tabular-nums">
                            {c.page_label} · pertinence {c.score}%
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-3 text-[#42556E]">{c.excerpt}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E8EEF6] bg-[#F8FAFC] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1F3A] hover:bg-[#EFF3F8]"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={() => {
              onApply(draft.trim(), usedCitations);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#112C52] disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {applyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
