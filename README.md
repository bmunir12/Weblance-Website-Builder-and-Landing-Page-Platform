# Weblance

**Weblance — Website Builder & Landing Page Platform**  
_Create. Design. Publish. Without Limits._

Weblance is a multi-tenant, AI-ready SaaS platform for building websites and landing pages. This repository
contains **Phase 1 — Foundation**: the production-grade application skeleton, database, authentication,
organization/workspace tenancy with role-based access control, invitations, activity auditing, notification
preferences, platform administration and the global **Midnight Pulse** design system.

> **Phase status:** Phase 1 is implemented and verified (see [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md)).
> The website builder, AI generation, publishing, domains, billing payments and analytics modules are **not**
> implemented yet; their database schema and permission names are reserved for later phases. Nothing in the UI
> fakes those capabilities.

---

## What works today (Phase 1)

### Authentication & account security
- Email/password registration with password policy + strength meter and email verification (single-use, 24 h).
- Login with "Remember me" (24 h vs 30-day session), generic credential errors, timing-equalised unknown emails,
  brute-force lockout after 5 failed attempts (15 minutes) and rate limiting.
- Password reset via single-use emailed link (1 h); resets revoke all sessions.
- **Two-factor authentication**: TOTP authenticator app (QR + manual secret, encrypted at rest), 10 single-use
  recovery codes, wrong-attempt lockout shared with password login, disable with password confirmation,
  regenerate codes.
- **OAuth 2.0** with Google, Microsoft and a development/E2E-only mock provider (PKCE, signed state cookie,
  account linking, open-redirect-safe `next` return path).
- Security settings: change password, active sessions list with per-session revoke and "sign out everywhere
  else", login history, profile (name, avatar upload ≤ 2 MB PNG/JPEG/WebP), account deletion.
- Suspended accounts are signed out immediately and blocked with a clear message.

### Multi-tenancy & team management
- Organizations → Workspaces hierarchy. Each new user creates an organization + first workspace during
  onboarding (starts on the Free plan).
- Roles: **Owner, Administrator, Editor, Designer, Marketer, Viewer** (organization and workspace scopes) backed
  by a server-side permission matrix. Org Owners/Admins implicitly administer every workspace.
- Email invitations: create, copy link, preview (public, token-gated), accept (existing or new users — new
  users register with the invitation as their `next` destination and return to it after verification), cancel,
  expiry (7 days), resend, and seat-limit enforcement that counts pending invitations.
- Member management: change roles, remove members, leave organization, transfer ownership, delete organization
  (with confirmation and last-owner protections).
- Workspace management: create, rename, update, delete with default-workspace handling, explicit workspace
  members and roles.
- Organization switcher and workspace switcher that re-validate membership server-side on every switch.
- Activity log (audit trail) for every meaningful action; per-category notification preferences (in-app +
  email) with an in-app notification centre.
- Plan catalogue (Free, Starter, Pro, Agency) with enforced limits (members, workspaces, websites, forms).

### Platform administration
- Separate `/admin` console for `isPlatformAdmin` users (seeded `admin@weblance.io`): platform overview
  metrics, user directory with search/pagination, organization directory, global audit log with search and
  action filter, suspend/reactivate users (with self and admin protection, session revocation, lockout reset).
- Tenant users never see the admin navigation and receive **404** on admin URLs.

### Design system & UX
- **Midnight Pulse** design tokens (Navy `#10172A`, Electric Violet `#7657F6`, Vivid Indigo `#5145CD`, Neon
  Cyan `#22D3EE`, Soft Mint `#A7F3D0`), light theme by default with a persisted dark theme, Inter / Manrope /
  JetBrains Mono, 4 px spacing scale and consistent radii.
- Accessible UI primitives (Radix-based dialogs, alert dialogs, dropdowns, switches, tabs; keyboard focus
  rings; labelled fields; live error regions) and toast feedback.
- Responsive marketing site (home, features, pricing with live plan data, about, FAQ, terms, privacy), auth
  pages, tenant app shell (sidebar + mobile drawer) and admin console — verified from 360 px to 1440 px.
- Honest empty/loading/error states throughout.

---

## Quick start (local development, no Docker required)

### Requirements
- **Node.js 20+** and npm (the Docker image uses Node 22).
- Nothing else — PostgreSQL is provided by the bundled `embedded-postgres` package for development and tests.
  (You can point `DATABASE_URL` at any PostgreSQL 16 instance instead.)

### 1. Install & configure

```bash
npm install
cp .env.example .env
# Generate real secrets and paste them into .env:
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('APP_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
# Set SEED_ADMIN_PASSWORD to a strong password for the platform admin you want to seed.
```

See [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) for every variable.

### 2. Start the local database, migrate and seed

```bash
# Terminal 1 — keep running (embedded PostgreSQL on 127.0.0.1:55432, data in .data/pg-dev)
npm run db:start

# Terminal 2
npm run db:deploy     # apply Prisma migrations
npm run db:seed       # plans, template categories, settings, platform admin (idempotent)
```

### 3. Run the app

```bash
npm run dev           # http://localhost:3000
```

- Register at `/register`, verify your email using the link printed by the local mailer
  (`[mail:local] …`), create your organization on `/onboarding`, and explore the app.
- The local mail transport stores every email in the `EmailMessage` table instead of sending it. The
  verification/reset/invitation links are logged by the dev server (`[mail:local] to=…`); tokens are also in
  the database (`SELECT "to", subject, html FROM "EmailMessage" ORDER BY "createdAt" DESC` or `npm run db:studio`).
- Platform admin: `admin@weblance.io` with the `SEED_ADMIN_PASSWORD` you configured. Signing in as the seeded
  admin takes you to `/admin` (the admin belongs to no tenant by default; open `/onboarding` if you want to
  create a test organization as the admin).
- OAuth without real credentials: set `OAUTH_ALLOW_MOCK=true` in `.env` to get a mock provider button on
  `/login` and `/register`. Never enable it in production.
- Optional worker (not needed with `MAIL_TRANSPORT=local`, which delivers inline): `npm run worker`.

Useful database scripts: `npm run db:migrate` (create a migration in development), `npm run db:reset`
(reset + re-seed dev DB), `npm run db:studio`, `npm run db:stop`.

### Windows notes
- Use `npm.cmd run <script>` in PowerShell if script execution policy blocks `npm.ps1`.
- The test harnesses start their own embedded PostgreSQL on separate ports; do not stop the dev cluster
  (port 55432) while using `db:studio`.

---

## Testing

```bash
npm run typecheck      # tsc --noEmit (strict)
npm run lint           # ESLint (0 errors; warnings tracked)
npm test               # Vitest: unit + integration on a fresh embedded PostgreSQL (port 55433)
npm run build          # production build (required before E2E)
npm run test:e2e       # Playwright: 23 scenarios against `next start` on :3100 (fresh DB on port 55434)
npm run verify         # typecheck + lint + test + build
```

Current verified results, the test matrix, tooling and defect workflow are documented in
[TESTING_STRATEGY.md](TESTING_STRATEGY.md), [TEST_CASES.md](TEST_CASES.md) and [BUG_REPORTS.md](BUG_REPORTS.md).
Latest results are recorded in [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

---

## Docker

```bash
cp .env.example .env    # fill in AUTH_SECRET, APP_ENCRYPTION_KEY, SEED_ADMIN_PASSWORD (POSTGRES_PASSWORD optional)
docker compose up --build -d
docker compose ps       # postgres (healthy) → migrate (exited 0) → web (healthy) + worker (healthy)
```

- `web` serves on `http://localhost:3000` with `GET /api/health` as its health check (verifies the database
  connection).
- `migrate` applies `prisma migrate deploy` and the idempotent seed before `web`/`worker` start.
- `worker` processes the database-backed job queue and periodic cleanups.
- Uploaded files live in the `storage_data` volume; PostgreSQL data lives in `postgres_data`.

> Docker was not available in the build environment where Phase 1 was verified, so the image build and compose
> stack are delivered as configuration and have not been executed here. See DEVELOPMENT_PROGRESS.md for what
> was and was not run.

---

## Project structure (overview)

```
src/app/            Next.js App Router: (marketing), (auth), (app), admin, onboarding, api
src/components/     ui primitives, marketing, auth, app views (shell, team, settings, admin)
src/lib/            auth, tenancy, services, validation, email templates, http/errors, jobs, mailer, storage, plans
prisma/             schema (65 models), migrations, idempotent seed
scripts/            embedded PostgreSQL (dev), worker
tests/              unit, integration (Vitest), e2e (Playwright), helpers
```

Read [ARCHITECTURE.md](ARCHITECTURE.md) for request flow, auth/session design, tenancy rules, security controls
and extension points.

---

## Product principles

- **Weblance** is the exact product name everywhere (UI, emails, docs).
- **No fake capabilities**: analytics, payments, publishing, domains and AI generation are not simulated. What
  appears in the UI works against real persisted data and real server-side checks.
- **Tenant isolation is enforced on the server**: the UI never decides authorisation; non-members get 404 and
  members without permission get 403.
- **Adapters fail loudly**: selecting `MAIL_TRANSPORT=smtp`, `STORAGE_DRIVER=s3` or unimplemented providers
  without configuration raises an explicit error instead of pretending to work.

---

## Documentation index

| Document | Contents |
| --- | --- |
| [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) | Phase-by-phase status, verified results, decisions, known gaps, next phase |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, request lifecycle, auth, tenancy, data model, security, deployment |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | Test layers, environments, helpers, E2E scenarios, defect workflow, CI |
| [TEST_CASES.md](TEST_CASES.md) | Catalogue of unit, integration and E2E test cases with traceability |
| [BUG_REPORTS.md](BUG_REPORTS.md) | Defects found during verification: severity, root cause, fix, regression test |
| [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) | Every configuration variable, defaults and status |
