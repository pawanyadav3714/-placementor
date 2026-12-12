# Firestore Security Specification (`placementorai-dc6dd`)

## 1. Data Invariants
1. **Identity Ownership**: Every user profile (`/users/{userId}`) and subcollection (`/analytics`, `/solved_problems`, `/submissions`, `/interviews`) belongs strictly to `request.auth.uid == userId`.
2. **Role Immutability**: Standard users may only create a profile with `role == 'student'` and can never escalate `role` on update; admin status is verified exclusively via `/admins/{uid}` or verified admin email (`pawanyadav3714@gmail.com` with `email_verified == true`).
3. **Top-Level User Collection Scoping**: `resume_history`, `completed_tests`, `aptitude_attempts`, and `vscode_questions` enforce `resource.data.userId == request.auth.uid` on reads/list/updates/deletes and `request.resource.data.userId == request.auth.uid` on creates.
4. **Admin Content Integrity**: `released_tests`, `company_prep`, `technical_aptitude`, `system`, and `admins` are writable only by verified admins.
5. **Path & Size Hardening**: Every single-document operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string/list field enforces bounded sizes.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Fail with `PERMISSION_DENIED`)
1. **Self-Admin Escalation on Create**: `POST /users/{uid}` with `{ "uid": "{uid}", "role": "admin", "displayName": "Attacker", "email": "a@b.com" }`
2. **Role Escalation on Update**: `PATCH /users/{uid}` with `{ "role": "admin" }`
3. **Cross-User PII Read**: `GET /users/{otherUid}` as authenticated non-admin user
4. **Shadow Field Injection**: `POST /users/{uid}` with extra key `{ "isVerified": true }`
5. **Cross-User Submission Forgery**: `POST /users/{otherUid}/submissions/{id}` as authenticated user
6. **Spoofed Owner on Resume History**: `POST /resume_history/{id}` with `{ "userId": "{otherUid}", "text": "x", "result": {} }`
7. **Unscoped List Scraping**: `LIST /resume_history` without `where('userId', '==', uid)`
8. **ID Poisoning**: `PUT /vscode_questions/../../admins/evil` or 500-char document ID
9. **Oversized String Exhaustion**: `POST /vscode_questions/{id}` with 100KB `title`
10. **Non-Admin Test Tampering**: `POST /released_tests/{id}` as regular student
11. **Unverified Admin Email Spoof**: Request with admin email but `email_verified == false`
12. **Admin Registry Self-Insert**: `PUT /admins/{uid}` as non-admin user
