# Testing Strategy

Weblance verifies behaviour at three layers. Each layer has a clear job, runs against real infrastructure
(PostgreSQL, HTTP route handlers, a real browser), and is cheap enough to run on every change.

| Layer | Tool | Location | What it proves |
| --- | --- | --- | --- |
| **Unit** | Vitest (node env) | `tests/unit` | Pure logic: crypto, TOTP, validation schemas, plan limits, permission matrix, slug/utils, storage key safety. No database. |
| **Integration** | Vitest + real PostgreSQL | `tests/integration` | Route handlers and services end-to-end through the real `api()` wrapper, Prisma, transactions, sessions, cookies, rate limits and audit log. |
| **End-to-end** | Playwright (installed Chrome) | `tests/e2e` | Real browser against a production build (`next start`): full user journeys, selectors, redirects, cookies, accessibility basics and responsive layouts. |

Additional gates:

- `npm run typecheck` — `tsc --noEmit` in strict mode over app, tests and scripts.
- `npm run lint` — ESLint 9 (`next/core-web-vitals` + `next/typescript`); build fails on errors, warnings are tracked.
- `npm run build` — production build; includes Next.js type checking and page-data validation.
- `GET /api/health` — exercised by `tests/integration/health.test.ts` and used as the Docker/compose health check.

---

## 1. Running the suites

```bash
npm run typecheck          # fast static check
npm test                   # unit + integration (Vitest); boots embedded PostgreSQL 55433
npm run test:unit          # unit only (still boots the shared test database via globalSetup)
npm run test:integration   # integration only
npm run build              # required before E2E
npm run test:e2e           # Playwright; boots embedded PostgreSQL 55434 and serves on :3100
npm run test:coverage      # Vitest with coverage
```

Notes:

- **No Docker or system PostgreSQL is required.** `tests/setup/global-setup.ts` and
  `tests/e2e/global-setup.ts` start a fresh embedded PostgreSQL cluster on dedicated ports
  (55433 for Vitest, 55434 for Playwright), apply `prisma migrate deploy` and run the idempotent seed.
  The dev database on 55432 is never touched. Clusters are shut down gracefully with
  `pg_ctl stop -m fast` (see `scripts/lib/embedded-pg.ts`), so back-to-back suite runs on Windows do not
  inherit orphaned `postgres` child processes that still hold the port/shared memory.
- Vitest runs files **sequentially** (`fileParallelism: false`): integration tests share one database and
  truncate all public tables (except `_prisma_migrations`, `Plan`, `TemplateCategory`, `PlatformSetting`)
  in `beforeEach`.
- Playwright runs with **1 worker** against a production build. Re-run `npm run build` after changing
  application code before running E2E again — `next start` serves the compiled output.
- On Windows PowerShell, npm scripts are invoked as `npm.cmd run …`. When redirecting output
  (`*> file.log`), PowerShell may surface native stderr as a `NativeCommandError` even when the exit code
  is 0 - trust the summary lines (`Test Files 13 passed`, `23 passed`) and the process exit code.
- Playwright uses the locally installed Google Chrome (`channel: 'chrome'`), so no browser download is
  required.

### Test environment configuration

| | Vitest | Playwright |
| --- | --- | --- |
| Base URL | direct route-handler calls (`callRoute`) | `http://localhost:3100` |
| Database | `TEST_DATABASE_URL` (55433, fresh per run) | `E2E_DATABASE_URL` (55434, fresh per run) |
| Storage | `.data/test-storage` | `.data/e2e-storage` (wiped by global setup) |
| Mail | local transport → `EmailMessage` outbox | local transport → `EmailMessage` outbox |
| OAuth | mock provider enabled (`OAUTH_ALLOW_MOCK=true`) | mock provider enabled; Google/Microsoft blank |
| Admin seed | `admin@weblance.io` / `Weblance#Admin2026` | same (from `.env`) |
| Artifacts | — | `test-results/results.json`, `playwright-report/`, screenshots + trace on failure under `test-results/artifacts/` |

---

## 2. Test helpers & fixtures

- `tests/helpers/db.ts` — Prisma client bound to the test database and `resetDatabase()`.
- `tests/helpers/http.ts` — `call(handler, { method, path, body, cookies })` invokes a route handler with a
  real `Request` (same origin) and returns `{ status, body, cookies, headers }`; `deriveRouteParams` fills
  dynamic `[id]` params; `cookieValue` / `cookieHeaderFor` build and read cookies.
- `tests/helpers/factories.ts` — `createTestUser`, `sessionFor`, `actorFor`, `createOrgFor`, `addOrgMember`,
  `uniqueEmail`, `DEFAULT_PASSWORD`. Users are created with hashed passwords and verified emails by default.
- `tests/helpers/mail.ts` — reads the newest `EmailMessage` for a recipient and extracts the token from the
  subject/HTML/text, mirroring what a real user clicks.
- `tests/e2e/helpers.ts` — DB queries against the E2E cluster (`dbQuery`, `dbExecute`), email link extraction
  (preserving every query parameter such as `next`), RFC 6238 TOTP generation for 2FA, reusable UI flows
  (`registerViaUi`, `openVerificationLink`, `completeOnboarding`, `registerVerifyAndOnboard`, `submitLogin`,
  `signOutViaUi`, `signOutViaUserMenu`) and `expectNoHorizontalOverflow(page, label)`.

### What the integration tests deliberately verify

- **Auth**: registration validation + duplicate email, verification token single-use/expiry, resend,
  login success/failure/lockout after 5 attempts, remember-me cookie lifetime, session revocation, logout,
  forgot/reset password (single-use, revokes sessions, generic response), 2FA setup/enable/disable,
  wrong-code rejection and lockout, recovery codes, password change, account deletion, suspended accounts.
- **Multi-tenancy & RBAC**: every org/workspace endpoint called as non-member → **404**; as member without
  permission → **403**; role matrix (Owner, Admin, Editor, Designer, Marketer, Viewer); self-demotion and
  last-owner protections; ownership transfer; leave organization; invitations create/preview/accept/cancel,
  expired and wrong-email acceptance; seat limits counting pending invitations; workspace member management
  and implicit admin access for org owners/admins; cross-tenant rejection for workspace ids supplied under a
  different organization; switching context re-validating membership.
- **Notifications & profile**: preferences defaults and overrides, in-app notification creation, read/read-all,
  delete, avatar upload validation (MIME sniffing, size, only owner can read? no — authenticated media with
  avatar prefix), login history, active session listing/revocation.
- **OAuth**: mock provider full PKCE flow (authorize form → code → token → callback), state cookie mismatch,
  new account creation (verified, passwordless), linking an existing email, suspended user rejection,
  `next` preservation and open-redirect rejection.
- **Admin**: non-admin rejected (403/404), overview metrics (excluding soft-deleted orgs), user directory
  search/pagination, organization directory, audit log search/filter, suspend/activate rules (cannot change
  self or another platform admin), suspension revoking sessions, clearing lockout, audit entries.

---

## 3. End-to-end scenarios (Playwright)

| Spec | Scenarios |
| --- | --- |
| `tests/e2e/auth.spec.ts` | Register validation + success state; unverified login blocked + resend; verify email; onboarding; dashboard shell; verification replay rejected; duplicate email; protected-route redirects with `next`; bad/unknown credentials; return-to-requested-page; remember-me cookie (HttpOnly, SameSite=Lax, ~30 days); sign-out; guest-only redirects; forgot/reset password (generic response, mismatch, single-use, missing token); 2FA setup (QR + secret), wrong code, TOTP login, recovery-code login, remaining count, active sessions; mock OAuth sign-up and sign-in, protected `next` restored. |
| `tests/e2e/team.spec.ts` | Owner invites a new email → invitee opens link, registers with `next` carried through verification to `/accept-invitation` → accepts → lands in dashboard; Editor is read-only on Team; owner changes role to Designer (invitee sees Designer badge, still no controls); activity log records events; owner removes member (invitee loses workspace and is sent to onboarding); owner cancels a pending invitation (link dead); owner renames organization; admin audit rows; sign-out. |
| `tests/e2e/admin.spec.ts` | Seeded admin lands on `/admin` (not onboarding); tenant users get 404 on admin routes and never see the admin nav link; suspend user via confirmation dialog → live session invalidated, login blocked with clear message, audit rows; reactivate → sign-in works again; user/organization/audit directories search, filter and exclude unrelated rows; admin console sign-out. |
| `tests/e2e/responsive.spec.ts` | **Five viewports** (1440×900, 1024×768, 768×1024, 480×800, 360×740): public pages (/, /pricing, /features, /login, /register), all tenant pages (dashboard, team, activity, notifications, settings profile/security/organization/workspaces/billing) and all admin pages computed with real webfonts loaded must not overflow horizontally (`scrollWidth <= innerWidth` for `<html>` and `<body>`). Marketing nav collapses into a working drawer at 360px (opens, lists all links, navigates, closes). App shell switches to the mobile drawer at 360px (org switcher, nav links, sign-out reachable), user menu opens without overflow. |

Visual/brand checks (exact product name, palette, typography, spacing) are enforced by the design tokens in
`src/app/globals.css` and `src/components/ui`; key screens are additionally exercised by the E2E suite.
Every failure produces a screenshot, an `error-context.md` accessibility snapshot and a trace in
`test-results/artifacts/<test>/`.

### Responsive check methodology

`expectNoHorizontalOverflow` waits for `document.fonts.ready`, then inspects `<html>`/`<body>` scroll widths and
enumerates any visible element extending past the viewport that is **not** clipped by an ancestor with
`overflow: hidden|clip|auto|scroll`. Decorative absolutely-positioned blobs inside `overflow-hidden` sections
are ignored; everything else is reported with tag, class, width and right edge. This is how the pricing
comparison table leak and the activity-feed overflow were caught (see `BUG_REPORTS.md`, BUG-006 and BUG-007).

---

## 4. Test data & isolation

- Integration tests never depend on execution order: `resetDatabase()` runs before every test and resets
  sequences; seeds (plans, settings) are re-applied idempotently.
- E2E tests create uniquely suffixed users (`prefix.random.timestamp@example.test`) so they can run in any
  order on the fresh E2E database; the DB is rebuilt by `tests/e2e/global-setup.ts` for every Playwright run.
- Rate limits inside tests use unique keys derived from unique IPs/emails, so tests do not consume each
  other's quota.
- No test fakes email delivery, payment, publishing, analytics or domain verification: emails are real
  `EmailMessage` records produced by the real mailer pipeline; payment/publishing/domain features do not
  exist in Phase 1 and are not simulated.

---

## 5. Defect workflow

1. Reproduce with the smallest layer (unit → integration → E2E).
2. Fix the root cause in product code (not in the test, unless the test encodes a wrong expectation).
3. Add/extend a regression test at the lowest layer that would have caught it.
4. Record the defect in `BUG_REPORTS.md` with severity, root cause, fix and the regression test(s).
5. Re-run: `typecheck` → `lint` → `npm test` → `npm run build` → `npm run test:e2e`.

---

## 6. CI pipeline (recommended order)

```yaml
- npm ci
- npm run typecheck
- npm run lint
- npm test               # boots embedded PostgreSQL 55433, runs 13 files / 129 tests
- npm run build
- npm run test:e2e       # boots embedded PostgreSQL 55434 + next start :3100, 23 tests
```

A CI runner needs Node.js 22, Google Chrome (or switch the Playwright `channel` to bundled Chromium) and the
secrets from `.env` (`AUTH_SECRET`, `APP_ENCRYPTION_KEY`); no external database or Docker is needed for the
suites. Docker builds are verified separately with `docker compose up --build` followed by
`docker compose ps` (waiting for `web` to report `healthy`).
