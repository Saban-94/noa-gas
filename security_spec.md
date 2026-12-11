# Security Specification — Noa Studio Architect (Firestore Zero-Trust Rules)

## 1. Data Invariants
1. Global default-deny catch-all at the top of `match /databases/{database}/documents`.
2. Every read/write requires authenticated user with `request.auth.token.email_verified == true`.
3. Bootstrapped admins (`hsaban2025@gmail.com`, `rami.msarwa1@gmail.com`) MUST verify `request.auth.token.email_verified == true`.
4. Every document containing PII (`whatsapp_contacts`, `handoffs`, `noa_tasks`, `calendar_events`, `noa_configs`) enforces `isOwner(existing()) || isAdmin()` on `get` and `list`, and verifies `incoming().ownerUid == request.auth.uid` on `create`.
5. Terminal state lock: once `handoffs` or `noa_tasks` reaches `done`, only an admin can re-open or update it.
6. Every document ID (`phoneKey`, `handoffId`, `taskId`, `eventId`, `configId`, `uid`) is validated with `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on single-doc paths.
7. Every string has an explicit `.size()` bound and every array (`blockedPhones`) has `.size() <= 30` and first-element type validation.
8. Strict timestamps: `createdAt == request.time` on create and immutable on update; `updatedAt == request.time` on create and update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/whatsapp_contacts/972508861080`.
2. Unverified email spoof claim (`email: "hsaban2025@gmail.com"`, `email_verified: false`) writing to `/noa_configs/noa_server_main`.
3. Owner spoofing: creating `/whatsapp_contacts/972541112233` with `ownerUid: "victim_uid"`.
4. Ghost/shadow field injection: adding `isVerified: true` on `/handoffs/h_1` create or update.
5. Oversized ID poisoning: document ID longer than 128 chars or containing invalid symbols (`/whatsapp_contacts/bad$id`).
6. Oversized string DoW payload: `memorySummary` of 25,000 chars on `/whatsapp_contacts/972508861080`.
7. Unbounded array injection: `blockedPhones` array of 50 entries or non-string element `[123]` on `/noa_configs/noa_server_main`.
8. Non-owner PII read (`get` or unbounded `list`) on another user's `/whatsapp_contacts/{phoneKey}`.
9. Update-gap attempt changing immutable `ownerUid` or `createdAt` on `/noa_tasks/t_1`.
10. Non-admin updating terminal-locked `/handoffs/h_done` where `existing().status == 'done'`.
11. Self-escalation: standard user creating `/admins/self_uid` with `role: "super_admin"`.
12. Client-forged timestamp (`updatedAt` set to past date instead of `request.time`) on `/calendar_events/ev_1`.
