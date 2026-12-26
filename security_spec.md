# Security Specification — PT. Cakrawala Supplay Chain Cloud Persistence

## 1. Data Invariants
1. Only a verified company administrator (`request.auth != null && request.auth.token.email_verified == true` and matching bootstrapped admin email `pt.cakrawala.supplay.chain@gmail.com` or having a trusted `/admins/{uid}` document) may read, create, update, or delete `/company_settings/main` or `/company_assets/{assetId}`.
2. No collection listing (`allow list: if false;`) is allowed on `/company_settings`, `/company_assets`, or `/admins` to prevent enumeration/scraping.
3. All document IDs are strictly constrained via `isValidId()` and fixed document names (`main` for settings; `logo | stampImage | signatureImage | materaiImage` for assets matching `assetKey`).
4. `ownerId` and `createdAt` are immutable after document creation. `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. Every string field enforces exact `.size()` bounds synchronized with `firebase-blueprint.json`, and `dataUrl` is capped at `650000` characters with an image data-URL regex check when non-empty.
6. Unknown/shadow fields are rejected on both `create` (`hasAll` + `hasOnly`) and `update` (`affectedKeys().hasOnly(...)`).
7. `/admins/{userId}` forbids all client writes to prevent self-assigned privilege escalation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read** of `/company_settings/main`.
2. **Unverified email spoof**: `email: "pt.cakrawala.supplay.chain@gmail.com"`, `email_verified: false` attempting write on `/company_settings/main`.
3. **Non-admin authenticated user** attempting `get` on `/company_settings/main` (PII protection for company email/phone/NPWP/bank).
4. **Collection list scraping**: `list` query on `/company_settings` or `/company_assets`.
5. **Shadow field injection** on create: adding `"isVerified": true` to `/company_settings/main`.
6. **Shadow field injection** on update: adding `"role": "superadmin"` to `/company_assets/logo`.
7. **ID poisoning**: writing `/company_settings/invalid..id` or arbitrary `/company_settings/other`.
8. **Mismatched asset key**: writing `/company_assets/logo` with `assetKey: "stampImage"`.
9. **Oversized payload (DoW)**: `dataUrl` with length `> 650000` characters or `companyName` with length `> 160`.
10. **Malicious data URL**: `dataUrl: "data:text/html;base64,PHNjcmlwdD4="` on `/company_assets/logo`.
11. **Timestamp spoofing / immutability breach**: altering `createdAt` or `ownerId` on update, or providing fake client `updatedAt`.
12. **Self-assigned admin escalation**: writing `/admins/{uid}` with `{ email: "attacker@example.com", role: "admin" }`.
