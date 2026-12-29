# Plan de tests — IO EXPERT (Phase 1)

| ID | Scénario | Résultat attendu |
| :--- | :--- | :--- |
| T01 | Création d'un compte local (e-mail + mot de passe ≥ 8 car.) | Profil créé dans IndexedDB, mot de passe haché PBKDF2-SHA256 |
| T02 | Déconnexion puis reconnexion avec mauvais mot de passe | Accès refusé avec message d'erreur explicite |
| T03 | Création d'une année scolaire (`2026-2027`) | Enregistrée localement, activée automatiquement, ajoutée à `sync_queue` |
| T04 | Tentative de création d'un doublon d'année (`2026-2027`) | Refusée avec message clair |
| T05 | Date de fin ≤ date de rentrée | Validation bloquante côté formulaire |
| T06 | Ajout / modification / export CSV d'un établissement | Persistance immédiate, export Excel UTF-8 (`;`) |
| T07 | Ajout d'une classe liée à établissement + année | Effectif total (`Filles + Garçons`) mis à jour dans le Tableau de bord et Recharts |
| T08 | Suppression d'un établissement ayant des classes | Bloquée par contrôle d'intégrité référentielle |
| T09 | Suppression d'une classe puis de l'établissement | Soft-delete (`deleted_at` renseigné) et opération `delete` mise en file `sync_queue` |
| T10 | Sauvegarde et restauration JSON | Export du bundle version 1 puis import idempotent sans perte |
| T11 | Mode hors ligne (coupure réseau) | Bandeau hors ligne visible, toutes les saisies CRUD restent fonctionnelles |
| T12 | Clic sur Synchroniser sans config Supabase | Message honnête indiquant que Supabase n'est pas configuré (aucune fausse synchro) |
| T13 | Isolation des comptes | Un second compte local ne voit pas les établissements/classes du premier |
| T14 | Distribution APK / .exe | Vérifier `capacitor.config.ts`, `electron/main.cjs` et `electron-builder.yml` |
