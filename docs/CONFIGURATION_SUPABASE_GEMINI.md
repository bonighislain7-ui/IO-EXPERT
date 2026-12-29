# Guide de configuration — Supabase, Gemini et Wave

Tant que les identifiants externes ne sont pas fournis, IO EXPERT fonctionne en **mode local sécurisé (IndexedDB / Dexie)** et affiche honnêtement l'état *Non configuré* pour les services cloud.

---

## 1. Configuration Supabase (PostgreSQL, Auth, Storage, RLS)

1. Créer un projet Supabase sur `https://supabase.com`.
2. Ouvrir **SQL Editor** et exécuter dans l'ordre :
   - `supabase/migrations/202612280001_io_expert_schema.sql` (26 tables, contraintes, index, triggers)
   - `supabase/migrations/202612280002_io_expert_rls.sql` (Row Level Security + buckets Storage privés)
3. Copier les clés publiques dans `.env` (ne jamais utiliser `service_role` côté navigateur) :
   ```env
   VITE_SUPABASE_URL=https://<votre-projet>.supabase.co
   VITE_SUPABASE_ANON_KEY=<votre-cle-anon-publique>
   ```
4. Côté serveur (uniquement dans `.env` serveur / Secrets) :
   ```env
   SUPABASE_URL=https://<votre-projet>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<votre-cle-service-role>
   ```
5. Redémarrer le serveur : l'écran de connexion utilisera automatiquement **Supabase Auth** et le bouton **Synchroniser** enverra la file d'attente IndexedDB vers PostgreSQL.

---

## 2. Configuration Gemini (côté serveur uniquement)

- Ne **jamais** préfixer la clé par `VITE_`.
- Définir `GEMINI_API_KEY` dans le panneau **Settings > Secrets** (ou dans le `.env` du serveur Express / secrets Supabase Edge Functions).
- L'application expose la route sécurisée `POST /api/gemini/assist` utilisant le SDK officiel `@google/genai` (`ai.interactions.create`, modèle `gemini-helium`, `store: false`).
- Ne jamais transmettre les noms, prénoms ou matricules de mineurs à l'IA.

---

## 3. Configuration Wave (paiements FCFA vérifiés)

1. Obtenir vos identifiants API officiels Wave Business.
2. Configurer uniquement côté serveur :
   ```env
   WAVE_API_KEY=<cle-api-serveur>
   WAVE_WEBHOOK_SECRET=<secret-webhook-hmac>
   WAVE_CHECKOUT_BASE_URL=<url-officielle-checkout>
   ```
3. Déployer le webhook (`POST /api/payments/wave/webhook` ou `supabase/functions/wave-webhook/index.ts`).
4. **Règle de sécurité** : aucune licence n'est jamais activée sur la seule base d'une capture d'écran ou d'une requête non signée.
