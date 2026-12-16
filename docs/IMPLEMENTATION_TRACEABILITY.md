# SchoolPoints Implementation Traceability

**Document purpose:** map the documented SchoolPoints requirements (Chapters 1–3 of [SchoolPoints_Completed_Chapters_1-3.docx](SchoolPoints_Completed_Chapters_1-3.docx)) to the implemented Option B pilot, record deliberate deviations, and identify remaining gaps.

**Baseline:** Next.js 16.4.6, React 19.3.1, TypeScript 5.6, Prisma 5.22, SQLite, Vitest 5.1, Node 24.

**Last verified:** 2026-12-16 (`npm run typecheck`, `npm test` = 32 passing, `npm run build`, and a browser smoke test of demo login, teacher dashboard, student dashboard, quantity-aware redemption, admin Ready/Collection workflow with reference + username verification, and all report CSV datasets).

---

## 1. Deliberate Stack Deviation (Option B)

The research proposal specifies PHP 8.3+ with Laravel 13, Blade templates, and MySQL 8.4 with InnoDB transactions and pessimistic row locking. For this pilot the school approved keeping the existing hardened proof of concept instead of rebuilding it:

| Proposal | Implemented pilot | Rationale / consequence |
| :--- | :--- | :--- |
| PHP 8.3+ / Laravel 13 | Next.js 16.4.6 App Router / React 19 / TypeScript | Preserves the working UI, demo login, server actions, and existing tests. Server-side authorization and validation live in `src/app/actions/*` and `src/lib/services/*`. |
| Blade templates | React client components + server actions | Same workflows, responsive layout, keyboard-accessible native controls. |
| MySQL 8.4 / InnoDB / row locks | SQLite + Prisma transactions and conditional `UPDATE ... WHERE` guards | SQLite serializes writes, which gives atomic balance/stock/quota checks for a single-school single-instance pilot. Multi-instance deployment or MySQL migration remains future work. |
| Laravel transaction keys | `IdempotencyKey` table + `runWithIdempotency` | Retried award/redemption/cancellation requests can reuse a key; uniqueness of `awardKey` gives a second duplicate guard for awards. |
| Full 17-entity data model | 14 core pilot entities/support tables | See §5. Proposal-only entities (e.g., identity-verification evidence, procurement cycles, policy acknowledgements, supply distributions beyond redemption) are future scope. |

---

## 2. Business Rules (BR-01 – BR-17)

Status values: **Met** = enforced in code and covered where practical; **Met with deviation** = rule enforced but one documented local convenience differs; **Partial** = core behaviour present with a stated gap.

| Rule | Documented requirement (summary) | Status | Implementation evidence |
| :--- | :--- | :--- | :--- |
| **BR-01** | Three roles; verified staff identity; pending/rejected teachers cannot award. | Met | `User.role`, `User.teacherStatus`; `requireRole` in `src/lib/auth.ts`; teacher approval/revocation actions in `src/app/actions/admin.ts` (ADMIN only); `awardPoints` checks `APPROVED`; tests 1, 25. |
| **BR-02** | Admin-created verified students with class membership; teachers award only active students in assigned class. | Partial | Class membership and award restriction enforced (`STUDENT_NOT_IN_TEACHER_CLASS`, disabled-student check); admin can disable/enable students. No create/import student screen yet (seeded/DB-managed). |
| **BR-03** | Points never change grades, cannot be bought/transferred/cashed/deducted as punishment; no public ranking. | Met | No grade, transfer, cash, or ranking features. Single wallet balance is ledger sum. |
| **BR-04** | Approved categories: completion, meaningful participation, personal improvement; initial test values 2/3/5. | Met | `AwardCategory` and `AWARD_CATEGORIES` in `src/lib/types.ts`; defaults in Teacher dashboard; `assertAwardCategory` rejects anything else; test 6. |
| **BR-05** | Single-award ceiling 10; student daily ceiling 20 across teachers; Asia/Manila day boundaries. | Met | Active `PointPolicy` (max 10 / daily 20 / 72 h) read by `awardPoints`; `getManilaDayRange` uses `Asia/Manila`; tests 7, 8. |
| **BR-06** | Monthly non-negative integer allocation; no allocation = no awards; no automatic carry-forward. | Met with deviation | `allocateMonthlyPoints`/`consumeMonthlyAllocation` in `src/lib/allocations.ts`; `MONTHLY_ALLOCATION_REQUIRED`; tests 18, 19. **Deviation:** teachers may set their own current-month allocation in the local demo; admins may set allocations for any teacher. Proposal says administrators set allocations. |
| **BR-07** | Allocation use is gross points issued; reversal does not restore quota; extra allocation needs recorded admin decision. | Met | `usedPoints` increments in the award transaction and never decrements on reversal; allocation cannot be lowered below `usedPoints`; audit event `MONTHLY_ALLOCATION_SET` records actor/setBy; test 24. |
| **BR-08** | One award per student per recorded activity; every award has activity, category, teacher, time, value, policy version. | Met | `awardPoints` requires `activityId`, validates class ownership, stores `policyVersionId`, `activityId`, unique `awardKey = activityId:studentId`; DB unique constraint + P2002 mapping; tests 15–17. |
| **BR-09** | One wallet across teachers; no point expiry during pilot; settle before closure. | Met | Balance is `SUM(PointLedger.amount)` across all awards; no expiry job for points (only redemption requests); refunds/reversals are ledger entries. |
| **BR-10** | Only received supplies active; available stock = on hand minus active reservations; one request = one reward + positive integer quantity. | Met | `Reward.stock` is available stock; reservations decrement immediately; cancel/expire increments reserved quantity; `StockMovement` requires a reason; create action starts hidden when stock is 0; reactivation requires stock > 0; quantity validated 1–10; tests 5, 13, 20, 22. |
| **BR-11** | Atomic request deducts quoted cost and reserves stock; server rechecks price/balance/stock; changed price needs fresh confirmation. | Met | `redeemReward` transaction rechecks active, quoted cost (`PRICE_CHANGED`), balance, stock, conditional decrement; tests 3, 20, 21. |
| **BR-12** | Statuses Requested/Ready/Collected/Cancelled/Expired; Requested/Ready reserve; 72-hour collection window. | Met | `REDEMPTION_TRANSITIONS`; `expiresAt = now + policy.collectionWindowHours`; lazy expiry + `npm run job:expire` + `/api/cron/expire`; tests 9–13. |
| **BR-13** | Only authorized admins mark Ready/Collected; collection needs request reference and identity check; collected cannot be collected/refunded again. | Met | `updateRedemptionStatusAction` requires ADMIN and verifies request id + student username; service rejects non-admin `actorRole`; conditional state transitions; tests 9, 11, 23; browser smoke-tested. |
| **BR-14** | Student may cancel uncollected request; admin cancellation/expiry adds one refund and releases reservation in one transaction. | Met | `cancelRedemptionInTransaction` atomic conditional update + single `REFUND` + stock release; student ownership check; tests 10–13. |
| **BR-15** | Erroneous awards corrected by approved linked reversal, never deleting history; insufficient balance blocks reversal and sends to dispute review. | Met | `reverseAward` ADMIN-only, creates linked `REVERSAL` with `reversalOfId`, original untouched; blocked reversal commits open `Dispute` in a separate transaction and returns `REVERSAL_BLOCKED`; tests 24–26. |
| **BR-16** | Rewards funded by school/donations; no mandatory teacher personal funding; school appoints custodian/procurement outside system. | Met (process) | System imposes no teacher funding obligation; supply receipt is recorded as stock movement with actor/reason. Custodian appointment and procurement remain school processes outside the app. |
| **BR-17** | Policy/catalogue price changes affect future transactions; existing requests keep cost snapshot; pause issuance if no viable supply/settlement plan. | Partial | Redemption stores `pointCost` snapshot; price changes only affect new quotes; admin can pause a teacher by disabling account or not increasing allocation. No dedicated "pause all award issuance" switch or policy-editing UI yet. |

---

## 3. Functional Requirements (FR-01 – FR-18)

| FR | Documented requirement (summary) | Status | Implementation / gap |
| :--- | :--- | :--- | :--- |
| **FR-01** | Authenticate, end sessions, verified credential recovery; disabled accounts cannot log in. | Partial | Login/logout, bcrypt hashes, signed httpOnly cookie, DB recheck, disabled login block, rate limiting. Credential recovery (password reset/email verification) is not implemented in the pilot. |
| **FR-02** | Record teacher applications and admin approval/rejection with reasons/dates. | Met | `teacherStatus`, `approvedById`, `approvedAt`, `approvalReason`; admin Approve/Revoke actions with audit log. Self-registration application capture is seeded/admin-managed, not a public form. |
| **FR-03** | Manage verified students, classes, memberships without duplicate identifiers. | Partial | Unique usernames, classroom assignment, admin enable/disable. No admin CRUD screens for creating students/classes or importing rosters. |
| **FR-04** | Store versioned categories, ceilings, daily ceilings, collection-window settings. | Partial | `PointPolicy` table with active policy read by services and stored on ledger/redemptions; seeded default. No admin UI to publish new policy versions/configurable category points yet. |
| **FR-05** | Set teacher monthly allocations and display issued/remaining amounts. | Met with deviation | Allocation action + Teacher dashboard panel + Admin teachers table with allocated/issued/remaining; gross `usedPoints`. Teacher self-allocation is a documented local convenience. |
| **FR-06** | Award points only for valid assigned activity/student within all limits. | Met | `awardPoints` + `awardPointsAction` + Teacher dashboard activity selection; tests 1, 2, 6–8, 15–19. |
| **FR-07** | Prevent duplicate activity awards and duplicate submissions using unique transaction keys. | Met | Unique `PointLedger.awardKey` and service duplicate check; `runWithIdempotency` supports client keys in services/actions (UI does not yet send retry keys for every click, but duplicate activity constraint prevents double-award). |
| **FR-08** | Students see only own balance and timestamped award/spending/refund/correction history. | Met | `getStudentData` ownership/teacher-class checks; Student dashboard ledger shows type, category, note, activity, actor, timestamp; tests 4. |
| **FR-09** | Manage supply descriptions, costs, active status, stock receipts, reasoned adjustments. | Met | Reward create/active/stock actions; `StockMovement` with mandatory reason; teacher/admin catalogue panels. No dedicated description field (name + emoji only). |
| **FR-10** | Display available stock and submit single-item request after checking quantity, price, balance, stock. | Met | Student dashboard cards show available stock, quantity selector (1–10), quoted price, total cost; server rechecks; tests 20–22. |
| **FR-11** | Deduct points, reserve stock, create request atomically or no change. | Met | `redeemReward` single Prisma transaction with conditional stock update; tests 5, 13, 14, 20. |
| **FR-12** | Authorized staff mark Ready and confirm collection once with actor/time. | Met | Admin-only `updateRedemptionStatus`; `readyAt`, `collectedById`, `collectedAt`; conditional update prevents repeat; collection verifies reference + username; tests 9, 23; UI smoke-tested. |
| **FR-13** | Cancel/expire uncollected request once, refund original cost, release stock. | Met | `cancelRedemption`/`cancelRedemptionInTransaction`; lazy expiry + job + cron; tests 10–13. |
| **FR-14** | Record disputes and approved award reversals, retain originals, prevent negative balances. | Met | `Dispute` model + student report buttons + admin resolve/reject; `reverseAward` blocks when balance < award and opens dispute; tests 24–26. |
| **FR-15** | In-system request-status messages, collection deadline and location. | Met | Status badges, expiry deadline, location banner on active redemptions (student); admin feedback banners; actions return user-readable error/success messages. |
| **FR-16** | Authorized, date-filtered, printable point/stock/redemption reports with CSV export. | Partial | Admin-only CSV exports for students, ledger, redemptions, stock, allocations (`/api/reports`). Date-range filters and print layout are not yet implemented. |
| **FR-17** | Audit events for access changes, policies, allocations, inventory, corrections, collection. | Met | `AuditLog` rows written in the same transaction for teacher status/limits, account status, allocations, reward/stock changes, awards, redemptions, cancellations/expiry, ready/collected, reversals, disputes. Policy publishing UI does not exist, so policy-change audit is not applicable yet. |
| **FR-18** | Backup and verified restore; reconcile wallet/inventory totals against records. | Partial | `npm run db:backup` uses SQLite `VACUUM INTO` keeping 14 snapshots; restore steps documented. No automated reconciliation report or encrypted off-site backup in the app. |

---

## 4. Non-Functional Requirements (NFR-01 – NFR-10)

| NFR | Target (summary) | Pilot status | Notes / evidence |
| :--- | :--- | :--- | :--- |
| **NFR-01** | P95 ≤ 3 s under 30 concurrent sessions; unexpected HTTP errors < 1%. | Not measured | No load test was run for Option B. Local smoke requests returned 200; production deployment must benchmark and record versions. |
| **NFR-02** | Transaction integrity; no negative balance or oversold stock under repeats/concurrency. | Met (automated evidence) | Tests 5, 10–14, 20–26 cover concurrency, double-spend, double refund, quantity reservation, reversal blocking. SQLite serializes writes; MySQL migration would require equivalent locking. |
| **NFR-03** | Every role/object-access denial passes server-side. | Met (automated evidence) | `requireRole` server-side, teacher-class scoping, student ownership, admin-only collection/reversal/dispute/account actions; tests 1–4, 23, 25. |
| **NFR-04** | HTTPS, hashed passwords, CSRF checks, secure cookies, login throttling, no production debug output. | Partial | bcrypt hashes, signed httpOnly/sameSite cookie with `secure` in production, session secret required, shared login throttling, Next.js server-action origin protection, CSP/security headers, `X-Powered-By` disabled. HTTPS termination and production debug-output audit are deployment responsibilities. |
| **NFR-05** | ≥ 90% of observed valid tasks succeed without facilitator help. | Not measured | Requires observed usability sessions; pilot UI keeps one-click demo login and labeled controls. |
| **NFR-06** | Core tasks at 360 px mobile and school desktop, keyboard accessible, visible labels/focus, readable contrast. | Partial | Responsive Tailwind layouts with native buttons/inputs/labels and focus rings; no formal 360 px / keyboard accessibility audit recorded. |
| **NFR-07** | Daily encrypted backups, 24 h RPO, restore consistent within 4 h. | Partial | Local consistent snapshots with 14-day retention; encryption/off-site cadence and a timed restore drill are deployment tasks. |
| **NFR-08** | Core tasks pass on current Chrome/Firefox desktop and Chrome Android. | Partial | Smoke tested in the embedded Chromium browser on Windows at desktop widths; cross-browser and Android device matrix not formally recorded. |
| **NFR-09** | Every balance/stock change has linked source event and actor; posted ledger not editable by app roles. | Met | Ledger rows link activity/redemption/reversal/actor; `AuditLog`; SQLite triggers block update/delete on `PointLedger` and negative stock; no edit/delete ledger endpoints. |
| **NFR-10** | Installation, migrations, dependency locks, configuration, and critical tests let an independent reviewer reproduce setup. | Met | `README.md`, `.env.example`, `package-lock.json`, checked-in migrations, seed script, CI workflow, `npm run typecheck` / `npm test` / `npm run build`. |

---

## 5. Data Model Mapping

| Proposal concept | Pilot implementation | Notes |
| :--- | :--- | :--- |
| User / role | `User` (`role`, `status`, `teacherStatus`, approval fields) | ADMIN/TEACHER/STUDENT. |
| Student class membership | `Classroom.teacherId` + `User.classroomId` | One classroom per student/teacher in pilot; co-teaching not modeled. |
| Teacher application/approval | Fields on `User` + `AuditLog` | No separate application entity. |
| Academic activity | `Activity` (`classroomId`, `category`, `createdById`) | Required on every award. |
| Award category / policy | `PointPolicy` + `src/lib/types.ts` | Policy versioned in DB; categories fixed to three approved values in code. |
| Monthly allocation | `MonthlyAllocation` unique `(teacherId, period)` | Gross `usedPoints`; no rollover. |
| Point transaction / ledger | `PointLedger` (`awardKey`, `activityId`, `redemptionId`, `reversalOfId`, `policyVersionId`) | Append-only with DB triggers. |
| Student wallet | Derived balance (`SUM(PointLedger.amount)`) | No mutable balance column. |
| Reward/catalogue item | `Reward` | No reward description field yet. |
| Stock ledger / movement | `StockMovement` (`delta`, `reason`, `actorId`) | Reservations and releases also recorded. |
| Redemption request | `Redemption` (`quantity`, `pointCost` snapshot, lifecycle timestamps, `policyVersionId`, `activityId`) | 72-hour expiry. |
| Dispute / appeal | `Dispute` (`targetType`, `targetId`, `status`, `resolution`, resolver) | Student-created or auto-created by blocked reversal. |
| Audit event | `AuditLog` | Actor, action, entity, JSON details. |
| Idempotency / job / rate limit | `IdempotencyKey`, `Job`, `RateLimitBucket` | Infrastructure support tables. |
| Proposal-only entities (not fully modeled) | Identity verification evidence, procurement/approval cycle, custodian reconciliation record, policy acknowledgement, printed distribution log, notification queue | Future scope; documented gaps above. |

---

## 6. Automated Test Coverage Map

`tests/schoolpoints.test.ts` (27 tests) covers: role/class authorization, category validation, award ceiling, daily cap, allocation required/exceeded, activity requirement/assignment/duplicate, redemption balance/stock/quantity/price recheck, state machine, admin-only collection, cancellation/expiry/refund, concurrent oversell/double-spend, linked reversal, quota non-restoration, blocked reversal + dispute. `tests/rate-limit.test.ts` (5 tests) covers the shared login limiter.

Proposal test-register references (TC-01–TC-28 from the FR table) are substantially exercised for TC-01–TC-24; TC-25 (date-filtered/printable reports) and TC-27/TC-28 (backup restore and reconciliation) remain partly manual/future scope, consistent with FR-16 and FR-18 above.

---

## 7. Verification Commands

```powershell
npm run typecheck
npm test
npm run build
npm run db:deploy
npm run db:seed
npm run dev
```

Expected: typecheck clean, **32 tests passing**, production build succeeds, seed reports 40/50 allocation used for `teacher_sarah`, and demo login works for `admin`, `teacher_sarah`, `teacher_john`, and `student_alice` (password `password123`).
