import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import {GoogleGenAI} from '@google/genai';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {
  AUTHORITATIVE_PLAN_PRICES_FCFA,
  buildWaveSignatureHeader,
  computeServerReceiptNumber,
  isSafeWaveLaunchUrl,
  verifyWaveSignatureHeader,
} from './src/lib/waveSecurity.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);

interface RawBodyRequest extends express.Request {
  rawBody?: string;
}

const app = express();
app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = buf.toString('utf8');
    },
  })
);

// Limiteur de débit léger par IP (protection quota serveur)
const rateBuckets = new Map<string, {count: number; resetAt: number}>();
function checkRateLimit(ip: string, maxPerMin = 40): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, {count: 1, resetAt: now + 60_000});
    return true;
  }
  if (bucket.count >= maxPerMin) return false;
  bucket.count += 1;
  return true;
}

// Initialisation serveur Gemini uniquement si la clé est présente
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

// Nettoyage léger des réponses JSON (évite toute erreur si des backticks apparaissent)
function parseJsonPayload<T>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const HUMANIZED_CI_SYSTEM_BASE =
  "Tu es un rédacteur administratif chevronné qui accompagne un Inspecteur d'Orientation du système éducatif de Côte d'Ivoire (DRENA / CIO). " +
  'Rédige en français institutionnel sobre, fluide, humain et immédiatement exploitable dans un document officiel ivoirien. ' +
  "INTERDICTIONS STRICTES : n'emploie aucune formule révélatrice d'une génération automatique (jamais « En tant qu'IA », « Il est important de noter », « En conclusion, force est de constater », « Dans un monde en constante évolution », « N'hésitez pas à », « Voici une proposition », ni méta-commentaire sur le texte). " +
  'Évite les titres Markdown décoratifs (#, ***) et les listes à puces excessives ; privilégie des paragraphes rédigés naturellement, des transitions sobres et un vocabulaire administratif authentique (constat, effectifs, cohorte, conseil de classe, DRENA, affectation, réorientation, accompagnement). ' +
  'RÈGLE DE VÉRACITÉ ABSOLUE : n’invente JAMAIS de chiffres, de dates, de numéros de circulaires/décrets, de noms d’établissements, ni d’identités d’élèves. Si une donnée manque dans les éléments fournis, signale-le sobrement (« donnée non renseignée à ce jour »). ' +
  'Ne restitue jamais de données nominatives de mineurs ni d’informations médicales/confidentielles. ' +
  'Quand tu t’appuies sur un passage fourni [S1], [S2], etc., mentionne la balise exacte [S1] juste après l’information concernée, et liste les identifiants réellement utilisés dans used_source_ids.';

const TASK_INSTRUCTIONS: Record<string, string> = {
  report_draft:
    'Tâche : Rédige le corps de section de rapport officiel demandé à partir des données chiffrées et passages documentaires fournis. Style rédigé, précis, prêt à être relu, ajusté et signé par l’Inspecteur d’Orientation.',
  stats_analysis:
    'Tâche : Analyse rigoureusement les statistiques fournies (ratios, équilibre filles/garçons, concordance vœux/décisions, taux de réalisation, écarts par niveau ou établissement). Distingue les faits chiffrés des hypothèses d’interprétation prudentes.',
  activities_synthesis:
    'Tâche : Produis une synthèse structurée et humaine des activités professionnelles réalisées et planifiées (nature des interventions, publics touchés, résultats observables, couverture des établissements).',
  recommendations:
    'Tâche : Formule des recommandations opérationnelles, réalistes et hiérarchisées (court terme, moyen terme, acteurs concernés : chef d’établissement, professeurs principaux, parents, DRENA/CIO) fondées uniquement sur les constats fournis.',
  interview_minutes:
    'Tâche : Rédige un compte rendu d’entretien professionnel anonymisé et factuel ainsi que des pistes de recommandations concrètes. Reste respectueux, nuancé et strictement limité aux éléments transmis (aucune donnée confidentielle sensible).',
  doc_search:
    'Tâche : Réalise une recherche documentaire ciblée à partir des seuls passages extraits ci-dessous. Résume ce que chaque source pertinente apporte précisément à la requête, en citant [S1], [S2], etc., sans extrapoler hors des textes.',
  doc_qa:
    'Tâche : Réponds avec exactitude à la question posée en t’appuyant exclusivement sur les passages documentaires et données autorisées fournis. Si la réponse ne figure pas dans les sources disponibles, indique-le clairement sans spéculer.',
};

const ragSchema = z.object({
  task: z.enum([
    'report_draft',
    'stats_analysis',
    'activities_synthesis',
    'recommendations',
    'interview_minutes',
    'doc_search',
    'doc_qa',
  ]),
  prompt: z.string().trim().min(2).max(6000),
  dataContext: z.string().max(24000).optional().default(''),
  tone: z.enum(['institutionnel', 'synthetique', 'operationnel']).optional().default('institutionnel'),
  sources: z
    .array(
      z.object({
        source_id: z.string().min(1).max(16),
        document_title: z.string().min(1).max(240),
        reference_code: z.string().max(120).optional().default(''),
        page_label: z.string().max(64).optional().default(''),
        excerpt: z.string().min(1).max(2500),
      })
    )
    .max(12)
    .optional()
    .default([]),
});

const embeddingsSchema = z.object({
  texts: z.array(z.string().min(1).max(2600)).min(1).max(32),
});

const extractPdfSchema = z.object({
  fileName: z.string().min(1).max(240),
  base64Data: z.string().min(16).max(8_500_000), // ~6 Mo binaire
});

// -----------------------------------------------------------------------------
// Route santé : retourne uniquement des booléens (jamais de secrets)
// -----------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'IO EXPERT',
    timezone: 'Africa/Abidjan',
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY ?? '').trim()),
    supabaseServerConfigured: Boolean(
      (process.env.SUPABASE_URL ?? '').trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
    ),
    waveConfigured: Boolean(
      (process.env.WAVE_API_KEY ?? '').trim() &&
        (process.env.WAVE_WEBHOOK_SECRET ?? '').trim()
    ),
  });
});

// -----------------------------------------------------------------------------
// Route Gemini simple (conservée pour compatibilité)
// -----------------------------------------------------------------------------
app.post('/api/gemini/assist', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local')) {
    res.status(429).json({error: 'Trop de requêtes. Patientez une minute avant de réessayer.'});
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY n’est pas configurée sur le serveur. Vérifiez la configuration dans Settings > Secrets.',
    });
    return;
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const contextText = typeof req.body?.context === 'string' ? req.body.context.trim() : '';

  if (!prompt) {
    res.status(400).json({error: 'Le champ prompt est requis.'});
    return;
  }
  if (prompt.length > 8000 || contextText.length > 24000) {
    res.status(400).json({error: 'La requête dépasse la taille maximale autorisée.'});
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: HUMANIZED_CI_SYSTEM_BASE,
      input: contextText ? `Contexte documentaire autorisé :\n${contextText}\n\nDemande :\n${prompt}` : prompt,
      store: false,
    });

    res.json({
      text: interaction.output_text ?? '',
      model: 'gemini-helium',
    });
  } catch (err) {
    console.error('Gemini assist error:', err);
    res.status(502).json({
      error: 'Le service de rédaction n’a pas pu traiter la demande pour le moment.',
    });
  }
});

// -----------------------------------------------------------------------------
// Route Embeddings vectoriels (gemini-embedding-2) pour le RAG hybride
// -----------------------------------------------------------------------------
app.post('/api/gemini/embeddings', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local', 25)) {
    res.status(429).json({error: 'Limite de requêtes d’indexation atteinte. Réessayez dans une minute.'});
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY non configurée sur le serveur.',
    });
    return;
  }

  const parsed = embeddingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Format de textes invalide pour l’indexation sémantique.'});
    return;
  }

  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: parsed.data.texts,
    });
    const embeddings = (result.embeddings ?? []).map((e) => e.values ?? []);
    if (embeddings.length !== parsed.data.texts.length) {
      res.status(502).json({error: 'Réponse vectorielle incomplète du serveur.'});
      return;
    }
    res.json({
      embeddings,
      model: 'gemini-embedding-2',
    });
  } catch (err) {
    console.error('Gemini embeddings error:', err);
    res.status(502).json({
      error: 'Impossible de générer les vecteurs sémantiques pour le moment.',
    });
  }
});

// -----------------------------------------------------------------------------
// Route principale RAG & Rédaction humanisée (citations vérifiables en JSON)
// -----------------------------------------------------------------------------
app.post('/api/gemini/rag', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local', 30)) {
    res.status(429).json({error: 'Trop de requêtes. Patientez une minute avant de réessayer.'});
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'La clé Gemini n’est pas encore configurée sur le serveur. Configurez-la dans Settings > Secrets.',
    });
    return;
  }

  const parsed = ragSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Paramètres de requête invalides.'});
    return;
  }

  const {task, prompt, dataContext, tone, sources} = parsed.data;
  const toneInstruction =
    tone === 'synthetique'
      ? 'Registre attendu : concis, direct, orienté décision.'
      : tone === 'operationnel'
      ? 'Registre attendu : pragmatique, structuré autour d’actions concrètes et de responsables.'
      : 'Registre attendu : institutionnel, posé, rédigé dans le style administratif ivoirien.';

  const formattedSources =
    sources.length > 0
      ? sources
          .map(
            (s) =>
              `[${s.source_id}] Document : « ${s.document_title} »` +
              (s.reference_code ? ` | Réf. : ${s.reference_code}` : '') +
              (s.page_label ? ` | ${s.page_label}` : '') +
              `\nExtrait : ${s.excerpt}`
          )
          .join('\n\n')
      : 'Aucun document externe PDF/Word pertinent n’a été sélectionné pour cette requête.';

  const composedInput = [
    dataContext ? `=== DONNÉES RÉELLES AGRÉGÉES DE IO EXPERT ===\n${dataContext}` : '',
    `=== PASSAGES DOCUMENTAIRES DISPONIBLES (SOURCES VÉRIFIABLES) ===\n${formattedSources}`,
    `=== CONSIGNE DE L'INSPECTEUR D'ORIENTATION ===\n${prompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${HUMANIZED_CI_SYSTEM_BASE}\n${TASK_INSTRUCTIONS[task]}\n${toneInstruction}`,
      input: composedInput,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            content: {
              type: 'string',
              description:
                'Texte final en français administratif humain, naturel et prêt à validation. Aucune trace d’IA ni méta-commentaire. Inclut les balises [S1], [S2] uniquement pour les passages réellement cités.',
            },
            key_points: {
              type: 'array',
              items: {type: 'string'},
              description: '3 à 5 points clés vérifiables extraits du constat ou des documents (sans invention).',
            },
            used_source_ids: {
              type: 'array',
              items: {type: 'string'},
              description: 'Liste exacte des identifiants sources (ex. ["S1", "S2"]) effectivement cités dans content.',
            },
            missing_data_notes: {
              type: 'array',
              items: {type: 'string'},
              description: 'Éléments manquants ou limites de données signalés sobrement à l’Inspecteur.',
            },
          },
          required: ['content', 'key_points', 'used_source_ids', 'missing_data_notes'],
        },
      },
    });

    const rawOutput = interaction.output_text ?? '';
    const allowedSourceIds = new Set(sources.map((s) => s.source_id));
    const json = parseJsonPayload<{
      content?: string;
      key_points?: string[];
      used_source_ids?: string[];
      missing_data_notes?: string[];
    }>(rawOutput);

    if (json && typeof json.content === 'string') {
      const verifiedIds = Array.isArray(json.used_source_ids)
        ? Array.from(new Set(json.used_source_ids.filter((id) => allowedSourceIds.has(id))))
        : [];
      res.json({
        content: json.content.trim(),
        key_points: Array.isArray(json.key_points)
          ? json.key_points.filter((p) => typeof p === 'string').slice(0, 8)
          : [],
        used_source_ids: verifiedIds,
        missing_data_notes: Array.isArray(json.missing_data_notes)
          ? json.missing_data_notes.filter((m) => typeof m === 'string').slice(0, 6)
          : [],
        model: 'gemini-helium',
      });
      return;
    }

    // Secours propre si le JSON structuré n’est pas parsable
    res.json({
      content: rawOutput.trim(),
      key_points: [],
      used_source_ids: sources
        .filter((s) => rawOutput.includes(`[${s.source_id}]`))
        .map((s) => s.source_id),
      missing_data_notes: [],
      model: 'gemini-helium',
    });
  } catch (err) {
    console.error('Gemini RAG error:', err);
    res.status(502).json({
      error: 'Erreur lors du traitement serveur. Vérifiez votre quota ou réessayez dans un instant.',
    });
  }
});

// -----------------------------------------------------------------------------
// Route OCR / Extraction de texte pour PDF scannés (multimodal Gemini)
// -----------------------------------------------------------------------------
app.post('/api/gemini/extract-pdf', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local', 10)) {
    res.status(429).json({error: 'Trop d’extractions PDF simultanées. Patientez une minute.'});
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY non configurée sur le serveur pour la reconnaissance OCR.',
    });
    return;
  }

  const parsed = extractPdfSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Fichier PDF invalide ou trop volumineux (max. 6 Mo pour l’OCR).'});
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Transcris fidèlement et intégralement le texte lisible de ce document PDF administratif en français. ' +
        'Conserve les numéros de pages sous la forme exacte "=== Page N ===" avant chaque page. ' +
        'N’ajoute aucun commentaire, aucun résumé, et n’invente jamais de passage illisible (indique "[illisible]").',
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: parsed.data.base64Data,
        },
        {
          type: 'text',
          text: `Transcris le contenu textuel du fichier « ${parsed.data.fileName} » page par page.`,
        },
      ],
      store: false,
    });

    res.json({
      text: (interaction.output_text ?? '').trim(),
      model: 'gemini-helium',
    });
  } catch (err) {
    console.error('Gemini PDF OCR error:', err);
    res.status(502).json({
      error: 'Échec de la reconnaissance de texte sur ce PDF. Essayez avec un PDF texte ou plus léger.',
    });
  }
});

// -----------------------------------------------------------------------------
// Routes paiement Wave (API officielle https://api.wave.com/v1/checkout/sessions)
// Aucune activation fictive : confirmation strictement vérifiée côté serveur.
// -----------------------------------------------------------------------------
const WAVE_DEFAULT_BASE_URL = 'https://api.wave.com';
const processedWebhookEvents = new Set<string>();

const createCheckoutSchema = z.object({
  ownerId: z.string().min(4).max(128),
  planCode: z.enum(['pro', 'premium']),
  billingCycle: z.enum(['monthly', 'annual']),
  clientReturnOrigin: z.string().url().optional(),
});

const verifySessionSchema = z.object({
  checkoutId: z.string().min(4).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  ownerId: z.string().min(4).max(128),
  planCode: z.enum(['pro', 'premium']),
  billingCycle: z.enum(['monthly', 'annual']),
});

function getSupabaseServiceClient() {
  const url = (process.env.SUPABASE_URL ?? '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {auth: {persistSession: false}});
}

function getWaveBaseUrl(): string {
  const raw = (process.env.WAVE_CHECKOUT_BASE_URL ?? WAVE_DEFAULT_BASE_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && (parsed.hostname === 'api.wave.com' || parsed.hostname.endsWith('.wave.com'))) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // fallback officiel
  }
  return WAVE_DEFAULT_BASE_URL;
}

function buildWaveRequestHeaders(rawBody: string): Record<string, string> {
  const apiKey = (process.env.WAVE_API_KEY ?? '').trim();
  const signingSecret = (process.env.WAVE_SIGNING_SECRET ?? '').trim();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (signingSecret) {
    headers['Wave-Signature'] = buildWaveSignatureHeader(
      Math.floor(Date.now() / 1000),
      rawBody,
      signingSecret
    );
  }
  return headers;
}

function resolveSafeReturnOrigin(candidate?: string): string {
  const envOrigin = (process.env.APP_URL ?? '').trim();
  if (envOrigin) {
    try {
      const u = new URL(envOrigin);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin;
    } catch {
      // ignore
    }
  }
  if (candidate) {
    try {
      const u = new URL(candidate);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin;
    } catch {
      // ignore
    }
  }
  return `http://localhost:${port}`;
}

function buildNextSubscriptionPeriod(cycle: 'monthly' | 'annual', currentEndIso?: string | null) {
  const now = new Date();
  const baseMs =
    currentEndIso && new Date(currentEndIso).getTime() > now.getTime()
      ? new Date(currentEndIso).getTime()
      : now.getTime();
  const start = new Date(baseMs);
  const end = new Date(baseMs);
  if (cycle === 'annual') end.setUTCFullYear(end.getUTCFullYear() + 1);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return {startIso: start.toISOString(), endIso: end.toISOString()};
}

function buildLicenseKey(ownerId: string, plan: 'pro' | 'premium'): string {
  const prefix = plan === 'premium' ? 'IOPR' : 'IOEX';
  const clean = ownerId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().padEnd(12, '0');
  return `${prefix}-${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

async function activateSubscriptionInSupabase(params: {
  ownerId: string;
  planCode: 'pro' | 'premium';
  billingCycle: 'monthly' | 'annual';
  checkoutId: string;
  transactionId?: string | null;
  amountFcfa: number;
  clientReference?: string | null;
  viaWebhook: boolean;
}) {
  const sb = getSupabaseServiceClient();
  if (!sb) return null;

  const {data: existingSub} = await sb
    .from('subscriptions')
    .select('id, current_period_end')
    .eq('owner_id', params.ownerId)
    .maybeSingle();

  const {startIso, endIso} = buildNextSubscriptionPeriod(
    params.billingCycle,
    (existingSub as {current_period_end?: string | null} | null)?.current_period_end ?? null
  );
  const licenseKey = buildLicenseKey(params.ownerId, params.planCode);
  const receiptNumber = computeServerReceiptNumber(params.checkoutId);
  const nowIso = new Date().toISOString();

  const {data: upsertedSub} = await sb
    .from('subscriptions')
    .upsert(
      {
        owner_id: params.ownerId,
        plan_code: params.planCode,
        status: 'active',
        license_key: licenseKey,
        price_fcfa: params.amountFcfa,
        billing_cycle: params.billingCycle,
        current_period_start: startIso,
        current_period_end: endIso,
        provider: 'wave',
        provider_reference: params.checkoutId,
        verified_at: nowIso,
      },
      {onConflict: 'owner_id'}
    )
    .select('id')
    .maybeSingle();

  await sb.from('payments').upsert(
    {
      owner_id: params.ownerId,
      subscription_id: (upsertedSub as {id?: string} | null)?.id ?? null,
      plan_code: params.planCode,
      billing_cycle: params.billingCycle,
      provider: 'wave',
      provider_checkout_id: params.checkoutId,
      provider_transaction_id: params.transactionId ?? null,
      client_reference: params.clientReference ?? `IO-${params.checkoutId}`,
      receipt_number: receiptNumber,
      amount_fcfa: params.amountFcfa,
      currency: 'XOF',
      status: 'succeeded',
      verified_by_webhook: params.viaWebhook,
      verified_by_server: true,
      paid_at: nowIso,
    },
    {onConflict: 'provider_checkout_id'}
  );

  return {startIso, endIso, licenseKey, receiptNumber, verifiedAt: nowIso};
}

app.get('/api/payments/wave/status', (_req, res) => {
  const apiKeyConfigured = Boolean((process.env.WAVE_API_KEY ?? '').trim());
  const signingSecretConfigured = Boolean((process.env.WAVE_SIGNING_SECRET ?? '').trim());
  const webhookSecretConfigured = Boolean((process.env.WAVE_WEBHOOK_SECRET ?? '').trim());
  const supabaseServiceConfigured = Boolean(
    (process.env.SUPABASE_URL ?? '').trim() && (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  );
  res.json({
    configured: apiKeyConfigured,
    signingSecretConfigured,
    webhookSecretConfigured,
    supabaseServiceConfigured,
    mode: apiKeyConfigured && webhookSecretConfigured ? 'live_ready' : 'missing_keys',
    apiBaseUrl: getWaveBaseUrl(),
  });
});

app.post('/api/payments/wave/create-checkout', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local', 20)) {
    res.status(429).json({error: 'Trop de demandes de paiement. Patientez une minute.'});
    return;
  }

  const parsed = createCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Paramètres de souscription invalides.'});
    return;
  }

  const apiKey = (process.env.WAVE_API_KEY ?? '').trim();
  if (!apiKey) {
    res.status(501).json({
      status: 'not_configured',
      error:
        'Passerelle Wave non configurée : renseignez WAVE_API_KEY et WAVE_WEBHOOK_SECRET dans les secrets serveur (Settings > Secrets). Aucun paiement n’a été simulé.',
    });
    return;
  }

  const {ownerId, planCode, billingCycle, clientReturnOrigin} = parsed.data;
  const safeOwnerRef = ownerId.replace(/[^a-zA-Z0-9_-]/g, '');
  // Prix strictement imposé côté serveur (impossible à falsifier depuis le navigateur)
  const amountFcfa = AUTHORITATIVE_PLAN_PRICES_FCFA[planCode][billingCycle];
  const clientReference = `io:${safeOwnerRef}:${planCode}:${billingCycle}:${Date.now()}`;
  const returnOrigin = resolveSafeReturnOrigin(clientReturnOrigin);
  const successUrl = `${returnOrigin}/?wave_status=success&ref=${encodeURIComponent(clientReference)}`;
  const errorUrl = `${returnOrigin}/?wave_status=error&ref=${encodeURIComponent(clientReference)}`;

  const payload = {
    amount: String(amountFcfa),
    currency: 'XOF',
    error_url: errorUrl,
    success_url: successUrl,
    client_reference: clientReference,
  };
  const rawBody = JSON.stringify(payload);

  try {
    const waveResp = await fetch(`${getWaveBaseUrl()}/v1/checkout/sessions`, {
      method: 'POST',
      headers: buildWaveRequestHeaders(rawBody),
      body: rawBody,
    });
    const waveData = (await waveResp.json().catch(() => ({}))) as {
      id?: string;
      wave_launch_url?: string;
      when_expires?: string;
      message?: string;
    };

    if (!waveResp.ok || !waveData.id || !waveData.wave_launch_url) {
      res.status(502).json({
        error: waveData.message || 'Wave n’a pas pu ouvrir la session de paiement.',
      });
      return;
    }

    if (!isSafeWaveLaunchUrl(waveData.wave_launch_url)) {
      res.status(502).json({error: 'URL de paiement Wave rejetée par la politique de sécurité.'});
      return;
    }

    const sb = getSupabaseServiceClient();
    if (sb) {
      await sb.from('payments').upsert(
        {
          owner_id: ownerId,
          plan_code: planCode,
          billing_cycle: billingCycle,
          provider: 'wave',
          provider_checkout_id: waveData.id,
          client_reference: clientReference,
          amount_fcfa: amountFcfa,
          currency: 'XOF',
          status: 'pending',
          verified_by_server: false,
        },
        {onConflict: 'provider_checkout_id'}
      );
    }

    res.json({
      checkoutId: waveData.id,
      waveLaunchUrl: waveData.wave_launch_url,
      clientReference,
      amountFcfa,
      currency: 'XOF',
      expiresAt: waveData.when_expires ?? null,
    });
  } catch (err) {
    console.error('Wave create-checkout error:', err);
    res.status(502).json({error: 'Impossible de joindre l’API officielle Wave pour le moment.'});
  }
});

app.post('/api/payments/wave/verify-session', async (req, res) => {
  if (!checkRateLimit(req.ip || 'local', 20)) {
    res.status(429).json({error: 'Trop de vérifications simultanées. Patientez une minute.'});
    return;
  }

  const parsed = verifySessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Identifiant de session Wave invalide.'});
    return;
  }

  const apiKey = (process.env.WAVE_API_KEY ?? '').trim();
  if (!apiKey) {
    res.status(501).json({
      status: 'not_configured',
      error: 'WAVE_API_KEY absente côté serveur. Vérification impossible sans identifiants marchands.',
    });
    return;
  }

  const {checkoutId, ownerId, planCode, billingCycle} = parsed.data;
  const expectedAmount = AUTHORITATIVE_PLAN_PRICES_FCFA[planCode][billingCycle];

  try {
    const waveResp = await fetch(
      `${getWaveBaseUrl()}/v1/checkout/sessions/${encodeURIComponent(checkoutId)}`,
      {
        method: 'GET',
        headers: buildWaveRequestHeaders(''),
      }
    );
    const sessionData = (await waveResp.json().catch(() => ({}))) as {
      id?: string;
      amount?: string;
      currency?: string;
      payment_status?: string;
      checkout_status?: string;
      transaction_id?: string;
      client_reference?: string;
    };

    if (!waveResp.ok || !sessionData.id) {
      res.status(404).json({error: 'Session de paiement introuvable auprès de Wave.'});
      return;
    }

    const paidAmount = Number(sessionData.amount ?? 0);
    const isValidSuccess =
      sessionData.payment_status === 'succeeded' &&
      sessionData.currency === 'XOF' &&
      paidAmount === expectedAmount;

    if (!isValidSuccess) {
      res.json({
        verified: false,
        paymentStatus: sessionData.payment_status ?? 'pending',
        checkoutStatus: sessionData.checkout_status ?? 'open',
        amountFcfa: paidAmount,
        message: 'Le paiement n’est pas encore confirmé par Wave.',
      });
      return;
    }

    const activated = await activateSubscriptionInSupabase({
      ownerId,
      planCode,
      billingCycle,
      checkoutId: sessionData.id,
      transactionId: sessionData.transaction_id ?? null,
      amountFcfa: expectedAmount,
      clientReference: sessionData.client_reference ?? null,
      viaWebhook: false,
    });

    const fallbackPeriod = buildNextSubscriptionPeriod(billingCycle, null);
    res.json({
      verified: true,
      paymentStatus: 'succeeded',
      checkoutId: sessionData.id,
      transactionId: sessionData.transaction_id ?? null,
      amountFcfa: expectedAmount,
      currency: 'XOF',
      planCode,
      billingCycle,
      licenseKey: activated?.licenseKey ?? buildLicenseKey(ownerId, planCode),
      receiptNumber: activated?.receiptNumber ?? computeServerReceiptNumber(sessionData.id),
      periodStart: activated?.startIso ?? fallbackPeriod.startIso,
      periodEnd: activated?.endIso ?? fallbackPeriod.endIso,
      verifiedAt: activated?.verifiedAt ?? new Date().toISOString(),
    });
  } catch (err) {
    console.error('Wave verify-session error:', err);
    res.status(502).json({error: 'Erreur de vérification serveur auprès de Wave.'});
  }
});

app.post('/api/payments/wave/webhook', async (req, res) => {
  const secret = (process.env.WAVE_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    res.status(501).json({
      error: 'WAVE_WEBHOOK_SECRET non configurée. Webhook rejeté par sécurité.',
    });
    return;
  }

  const rawBody = (req as RawBodyRequest).rawBody ?? JSON.stringify(req.body ?? {});
  const signatureHeader = req.header('Wave-Signature') ?? req.header('wave-signature');
  const check = verifyWaveSignatureHeader(signatureHeader, rawBody, secret);

  if (!check.valid) {
    res.status(401).json({error: 'Signature Wave invalide ou expirée.'});
    return;
  }

  const event = (req.body ?? {}) as {
    id?: string;
    type?: string;
    data?: {
      id?: string;
      amount?: string;
      currency?: string;
      payment_status?: string;
      transaction_id?: string;
      client_reference?: string;
    };
  };

  if (event.id && processedWebhookEvents.has(event.id)) {
    res.status(200).json({received: true, duplicate: true});
    return;
  }

  const sb = getSupabaseServiceClient();
  if (sb && event.id) {
    const {data: existingEvent} = await sb
      .from('wave_webhook_events')
      .select('event_id')
      .eq('event_id', event.id)
      .maybeSingle();
    if (existingEvent) {
      processedWebhookEvents.add(event.id);
      res.status(200).json({received: true, duplicate: true});
      return;
    }
    await sb.from('wave_webhook_events').insert({
      event_id: event.id,
      event_type: event.type ?? 'unknown',
      checkout_id: event.data?.id ?? null,
      signature_verified: true,
      payload: event,
    });
  }

  if (event.id) {
    processedWebhookEvents.add(event.id);
  }

  // Cross-vérification serveur-à-serveur avant toute activation de licence
  if (event.type === 'checkout.session.completed' && event.data?.id) {
    let ownerId = '';
    let planCode: 'pro' | 'premium' | null = null;
    let billingCycle: 'monthly' | 'annual' | null = null;
    let resolvedClientRef: string | null = event.data.client_reference ?? null;

    // Priorité : métadonnées autoritatives enregistrées en base lors de create-checkout
    if (sb) {
      const {data: pendingRow} = await sb
        .from('payments')
        .select('owner_id, plan_code, billing_cycle, client_reference')
        .eq('provider_checkout_id', event.data.id)
        .maybeSingle();
      if (pendingRow) {
        const row = pendingRow as {
          owner_id?: string;
          plan_code?: string;
          billing_cycle?: string;
          client_reference?: string | null;
        };
        ownerId = row.owner_id ?? '';
        planCode = row.plan_code === 'premium' ? 'premium' : row.plan_code === 'pro' ? 'pro' : null;
        billingCycle =
          row.billing_cycle === 'annual' ? 'annual' : row.billing_cycle === 'monthly' ? 'monthly' : null;
        resolvedClientRef = row.client_reference ?? resolvedClientRef;
      }
    }

    // Repli : lecture de client_reference si la ligne n'est pas encore présente en base
    if ((!ownerId || !planCode || !billingCycle) && event.data.client_reference) {
      const refParts = event.data.client_reference.split(':');
      ownerId = ownerId || (refParts[1] ?? '');
      planCode = planCode ?? (refParts[2] === 'premium' ? 'premium' : refParts[2] === 'pro' ? 'pro' : null);
      billingCycle =
        billingCycle ?? (refParts[3] === 'annual' ? 'annual' : refParts[3] === 'monthly' ? 'monthly' : null);
    }

    const apiKey = (process.env.WAVE_API_KEY ?? '').trim();

    if (ownerId && planCode && billingCycle && apiKey) {
      try {
        const verifyResp = await fetch(
          `${getWaveBaseUrl()}/v1/checkout/sessions/${encodeURIComponent(event.data.id)}`,
          {method: 'GET', headers: buildWaveRequestHeaders('')}
        );
        const verified = (await verifyResp.json().catch(() => ({}))) as {
          id?: string;
          amount?: string;
          currency?: string;
          payment_status?: string;
          transaction_id?: string;
        };
        const expectedAmount = AUTHORITATIVE_PLAN_PRICES_FCFA[planCode][billingCycle];
        if (
          verifyResp.ok &&
          verified.payment_status === 'succeeded' &&
          verified.currency === 'XOF' &&
          Number(verified.amount ?? 0) === expectedAmount
        ) {
          await activateSubscriptionInSupabase({
            ownerId,
            planCode,
            billingCycle,
            checkoutId: verified.id ?? event.data.id,
            transactionId: verified.transaction_id ?? event.data.transaction_id ?? null,
            amountFcfa: expectedAmount,
            clientReference: resolvedClientRef,
            viaWebhook: true,
          });
        }
      } catch (err) {
        console.error('Wave webhook cross-verify error:', err);
      }
    }
  }

  res.status(200).json({received: true});
});

async function startServer() {
  const httpServer = http.createServer(app);
  const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr ? {server: httpServer} : false,
        ws: enableHmr ? {server: httpServer} : false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });

    // When HMR is disabled in hosted preview iframes, Vite 8 still injects /@vite/client
    // which unconditionally opens a WebSocket. Serve a no-WS shim preserving CSS & HMR APIs.
    if (!enableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends (globalThis.HTMLElement || class {}) {
  close() {}
}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build introuvable. Lancez npm run build.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`IO EXPERT server listening on http://localhost:${port}`);
  });
}

void startServer();
