# Security Specification — IO EXPERT (Firestore & Supabase Zero-Trust RBAC)

## 1. Data Invariants
1. Every inspector has a personal email/password account (`request.auth.uid`) bound to **at most one** establishment (`role == 'inspector' => assigned_establishment_ids.size() <= 1`) enforced server-side in Firestore Security Rules and Supabase PostgreSQL RLS (`user_authorizations_inspector_single_est`). Inspectors covering multiple establishments use separate accounts with distinct emails and passwords.
2. `profiles/{profileId}` enforces `profileId == request.auth.uid`, `owner_id == request.auth.uid`, and forbids self-escalation to `national_admin` (only the bootstrap administrator or a delegated `national_admin` with `gestion_administrateurs` may grant `national_admin` roles).
3. `user_authorizations/{authzId}` and `email_authorizations/{emailKey}` are writable solely by an authorized `national_admin` (`gestion_affectations` / `gestion_administrateurs`); inspectors can read only their own authorization record.
4. All `list` queries on `establishments`, `classes`, `students`, `guardians`, `school_results`, `student_projects`, `interviews`, `interview_followups`, `orientation_choices`, `orientation_decisions`, `assignments`, `reorientations`, `activities`, and `reports` evaluate `canReadEst(...)` / `canReadEstDoc(...)` server-side — never delegated to client filters.
5. Child records (`guardians`, `school_results`, `student_projects`, `orientation_choices`, `orientation_decisions`, `assignments`, `reorientations`, `interview_followups`) carry `establishment_id` verified against the parent `students` / `interviews` document on create and update.
6. Original creator `owner_id`, document `id`, and `server_created_at` are immutable after creation, while authorized co-inspectors of the same establishment or `edition_donnees` administrators may update shared records.
7. `server_created_at` and `server_updated_at` must equal `request.time`.
8. Shadow fields are rejected via `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update; string sizes and numeric bounds are strictly capped.
9. National Administrator (`national_admin`) capabilities are bounded by explicit permission arrays (`supervision_nationale`, `supervision_drena`, `consultation_eleves`, `edition_donnees`, `gestion_affectations`, `gestion_etablissements`, `gestion_administrateurs`) and optional `supervised_drenas`.
10. Confidential notes (`health_accessibility_notes`, `confidential_notes`) are encrypted client-side with AES-GCM 256-bit before syncing.

## 2. Attack Payloads & Isolation Guarantees
1. **Cross-establishment read**: Inspector A (assigned to Est A) reads `students/{studentInEstB}` -> `PERMISSION_DENIED`.
2. **Unscoped list scrape**: Inspector A queries `students` without `where('establishment_id', '==', estA)` -> `PERMISSION_DENIED`.
3. **Unassigned establishment write**: Inspector A tries to create `students/{id}` with `establishment_id: estB` -> `PERMISSION_DENIED`.
4. **Role escalation on profile**: User A creates `profiles/{uid}` with `role: 'national_admin'` -> `PERMISSION_DENIED`.
5. **Privilege self-grant**: Inspector A writes to `user_authorizations/{uid}` or `email_authorizations/{email}` -> `PERMISSION_DENIED`.
6. **Read-only admin write**: National Admin with `supervision_nationale` + `consultation_eleves` (without `edition_donnees`) tries to update `students/{id}` -> `PERMISSION_DENIED`.
7. **Out-of-DRENA admin access**: DRENA-scoped admin (`supervised_drenas: ['Abidjan 1']`) reads student in `Bouaké 1` -> `PERMISSION_DENIED`.
8. **Shadow field injection**: Authorized user updates `students/{id}` adding `{ isVerified: true }` -> `PERMISSION_DENIED`.
9. **Immutable field tampering**: Authorized user updates `students/{id}` changing `owner_id` -> `PERMISSION_DENIED`.
10. **Mismatched child establishment_id**: User creates `orientation_choices/{id}` with `establishment_id: estA` pointing to `student_id` in `estB` -> `PERMISSION_DENIED`.
11. **Value poisoning (score out of range)**: Authorized user creates `school_results/{id}` with `score: 999` -> `PERMISSION_DENIED`.
12. **Unverified email write**: Unverified account (`email_verified: false`) writes any document -> `PERMISSION_DENIED`.
