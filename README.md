# 🌟 SchoolPoints - Pilot Proof of Concept

A positive student reward and point-redemption web app built with Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, SQLite via Prisma, and an append-only points ledger.

This repository is the hardened **Option B** pilot proof of concept. It keeps the existing Next.js/SQLite stack and demo UI while enforcing the documented SchoolPoints business rules server-side. The research documentation that defines those rules is included at [docs/SchoolPoints_Completed_Chapters_1-3.docx](docs/SchoolPoints_Completed_Chapters_1-3.docx), with a rule-by-rule implementation matrix in [docs/IMPLEMENTATION_TRACEABILITY.md](docs/IMPLEMENTATION_TRACEABILITY.md).

> **Deliberate stack deviation:** the research proposal describes PHP 8.3+ / Laravel 13 / MySQL 8.4. This pilot deliberately stays on Next.js 16.4.6 / React 19.3.1 / Prisma 5.22 / SQLite to preserve the existing working application and demo, as agreed for Option B. The deviation, its consequences, and the unimplemented parts of the proposal's 17-entity model are recorded in the traceability document.

---

## 🚀 Quick Start (Windows PowerShell)

Requires **Node.js 24** or newer. All commands should be executed from the project root directory.

### 1. Install Dependencies
```powershell
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env`, then set unique secrets:
```powershell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Use the generated value for `SESSION_SECRET` (32+ characters). Generate a second value for `CRON_SECRET`, which protects the scheduled expiry endpoint. The app refuses to start sessions without a valid session secret; there is no fallback key.

Keep `DEMO_MODE=true` for local demos. Demo click-login is a local convenience and is ignored in production unless `ALLOW_DEMO_IN_PRODUCTION=true` is also explicitly set.

### 3. Set Up the Database
Apply the checked-in migrations:
```powershell
npm run db:deploy
```
Then seed the demo data:
```powershell
npm run db:seed
```

For a clean local reset (drops the database, re-applies migrations, and seeds automatically):
```powershell
npx prisma migrate reset
```

### 4. Run Automated Tests
Tests use a separate `prisma/test.db`, so they never touch `dev.db`:
```powershell
npm run test
```

### 5. Start the Development Server
```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔑 Demo Accounts (Password for all: `password123`)

Seed the database with `npm run db:seed`. Users can sign in with the username/password form. When `DEMO_MODE=true`, the login page also shows the visible one-click demo login buttons so a presenter can switch roles quickly. Demo accounts are separate local conveniences and do not bypass normal authentication in production.

| Role | Username | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `password123` | Principal Vance (approves teachers, sets monthly allocations and daily limits, enables/disables accounts, manages catalogue/stock, confirms collection, reverses awards, resolves disputes) |
| **Teacher (Approved)** | `teacher_sarah` | `password123` | Ms. Connor (Room 5A, can create activities, award points within her allocation, and manage supply catalogue/stock) |
| **Teacher (Pending)** | `teacher_john` | `password123` | Mr. Keating (cannot award until approved by an administrator) |
| **Student** | `student_alice` | `password123` | Alice Walker (Room 5A; balance, catalogue, quantity-aware redemption, reports/disputes) |

Other seeded students are `student_bob`, `student_charlie`, `student_daisy`, `student_ethan` (Room 5A) and `student_fiona`, `student_george`, `student_hannah`, `student_ian`, `student_julia` (Room 5B).

---

## 📋 Documented Business Rules Enforced

| Rule | Implementation |
| :--- | :--- |
| **BR-01** Roles and approval | ADMIN / TEACHER / STUDENT roles. Pending or revoked teachers cannot award. Only admins approve/revoke teachers, change account status, or confirm collection. |
| **BR-02** Verified students and class membership | Students belong to a classroom; teachers award only active students in their own assigned classroom. |
| **BR-03** Non-academic, non-transferable points | No grade changes, transfers, cash conversion, or public ranking; ledger is single-wallet and append-only. |
| **BR-04** Approved award categories | Only `COMPLETION` (default 2), `PARTICIPATION` (default 3), and `IMPROVEMENT` (default 5) are accepted. |
| **BR-05** Award and daily ceilings | Active `PointPolicy` defaults: maximum **10 points per award**; maximum **20 points per student per day** across teachers, using **Asia/Manila** day boundaries. |
| **BR-06** Mandatory monthly allocation | Each teacher needs a `MonthlyAllocation` for the current calendar month. No allocation means no awards; unused points do not carry forward. |
| **BR-07** Gross allocation usage | Awards consume `usedPoints` gross. Reversals never restore quota. An allocation cannot be lowered below points already issued. |
| **BR-08** Activity reference and duplicates | Every award requires a recorded `Activity` assigned to the student's class. Database unique `awardKey` (`activityId:studentId`) and a service check prevent a second award to the same student for the same activity. |
| **BR-09** One wallet, no pilot expiry | Balance is the sum of all ledger rows. Points do not expire during the pilot; expiring requests are refunded. |
| **BR-10** Received supplies and stock | Only received supplies may be active. `Reward.stock` is available stock (active reservations already deducted). Stock receipts/adjustments create `StockMovement` rows with a mandatory reason. One request covers one reward and a quantity from 1 to 10. |
| **BR-11** Atomic request and price recheck | `redeemReward` atomically rechecks active status, quoted price, balance, stock, and quantity before deducting points and reserving stock. A stale quote fails with `PRICE_CHANGED`. |
| **BR-12** Statuses and 72-hour window | `REQUESTED` and `READY` reserve stock; requests expire 72 elapsed hours after creation. Terminal statuses are `COLLECTED`, `CANCELLED`, `EXPIRED`. |
| **BR-13** Admin-only release and collection | Only administrators can move a request to `READY` or `COLLECTED`. Collection requires the exact request reference and the student's username. Collected requests cannot be collected or refunded again. |
| **BR-14** Cancellation, expiry, and single refund | Students may cancel their own uncollected requests; admins may cancel; overdue requests expire lazily and via the expiry job/endpoint. Each terminal cancellation posts exactly one linked `REFUND` and restores the reserved quantity once in the same transaction. |
| **BR-15** Linked reversals and disputes | Admins reverse awards with a linked negative `REVERSAL` entry; originals are never edited or deleted. If the student's balance is below the award amount, the reversal is blocked and an open `Dispute` is created for admin review. |
| **BR-16** Funding and custody | Rewards are treated as school-funded or donated; the system does not impose personal teacher funding. Stock receipt/adjustment is recorded with actor and reason. |
| **BR-17** Snapshot pricing and suspension | Existing redemptions keep their total-cost snapshot; catalogue price changes affect future requests only. Award issuance can be paused operationally by setting an allocation to its already-used amount or disabling a teacher account. |

Additional local/demo behaviour:
- Teachers can allocate points to themselves for the current month in the demo; administrators can allocate for any teacher. This is a documented local convenience deviation from the proposal's "administrators set allocations".
- Teachers may receive supplies and manage the reward catalogue/stock; teacher approval, account changes, Ready/Collected transitions, reversals, and dispute resolution remain admin-only.

See [docs/IMPLEMENTATION_TRACEABILITY.md](docs/IMPLEMENTATION_TRACEABILITY.md) for the full BR-01–BR-17, FR-01–FR-18, and NFR-01–NFR-10 matrix.

---

## 🛡️ Security & Integrity Rules

1. **Sessions are real and revocable.**
   - Signed JWT in an `httpOnly`, `sameSite=lax` cookie (`secure` in production).
   - `SESSION_SECRET` is mandatory and must be at least 32 characters.
   - Every request re-checks the account in the database, so disabled accounts and role changes take effect immediately.

2. **Every action authorizes on the server.**
   - Admin actions require `ADMIN`; teacher actions require `TEACHER`; student redemptions require `STUDENT`.
   - Teachers may award only to students in their own classrooms and only using activities assigned to that class.
   - Students may read, cancel, and dispute only their own records.
   - Pending or revoked teachers cannot award points.
   - Only administrators can release, collect, reverse, or resolve disputes.

3. **Append-only points ledger.**
   - Balances are computed as the `SUM` of `PointLedger` rows (`AWARD`, `REDEMPTION`, `REFUND`, `REVERSAL`).
   - Points are never edited directly on a user row. Database triggers protect the ledger from updates/deletes.

4. **Award limits are enforced in the service layer.**
   - Maximum **10 points per single award**.
   - Maximum **20 points received per student per day**.
   - Mandatory monthly teacher allocation with gross usage.
   - Per-teacher daily safety limit configured by the administrator.
   - Approved categories only: Completion, Participation, Improvement.
   - Day boundaries use **Asia/Manila** school-local time, regardless of server timezone.
   - Idempotency keys prevent duplicate retried submissions.

5. **Redemption state machine.**
   - `REQUESTED → READY → COLLECTED`
   - `CANCELLED` and `EXPIRED` are terminal and refund points exactly once.
   - Cancel/expire restores the reserved quantity in the same transaction.
   - Students may cancel their own active requests.
   - Requests expire after a **72-hour collection window**. Overdue requests are expired by the dashboard fallback, the `job:expire` script, or the protected `/api/cron/expire` endpoint.

6. **Transaction-safe inventory and reversals.**
   - Redemptions verify balance, quoted price, active status, and conditionally decrement the requested quantity so simultaneous requests cannot oversell.
   - Terminal transitions use conditional updates, preventing double refunds or double collection.
   - Reversals create a linked negative row, never delete the original, and block + open a dispute when the student no longer has enough balance.

7. **Audit trail.**
   - Security-relevant changes write `AuditLog` rows in the same transaction: awards, redemptions, cancellations, teacher approval changes, allocations, account status changes, stock movements, reward changes, corrections, and dispute decisions.

8. **Account lifecycle.**
   - Administrators can disable/enable teacher and student accounts.
   - Disabled accounts cannot sign in or perform actions, and existing sessions stop working.

9. **Login protection and browser hardening.**
   - Failed login throttling uses the shared `RateLimitBucket` table (five failures per IP + username trigger a 15-minute lockout).
   - Invalid usernames still run a bcrypt comparison to reduce timing differences.
   - CSP, HSTS, frame denial, `nosniff`, a strict referrer policy, and a restricted permissions policy are sent by `next.config.mjs`.
   - The `X-Powered-By` header is disabled.

---

## 🧪 Automated Tests (32 passing)

The business suite runs against an isolated SQLite database created by `tests/globalSetup.ts`. The rate limiter has separate unit tests.

### Business logic (`tests/schoolpoints.test.ts`) — 27 tests

1. ✅ Pending teacher cannot award points (`TEACHER_NOT_APPROVED`)
2. ✅ Teacher cannot award outside their assigned classroom (`STUDENT_NOT_IN_TEACHER_CLASS`)
3. ✅ Over-redemption fails without changing stock (`INSUFFICIENT_BALANCE`)
4. ✅ Students and unrelated teachers cannot read another student (`FORBIDDEN_STUDENT_ACCESS`)
5. ✅ Redeeming the last item twice succeeds only once (`OUT_OF_STOCK`)
6. ✅ Unknown award categories are rejected server-side (`INVALID_CATEGORY`)
7. ✅ Single awards above the 10-point ceiling are rejected (`AWARD_LIMIT_EXCEEDED`)
8. ✅ The 20-point student daily cap is enforced across awards (`STUDENT_DAILY_LIMIT_EXCEEDED`)
9. ✅ Redemption transitions are enforced and the collector is recorded
10. ✅ Cancellation refunds and restores stock exactly once
11. ✅ Collection after expiry is refused and the request is refunded
12. ✅ Overdue requests expire in one consistent pass
13. ✅ At most one concurrent request can claim the final item
14. ✅ Two different redemptions cannot spend the same balance twice
15. ✅ Every award requires a recorded activity (`ACTIVITY_REQUIRED`)
16. ✅ Activities assigned to another class are rejected
17. ✅ A second award for the same student + activity is blocked
18. ✅ Awards are refused when no monthly allocation exists
19. ✅ Awards above the remaining monthly allocation are refused
20. ✅ Redemption quantity reserves stock and charges the total cost
21. ✅ A stale quoted price is rejected before deducting points
22. ✅ Quantities above the pilot maximum are rejected
23. ✅ Only administrators can release or collect a redemption
24. ✅ Reversals are linked negative entries and never restore quota
25. ✅ Teachers cannot reverse awards
26. ✅ A reversal without enough balance is blocked and opens a dispute
27. ✅ Posted ledger entries cannot be updated or deleted at the database level

### Login limiter (`tests/rate-limit.test.ts`) — 5 tests

28. ✅ Allows attempts below the failure threshold
29. ✅ Blocks once the threshold is reached
30. ✅ Unblocks after the 15-minute window expires
31. ✅ Keeps different IP + username keys independent
32. ✅ Clears failures after a successful login

Run them with:
```powershell
npm run test
```

CI (`.github/workflows/ci.yml`) installs dependencies, applies migrations, runs typecheck and all 32 tests, then performs a production build on every push and pull request.

---

## 🗄️ Database & Migrations

| Command | Purpose |
| :--- | :--- |
| `npm run db:deploy` | Apply checked-in migrations (use for normal setup/deploy) |
| `npm run db:migrate` | Create and apply a new migration during development |
| `npm run db:seed` | Load demo users, classes, activities, allocations, rewards, stock movements, history, and a sample dispute |
| `npm run db:backup` | Create a consistent SQLite snapshot in `backups/` (keeps 14) |
| `npm run job:expire` | Expire overdue redemptions once; suitable for a scheduler |
| `npm run db:push` | Legacy schema sync for quick local experiments |

Migrations live in `prisma/migrations/`. The pilot alignment migration is `20261212141946_pilot_rules_alignment`.

### Models

- `User` - admins, teachers, students; account status, teacher approval, daily safety limit
- `Classroom` - class and assigned teacher
- `Activity` - recorded academic activity assigned to a classroom
- `PointPolicy` - versioned award/daily ceilings and collection window
- `MonthlyAllocation` - per-teacher, per-month allocation with gross `usedPoints`
- `PointLedger` - append-only point movements with activity reference, `awardKey`, redemption link, and reversal link
- `Reward` - catalogue item, point cost, available stock, active flag
- `StockMovement` - reasoned stock receipts/adjustments/reservations
- `Redemption` - request lifecycle, quantity, expiry, collector metadata, cost snapshot
- `Dispute` - student or automatic review disputes and administrator resolutions
- `AuditLog` - security-relevant changes
- `IdempotencyKey`, `Job`, `RateLimitBucket` - request deduplication, job queue, and login throttling

---

## 📊 Reports, Expiry, Health, and Backups

### Reports

Administrators can export CSV from the dashboard links or directly:

- `GET /api/reports?dataset=students`
- `GET /api/reports?dataset=ledger` (includes activity, `awardKey`, and reversal links)
- `GET /api/reports?dataset=redemptions` (includes quantity, cost snapshot, collector, activity)
- `GET /api/reports?dataset=stock` (catalogue, available stock, last stock movement)
- `GET /api/reports?dataset=allocations` (monthly allocation, issued, remaining)

All report routes require an authenticated ADMIN session.

### Scheduled expiry

Run the job directly:
```powershell
npm run job:expire
```

Or call the protected endpoint from a hosted scheduler:
```powershell
$headers = @{ Authorization = "Bearer $env:CRON_SECRET" }
Invoke-RestMethod -Uri http://localhost:3000/api/cron/expire -Headers $headers
```

The endpoint requires `CRON_SECRET` (16+ characters) and returns `503` if it is not configured. It accepts `GET` and `POST`. The job is idempotent: concurrent or repeated runs cannot double-refund a redemption.

### Health check

`GET /api/health` performs a database round trip and returns:
- `200` with `{ status: "ok", database: "ok", ... }`
- `503` with `{ status: "error", database: "unavailable" }`

### Backups

Create a consistent snapshot without stopping the app:
```powershell
npm run db:backup
```

Backups are written to `backups/schoolpoints-<timestamp>.db`, and only the newest 14 are retained. To restore:

1. Stop the app.
2. Copy the chosen backup over `prisma/dev.db`.
3. Run `npm run db:deploy` to confirm the schema is current.
4. Start the app.

The backup script uses SQLite `VACUUM INTO`, so it does not capture a half-written database.

---

## 🧭 Scope & Known Limitations

This is a single-school local proof of concept, not the full production system described in the research proposal. Known gaps are tracked in the traceability document and include:

- **Stack deviation:** Next.js/Prisma/SQLite instead of PHP/Laravel/MySQL.
- **Proposal data model:** the core pilot entities are implemented, but the full 17-entity proposal (e.g., guarded identity-verification records, procurement cycles, policy acknowledgements, evidence attachments) is future scope.
- **Encrypted daily off-site backups:** the local backup script creates consistent SQLite snapshots but does not encrypt or ship them off-site; the 24-hour RPO / 4-hour RTO target requires deployment-level controls.
- **Load/performance testing:** the NFR-01 30-concurrent-session target has not been benchmarked in this PoC.
- **Policy administration UI:** the active `PointPolicy` is stored/versioned and read by the services, but there is no admin screen to publish new policy versions yet.
- **Dispute outcomes:** dispute resolution records an administrator decision, but does not automatically post a reversal/refund in the same click; administrators use the correction or cancellation controls separately.
- **Scheduled background worker:** expiry runs lazily on dashboard load and can be run by `npm run job:expire` or the cron endpoint; no always-on worker is bundled.
- **Multi-school tenancy and MySQL migration:** not implemented.
- **Financial/audit controls beyond the PoC:** procurement approval, custodian weekly reconciliation workflow, and external penetration testing remain school/deployment responsibilities.

Production dependencies are audit-clean (`npm audit --omit=dev`).
