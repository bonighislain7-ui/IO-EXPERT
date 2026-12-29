import type {AiTaskType, RagCitation} from '../types/domain';

export type AiTone = 'institutionnel' | 'synthetique' | 'operationnel';

export interface RagApiResponse {
  content: string;
  key_points: string[];
  used_source_ids: string[];
  missing_data_notes: string[];
  model: string;
}

export async function requestRagAssistance(payload: {
  task: AiTaskType;
  prompt: string;
  dataContext?: string;
  tone?: AiTone;
  sources: RagCitation[];
}): Promise<RagApiResponse> {
  const res = await fetch('/api/gemini/rag', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      task: payload.task,
      prompt: payload.prompt,
      dataContext: payload.dataContext ?? '',
      tone: payload.tone ?? 'institutionnel',
      sources: payload.sources.map((s) => ({
        source_id: s.source_id,
        document_title: s.document_title,
        reference_code: s.reference_code,
        page_label: s.page_label,
        excerpt: s.excerpt,
      })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<RagApiResponse> & {error?: string};
  if (!res.ok) {
    throw new Error(data.error || `Échec de la requête serveur (${res.status}).`);
  }

  return {
    content: data.content ?? '',
    key_points: Array.isArray(data.key_points) ? data.key_points : [],
    used_source_ids: Array.isArray(data.used_source_ids) ? data.used_source_ids : [],
    missing_data_notes: Array.isArray(data.missing_data_notes) ? data.missing_data_notes : [],
    model: data.model ?? 'gemini-helium',
  };
}

export async function requestEmbeddings(texts: string[]): Promise<number[][]> {
  const res = await fetch('/api/gemini/embeddings', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({texts}),
  });
  const data = (await res.json().catch(() => ({}))) as {embeddings?: number[][]; error?: string};
  if (!res.ok || !Array.isArray(data.embeddings)) {
    throw new Error(data.error || 'Impossible de calculer les vecteurs sémantiques.');
  }
  return data.embeddings;
}

export async function requestPdfOcr(fileName: string, base64Data: string): Promise<string> {
  const res = await fetch('/api/gemini/extract-pdf', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({fileName, base64Data}),
  });
  const data = (await res.json().catch(() => ({}))) as {text?: string; error?: string};
  if (!res.ok) {
    throw new Error(data.error || 'Échec de l’extraction OCR du PDF.');
  }
  return data.text ?? '';
}
