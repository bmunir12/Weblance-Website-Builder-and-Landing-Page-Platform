# Development Progress

**Project:** Weblance — Website Builder & Landing Page Platform  
**Current phase:** Phase 1 — Foundation, authentication, multi-tenancy, global design system  
**Phase 1 status:** ✅ Implemented, verified and documented. **Phase 2 has not been started.**

> Phase 1 is considered complete only when the acceptance gates below pass. Results recorded in this
> document come from actual command runs in the verification environment; manual checks and anything that
> could not be executed there are listed explicitly under [Known limitations](#5-known-limitations-and-deferred-items).

---

## 1. Phase summary

| Phase | Scope | Status |
| --- | --- | --- |
| **Phase 1 — Foundation** | Repository architecture, PostgreSQL schema + migrations + seed, authentication (email/password, verification, reset, 2FA, OAuth, sessions, profile/avatar, account deletion, suspension), organizations/workspaces/RBAC/invitations, activity log, notifications, plan limits, platform admin console, Midnight Pulse design system, marketing site, tests (unit, integration, E2E), Docker, docs | ✅ **Complete & verified** |
| Phase 2 — Website builder & landing page editor | Visual editor, pages/sections, templates, media library, publishing | ⏸ **Not started** (awaiting Phase 1 acceptance) |
| Later phases | AI generation, forms/leads, CMS/blog, experiments/analytics, payments (Stripe), custom domains, integrations, S3/SMTP/Redis adapters | ⏸ Not started (schema/permissions reserved only) |

### What was built in Phase 1

**Foundation & configuration**
- Next.js (App Router) + React + TypeScript strict, Tailwind CSS v4 with the Midnight Pulse token set in
  `src/app/globals.css`, Zustand, React Hook Form, Zod, Radix-based accessible UI primitives.
- `src/lib/env.ts` — lazy, feature-scoped environment validation with Zod; invalid configuration fails loudly.
- `src/lib/http.ts` — `api()` route wrapper: same-origin check on mutations, JSON body parsing, uniform
  `{ error: { code, message, details?, retryAfterSeconds? } }` error envelope, rate-limit headers.
- Adapter seams: mailer (`local` implemented; `smtp` fails loudly), storage (`local` implemented; `s3` fails
  loudly), database-backed job queue (`Job` table + worker; `redis` reserved).
- `GET /api/health` — unauthenticated liveness/readiness probe checking `SELECT 1` against PostgreSQL.

**Database (PostgreSQL 16 + Prisma)**
- 65 models, 32 enums, one initial migration (`prisma/migrations/20261229162137_init`, 1483 SQL lines) with
  foreign keys, unique constraints and indexes; pgvector extension declared for later AI embeddings.
- Idempotent seed (`prisma/seed.ts`): plan catalogue (Free, Starter, Pro, Agency), 8 template categories,
  4 platform settings, and the platform administrator (`SEED_ADMIN_EMAIL`, only when `SEED_ADMIN_PASSWORD`
  is set). No tenant data is fabricated.

**Authentication & account security** (services in `src/lib/services/auth-service.ts`, `two-factor-service.ts`,
`oauth-service.ts`)
- Registration with password policy + strength meter, bcrypt hashing (cost 12), email verification (single-use
  token, 24 h expiry, auto sign-in, invitation-aware `next` pass-through).
- Login with generic error messages, constant-time unknown-account handling, "Remember me" (1 day vs 30 days),
  lockout after 5 failed attempts for 15 minutes, per-IP/email rate limits, login history.
- Forgot/reset password (single-use 1 h token, revokes all sessions, generic response).
- Two-factor authentication: TOTP (RFC 6238) with encrypted secret at rest, QR + manual secret, 10 single-use
  recovery codes, password-confirmed disable, code regeneration, lockout after 5 bad challenges.
- OAuth 2.0 Authorization Code + PKCE (S256) with signed state cookie: Google, Microsoft, and a
  development/E2E-only mock provider (`OAUTH_ALLOW_MOCK=true`). Verified-email account linking, suspended
  account rejection, open-redirect-safe `next`.
- Profile (name, avatar upload with MIME sniffing, 2 MB limit, WebP/PNG/JPEG, authenticated media serving),
  change password, active sessions list + per-session and bulk revoke, account deletion (blocks owners of
  shared organizations, cleans up sole-owner organizations, frees the email).
- Suspension: platform admin action revokes all sessions immediately and blocks password and OAuth sign-in.

**Multi-tenancy & team management** (services in `organization-service.ts`, `invitation-service.ts`,
`workspace-service.ts`, `activity-service.ts`, `notification-service.ts`)
- Organization → Workspace hierarchy; onboarding creates the first organization, workspace and Free
  subscription in one transaction.
- Six roles — Owner, Administrator, Editor, Designer, Marketer, Viewer — from one server-side permission
  matrix (`src/lib/tenancy/permissions.ts`). Non-members receive **404**; members without the required
  permission receive **403**.
- Invitations: create (Owner/Admin; only Owner may grant Admin), public preview, accept for new or existing
  users, cancel, resend, 7-day expiry, transactional seat-limit enforcement counting pending invitations.
- Member management: role changes, removal (also strips workspace access), leave organization, ownership
  transfer, organization rename/slug, organization deletion with typed-name confirmation.
- Workspace management: create, update, delete (never the last one, never one that still has websites),
  explicit workspace members and roles; Org Owners/Admins implicitly administer every workspace.
- Context switching (organization + workspace) re-validates membership server-side on every switch.
- Activity log covering auth, organization, member, invitation, workspace and admin events.
- Notification preferences per category (in-app + email) and an in-app notification centre.
- Plan limits enforced from real data: Free plan = 3 members, 1 workspace, 2 websites, 1 form.

**Platform administration** (`/admin`, invisible to tenant users; 404 for non-admins)
- Real persisted overview metrics (users, active sessions, organizations, websites, paid subscriptions,
  MRR, recent sign-ups), excluding soft-deleted organizations.
- User directory with search, pagination, status/lock indicators, organization memberships and last login.
- Organization directory with owner, plan and usage counts.
- Global audit log with full-text search and action filter.
- Suspend / reactivate users with confirmation dialogs, self and platform-admin protection, session
  revocation and lockout reset.

**Global design system & UI**
- Midnight Pulse palette and tokens, light theme default + persisted dark theme, Inter / Manrope /
  JetBrains Mono via `next/font`, 4 px spacing, control/field/card/modal/section radii.
- Accessible primitives: Button, Input, PasswordInput, Field, Select, Textarea, Checkbox, Switch, Dialog,
  AlertDialog, DropdownMenu, Tabs, Badge, Card, Table, Tooltip, Toast, Skeleton, EmptyState.
- Marketing pages: home, features, pricing (live plan data), about, FAQ, contact-free honest footer, terms,
  privacy. Auth pages, onboarding, tenant app shell (sidebar + mobile drawer + user menu), dashboard, team,
  activity, notifications, settings (profile, security, organization, workspaces, billing), admin console.
- Honest empty/loading/error states; unimplemented modules (websites, forms, analytics, etc.) appear only as
  labelled planned items in the sidebar and are not clickable.

**Docker & operations**
- Multi-stage `Dockerfile` (Node 22 slim, non-root `nextjs`, standalone output, `HEALTHCHECK` on
  `/api/health`), `docker-compose.yml` with `postgres`, `migrate` (migrate deploy + seed), `web`, `worker`,
  named volumes, health checks and dependency ordering; `.dockerignore`.

**Documentation**
- `README.md`, `ARCHITECTURE.md`, `ENVIRONMENT_VARIABLES.md`, `TESTING_STRATEGY.md`, `TEST_CASES.md`,
  `BUG_REPORTS.md`, this file.

---

## 2. Verification results

Environment: Windows 11, Node 22, npm; PostgreSQL provided by `embedded-postgres` (dev 55432, Vitest 55433,
Playwright 55434); Google Chrome for Playwright. Docker was **not** available in this environment.

| Gate | Command | Result |
| --- | --- | --- |
| TypeScript (strict) | `npm run typecheck` | ✅ 0 errors |
| ESLint | `npm run lint` | ✅ 0 errors, 53 warnings (all `@typescript-eslint/no-explicit-any` in `tests/`; no warnings in `src/`) |
| Unit + integration | `npm test` | ✅ **13 test files, 129 tests passed** (unit 57, integration 72) |
| Production build | `npm run build` | ✅ exits 0 (Next.js 15 production build, 63 static/route entries + dynamic middleware) |
| End-to-end | `npm run test:e2e` | ✅ **23 passed** (4 specs, 1 worker, 2.6 min) on production build |
| Docker image / compose | `docker compose up --build` | ⚠️ Not executed — no Docker daemon in the environment |

Exact commands, timings and test counts of the final regression sequence are recorded in
[§7 Final regression run](#7-final-regression-run).

### Phase 1 acceptance checklist

| Requirement | Evidence | Status |
| --- | --- | --- |
| Repo architecture & conventions documented | `ARCHITECTURE.md`, `README.md` | ✅ |
| PostgreSQL schema, migrations, FKs, indexes, seed | `prisma/schema.prisma` (65 models / 32 enums), `prisma/migrations/20261229162137_init`, `prisma/seed.ts`, applied by `db:deploy` + `db:seed` and by every test run | ✅ |
| Auth: register, login, logout, verification, reset, bcrypt, sessions/expiry/remember-me | `tests/integration/auth.test.ts` (I-AUTH-01…13), E2E `E-AUTH-*`, `E-SESS-*`, `E-RESET-*` | ✅ |
| 2FA + recovery codes | I-AUTH-13, E-2FA-01 | ✅ |
| Google / Microsoft OAuth | OAuth service + PKCE flow verified via the mock provider (I-OAUTH-01…11, E-OAUTH-01/02); real provider consent screens require credentials → manual check M-02 | ✅ (mock) / ⚠️ real providers untested |
| Profile/avatar, change password, account deletion, active sessions, login history | I-PROFILE-*, I-AVATAR-*, I-SESSION-*, I-ACCOUNT-*; E-2FA-01 (sessions panel); E-ACCT-01 (delete account UI) | ✅ |
| Suspension blocks login and revokes sessions | I-AUTH-08, I-ADMIN-05, E-ADMIN-03 | ✅ |
| Organizations, workspaces, 6 roles, permission matrix | Unit U-PERM-*, integration I-ORG-*, I-WS-*, E2E E-TEAM-* | ✅ |
| Invitations create/accept/cancel, seat limits, new-user register-through-invite | I-INVITE-*, E-TEAM-01/02 | ✅ |
| Context switching + cross-tenant rejection | I-ORG-11, I-ORG-15, I-ORG-16 (404 to outsiders, 403 without permission) | ✅ |
| Ownership transfer, role management, org settings, activity logs | I-ORG-05…10, I-ORG-12, E-TEAM-02 | ✅ |
| Platform admin console | I-ADMIN-*, E-ADMIN-* | ✅ |
| Global design system (Midnight Pulse), light default + dark, responsive | `src/app/globals.css`, `src/components/ui/*`, E-RESP-01…04 at 5 viewports | ✅ |
| No fake analytics/payments/publishing/domain verification, no dead controls | Inspected: no such routes/UI; unimplemented modules are labelled "planned" non-links | ✅ |
| Unit + integration + Playwright tests run, failures fixed and regression-tested | 129 Vitest + 23 Playwright passing; 10 product defects fixed and documented in `BUG_REPORTS.md` | ✅ |
| Docker + compose + health checks | `Dockerfile`, `docker-compose.yml`, `/api/health` + I-HEALTH-01; image/compose not executed locally | ⚠️ config delivered, not run |
| Required docs | `DEVELOPMENT_PROGRESS.md`, `TESTING_STRATEGY.md`, `TEST_CASES.md`, `BUG_REPORTS.md`, `ARCHITECTURE.md`, `ENVIRONMENT_VARIABLES.md`, `README.md` | ✅ |

---

## 3. Defects found and fixed during verification

Full details, root causes and regression tests are in [BUG_REPORTS.md](BUG_REPORTS.md).

| ID | Severity | Summary |
| --- | --- | --- |
| BUG-001 | High | Local mail transport left emails `QUEUED` because the `email.send` job handler was only registered in the worker, not the web process |
| BUG-002 | Medium | Pending invitations were not counted toward the plan's member limit |
| BUG-003 | High | Platform admins without an organization were redirected to tenant onboarding instead of `/admin` |
| BUG-004 | Medium | Admin overview metrics counted workspaces/websites/subscriptions of soft-deleted organizations |
| BUG-005 | High | Duplicate `id="password"` on the login form (Field cloned props into a layout `<div>`), breaking label association; fixed generically in `Field` |
| BUG-006 | Medium | Pricing comparison table leaked width into the document on ≤480 px viewports (Chrome unpositioned scroll-wrapper quirk); fixed with `relative` on every table scroll wrapper |
| BUG-007 | Medium | Activity feed overflowed at 360 px for long actor emails; fixed with `break-words` |
| BUG-008 | Low | Admin Users status badge rendered lowercase (`suspended`) instead of "Suspended" |
| BUG-009 | High | A revoked/invalid session cookie caused an infinite redirect loop between `/dashboard` and `/login` (middleware bounced cookie-bearing guests to `/dashboard` on cookie presence alone) |
| BUG-010 | Medium | Account deletion was documented and implemented in the API (`DELETE /api/users/me`) but Settings → Security had no card or dialog to invoke it; added the Danger zone card, password + typed `DELETE` confirmation dialog and E2E scenario `E-ACCT-01` |

Also fixed: 16 ESLint errors (unused imports/variables, `let`→`const`, unused hook destructures), one
accessibility lint warning (`aria-disabled` on a plain `<li>` in the sidebar), several test-harness
mistakes (documented in the appendix of `BUG_REPORTS.md`), and the embedded-PostgreSQL teardown on Windows
(orphaned `postgres` children after a forced kill broke back-to-back test runs; `scripts/lib/embedded-pg.ts`
now stops clusters gracefully with `pg_ctl stop -m fast`).

---

## 4. Key technical decisions

| Decision | Rationale |
| --- | --- |
| Route handlers are plain functions wrapped by `api()` in `src/lib/http.ts` (not `next/server` helpers) | Uniform error envelope, origin check, rate-limit headers, and direct invocation from integration tests with real `Request`/`Response` and cookies. |
| No Auth.js / NextAuth | Full control over sessions, 2FA challenges, OAuth PKCE + state cookies, suspension and audit logging with a small, auditable surface. |
| Custom HMAC-signed payloads and RFC 6238 TOTP instead of `jose` / `otplib` | Fewer dependencies; both are covered by standards test vectors (HOTP RFC 4226, TOTP RFC 6238). |
| Server-side authorization only; 404 for non-members, 403 for permitted-role violations | Prevents tenant enumeration; UI never decides access. |
| `requireOrgContext` sends org-less platform admins to `/admin` | Platform admins are not tenants by design (seed creates no organization). |
| Singleton `PrismaClient` via `globalThis` | Survives Next.js dev hot reloads without connection exhaustion. |
| Embedded PostgreSQL for dev + tests (`embedded-postgres`), separate ports 55432/55433/55434 | Zero external setup locally and hermetic test databases; production/compose use standard PostgreSQL 16. |
| Local mail and storage adapters fail loudly for unimplemented drivers | Never silently drop emails, files or jobs. |
| Tables scroll inside `relative overflow-x-auto` wrappers | Works around a Chrome layout quirk where unpositioned scroll containers leak wide table width into `documentElement.scrollWidth`. |
| Middleware never redirects cookie-bearing requests away from guest pages | A cookie can outlive its session; server pages validate the session instead (BUG-009). |

---

## 5. Known limitations and deferred items

These items are intentionally outside the Phase 1 scope or could not be exercised in the verification
environment. None of them is presented in the UI as working.

| Item | Status | Notes |
| --- | --- | --- |
| Website builder, pages, templates, media library, publishing | Not implemented | Phase 2+. Schema models, permissions and the marketing promise only; the dashboard shows an honest "No websites yet" empty state. |
| AI generation | Not implemented | `AI_PROVIDER` / `AI_API_KEY` reserved; no routes or UI. |
| Forms, leads, CMS, blog, experiments, analytics | Not implemented | Schema + permissions reserved; no fake numbers anywhere. |
| Payments (Stripe checkout, webhooks) | Not implemented | Plans/subscriptions and plan limits are real DB records; `STRIPE_*` reserved. Billing page shows plan, usage and a clear "checkout not yet available" note; no payment is simulated. |
| Custom domains / publishing verification | Not implemented | `PLATFORM_DOMAIN` reserved. |
| SMTP email delivery | Not implemented | `MAIL_TRANSPORT=smtp` fails every `email.send` job loudly. Local transport (DB outbox + `[mail:local]` log) is the working path. |
| S3-compatible storage | Not implemented | `STORAGE_DRIVER=s3` throws an explicit configuration error. Local disk adapter is complete. |
| Redis job queue | Not implemented | `JOB_QUEUE_DRIVER=redis` is accepted by the schema but not wired; the PostgreSQL-backed queue is used. |
| Real Google / Microsoft OAuth consent | Not exercised here | Requires external client credentials; the same PKCE/state code path is verified through the mock provider. |
| Docker image build / compose run | Not executed locally | No Docker daemon in the environment. Delivered as `Dockerfile`, `docker-compose.yml`, `.dockerignore`; `docker-compose.yml` parsed and services/env keys checked; `/api/health` is covered by an integration test. |
| Cross-browser E2E (Firefox/Safari) | Not run | Playwright uses the installed Google Chrome (`channel: 'chrome'`). |
| Screen-reader walkthrough (NVDA/VoiceOver) | Not performed | Structural accessibility only (Radix primitives, labelled fields, aria-invalid/describedby, focus rings). |
| Load / penetration testing | Out of scope for Phase 1 | Baseline protections: rate limits, lockout, same-origin checks, tenant isolation tests. |
| ESLint warnings (53) | Accepted | All are `@typescript-eslint/no-explicit-any` in test helpers/specs (`tests/helpers/http.ts`, `tests/helpers/factories.ts`, integration specs); 0 errors. Application code (`src/`) is warning-free. |

---

## 6. Next phase

**Phase 2 — Website builder & landing page editor** has **not** been started. Planned scope (to begin only
after Phase 1 acceptance): website/project CRUD on top of the existing `Website`/`WebsitePage`/`PageSection`
models and plan limits, the visual editor, template selection from `TemplateCategory`/`Template`, media
library on the storage adapter, and publishing through the storage/job layers. No Phase 2 code exists in the
repository yet.

---

## 7. Final regression run

Executed after the last code change (BUG-010 account-deletion UI + its E2E regression, including a fresh
production build before the browser run), in this order.

| # | Gate | Command | Result | Evidence |
| --- | --- | --- | --- | --- |
| 1 | TypeScript strict | `npm run typecheck` | ✅ exit 0, 0 errors | — |
| 2 | ESLint | `npm run lint` | ✅ exit 0, **0 errors / 53 warnings** (all `@typescript-eslint/no-explicit-any` in `tests/`; none in `src/` or `scripts/`) | `.data/lint-final.log` |
| 3 | Production build | `npm run build` | ✅ exit 0 (`Compiled successfully`, 63 pages generated, middleware built) | `.data/build-shots.log` |
| 4 | Unit + integration | `npm test` | ✅ **13 test files passed, 129 tests passed** (57 unit + 72 integration, 110.29 s) on fresh embedded PostgreSQL 55433 | `.data/vitest-final.log` |
| 5 | End-to-end | `npm run test:e2e` | ✅ **23 passed** (`23 passed (2.6m)`, 1 worker, Chrome, `next start` on :3100, fresh embedded PostgreSQL 55434); the new account-deletion scenario also passed standalone first | `.data/e2e-final.log`, `.data/e2e-delete.log`, `test-results/results.json` |
| 6 | Embedded PG teardown | two consecutive start/`stop()` cycles on a throwaway cluster (port 55440) | ✅ stopped in <1 s each, no leftover `postgres` processes, port free; no leftover E2E processes after the full run | verified via process/port inspection |

Not executed: Docker image build and `docker compose up` (no Docker daemon in the verification
environment); real Google/Microsoft OAuth consent; cross-browser Playwright runs. See
[§5 Known limitations](#5-known-limitations-and-deferred-items).

### Defects found during the final verification loop

- **BUG-009** (High) — revoke/suspend/reset users were caught in an infinite `/dashboard` ↔ `/login`
  redirect loop because middleware redirected cookie-bearing guests on cookie presence alone. Fixed in
  `src/middleware.ts`, `src/app/(auth)/forgot-password/page.tsx`; covered by `E-ADMIN-03` and `E-SESS-01/02`.
- **BUG-010** (Medium) — the documented account-deletion control was missing from Settings → Security
  (the API existed and was tested, but users had no way to reach it). Fixed in
  `src/components/app/settings-security-view.tsx`: Danger zone card, confirmation dialog with password
  (for password accounts) and exact `DELETE` confirmation, calling `DELETE /api/users/me`; covered by the
  new E2E scenario `E-ACCT-01` ("Account deletion") in `tests/e2e/auth.spec.ts`, which verifies the client
  guards, the redirect, database removal of the user, sessions and solely-owned organization, and that the
  deleted email can no longer sign in. The guide, docs and screenshots were updated to match the shipped UI.
- Appendix (tooling) — `embedded-postgres` teardown on Windows could leave orphaned `postgres` processes
  and break the next test run; fixed in `scripts/lib/embedded-pg.ts` / `scripts/db-stop.ts`.

### Phase 1 verdict

All automated gates pass (typecheck, lint, build, 129 Vitest tests, 23 Playwright E2E scenarios) and all
Phase 1 acceptance items are met except the explicitly listed environment-limited manual checks (Docker
execution, real OAuth provider consent, cross-browser, screen reader). **Phase 1 is ready for acceptance;
Phase 2 has not been started.**
