// Supabase Edge Function template — Webhook de paiement Wave vérifié
// Déployer via : supabase functions deploy wave-webhook
// Secrets requis côté serveur : WAVE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY
// Ne jamais activer un abonnement sur la base d'une capture d'écran ou d'un appel non signé.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Méthode non autorisée." }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const webhookSecret = Deno.env.get("WAVE_WEBHOOK_SECRET");
  if (!webhookSecret) {
    return new Response(
      JSON.stringify({
        error: "WAVE_WEBHOOK_SECRET non configurée. Aucune activation de licence effectuée.",
      }),
      { status: 501, headers: { "Content-Type": "application/json" } }
    );
  }

  const signatureHeader = req.headers.get("Wave-Signature");
  if (!signatureHeader) {
    return new Response(JSON.stringify({ error: "Signature Wave manquante." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(
    JSON.stringify({
      error: "Implémentation de vérification HMAC Wave à finaliser avec le contrat API officiel du prestataire.",
    }),
    { status: 501, headers: { "Content-Type": "application/json" } }
  );
});
