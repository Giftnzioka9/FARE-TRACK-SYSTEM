# Security Specification — Matatu Payment Tracking System

## 1. Data Invariants
1. **Identity & Operator Email Isolation**: Every `Vehicle`, `Trip`, `Payment`, and `UserProfile` belongs strictly to its `ownerId` / `uid`, which MUST match `request.auth.uid` with `request.auth.token.email_verified == true` and `request.auth.token.email == 'nziokagift016@gmail.com'`.
2. **Relational Integrity**: A `Trip` or `Payment` cannot exist without a valid `vehicleId` referencing an existing `/vehicles/{vehicleId}` document owned by `request.auth.uid`. When `payment.tripId != ""`, it must reference an existing `/trips/{tripId}` document owned by `request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `ownerId`, `vehicleId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Terminal State Locking**: Once a `Trip` reaches `status == 'Settled'`, no further updates are permitted. Once a `Payment` reaches `status == 'Verified'`, no further updates are permitted.
5. **PII Isolation**: User email is stored exclusively under `/users/{userId}/private/{docId}` with `get`/`create`/`update` locked to `userId == request.auth.uid`. No `list` queries are permitted on private user profiles.
6. **Strict Bounds & Anti-Shadow Fields**: Every collection uses `keys().hasAll(...) && keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` on `update` alongside strict type, regex, enum, and `.size()` checks.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `auth = null` attempting `get`, `list`, or `create` on `/vehicles`, `/trips`, `/payments`. -> `PERMISSION_DENIED`
2. **Unverified Email Write**: `auth = { uid: 'u1', token: { email_verified: false } }` creating a vehicle. -> `PERMISSION_DENIED`
3. **Identity Spoofing on Create**: `u1` creating a `/vehicles/v1` with `ownerId: 'u2'`. -> `PERMISSION_DENIED`
4. **Orphaned Payment (Non-existent Vehicle)**: `u1` creating `/payments/p1` with `vehicleId: 'missing_veh'`. -> `PERMISSION_DENIED`
5. **Cross-Tenant Hijack**: `u1` creating `/payments/p1` with `vehicleId` belonging to `u2`. -> `PERMISSION_DENIED`
6. **Shadow / Ghost Field Injection**: `u1` creating `/vehicles/v1` with extra key `isAdmin: true` or `role: 'superadmin'`. -> `PERMISSION_DENIED`
7. **ID Poisoning (1.5KB ID)**: `u1` creating `/vehicles/${'A'.repeat(1500)}` or invalid chars `../admin`. -> `PERMISSION_DENIED`
8. **Client Timestamp Forgery**: `u1` creating `/payments/p1` with backdated `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`
9. **Negative or Zero Amount Payment**: `u1` creating `/payments/p1` with `amount: -500` or `amount: 0`. -> `PERMISSION_DENIED`
10. **OwnerId Mutation on Update**: `u1` updating `/vehicles/v1` to change `ownerId: 'u2'`. -> `PERMISSION_DENIED`
11. **Terminal State Bypass (Settled Trip)**: `u1` updating `/trips/t1` after `status == 'Settled'` to alter `passengerCount`. -> `PERMISSION_DENIED`
12. **PII Scraping / Cross-User Profile Read**: `u1` calling `get` or `list` on `/users/u2/private/profile`. -> `PERMISSION_DENIED`
