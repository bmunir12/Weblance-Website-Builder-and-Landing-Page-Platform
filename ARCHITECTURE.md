# Weblance — Architecture

> **Weblance** — Website Builder & Landing Page Platform · _Create. Design. Publish. Without Limits._

This document describes how the Weblance codebase is organised, how a request flows through it,
and the decisions that keep it secure, multi-tenant and ready for the website-builder modules that
arrive in later phases. It reflects **Phase 1** (foundation: repository, database, authentication,
multi-tenancy, design system, platform administration).

---

## 1. Technology stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | **Next.js 15** (App Router) + **React 19** | Server Components for data loading and guards, Client Components for interactive forms. |
| Language | **TypeScript** (`strict: true`) | No `any` in application code; Zod validates every input at the boundary. |
| Styling | **Tailwind CSS v4** + CSS custom properties | Design tokens are the single source of truth for colours, radii and typography. |
| UI primitives | Radix UI primitives + custom components in `src/components/ui` | Accessible dialogs, alert dialogs, dropdowns, switches, checkboxes, tabs, toasts. |
| Client state | **Zustand** (UI state) + **React Hook Form** + **Zod** resolvers | Server data is fetched through `useApi`/`apiFetch`. |
| API | Next.js Route Handlers (REST, JSON) | Plain `Request`/`Response`, wrapped by `api()` for auth/error/CSRF consistency. |
| Database | **PostgreSQL 16** + **Prisma 6** | 65 models, 32 enums, versioned SQL migrations. |
| Auth | First-party sessions, bcrypt, TOTP 2FA, OAuth 2.0 PKCE | No third-party auth dependency. |
| Background jobs | Durable DB queue (`Job` table) + worker process | `scripts/worker.ts`; adapter seam for Redis in production scale-out. |
| Email | Outbox (`EmailMessage`) + local transport | Local transport logs and marks messages `SENT`; SMTP adapter is a drop-in seam. |
| Storage | `StorageAdapter` with a local filesystem adapter | S3-compatible adapter is a drop-in seam (`STORAGE_DRIVER=s3` fails loudly until configured). |
| Tests | **Vitest** (unit + integration against real PostgreSQL), **Playwright** (E2E, responsive) | See [TESTING_STRATEGY.md](TESTING_STRATEGY.md). |

---

## 2. Repository layout

```
weblance/
├─ prisma/
│  ├─ schema.prisma              # 65 models covering all product modules (Phase 1 uses ~25)
│  ├─ migrations/                # Versioned SQL migrations (init included)
│  └─ seed.ts                    # Idempotent seed: plans, template categories, settings, platform admin
├─ scripts/
│  ├─ db-start.ts / db-stop.ts   # Embedded PostgreSQL for local dev (no Docker required)
│  ├─ worker.ts                  # Background job worker (email delivery, cleanups)
│  └─ lib/embedded-pg.ts         # Shared embedded-postgres bootstrap for dev + tests
├─ src/
│  ├─ app/
│  │  ├─ (marketing)/            # Public site: /, /features, /pricing, /about, /faq, /terms, /privacy
│  │  ├─ (auth)/                 # /login, /register, /verify-email, /forgot-password, /reset-password, /accept-invitation
│  │  ├─ (app)/                  # Authenticated tenant app: dashboard, team, activity, notifications, settings/*
│  │  ├─ admin/                  # Platform administration console (platform admins only)
│  │  ├─ onboarding/             # First-run organization creation
│  │  ├─ api/                    # REST route handlers (54 route files)
│  │  ├─ layout.tsx              # Root layout: fonts, ThemeProvider, Toaster
│  │  └─ globals.css             # Design tokens (Midnight Pulse), Tailwind theme mapping
│  ├─ components/
│  │  ├─ ui/                     # Design-system primitives (Button, Input, Card, Dialog, ...)
│  │  ├─ marketing/              # Header, footer, plan cards, sections
│  │  ├─ auth/                   # Login, register, verify, reset, invitation, OAuth, password input
│  │  ├─ app/                    # App shell, navigation, team, activity, notifications, settings, admin views
│  │  └─ providers.tsx           # ThemeProvider, toast Toaster
│  ├─ lib/
│  │  ├─ auth/                   # session, password, guards, current (server helpers), context (tenant resolution)
│  │  ├─ tenancy/                # permissions matrix, access checks
│  │  ├─ services/               # Business logic: auth, organization, admin, dashboard, notification, oauth
│  │  ├─ validation/             # Shared Zod schemas (used by API routes and client forms)
│  │  ├─ email/templates.ts      # Branded HTML + plain-text transactional emails
│  │  ├─ client/                 # apiFetch, useApi, form helpers
│  │  ├─ http.ts                 # api() wrapper, cookies, JSON responses, origin check
│  │  ├─ errors.ts               # AppError + stable error codes/status mapping
│  │  ├─ env.ts                  # Zod-validated environment (lazy)
│  │  ├─ db.ts                   # Prisma client singleton
│  │  ├─ crypto.ts               # SHA-256, AES-256-GCM secret encryption, HMAC signed payloads
│  │  ├─ totp.ts                 # RFC 6238 TOTP + base32 + otpauth:// URI
│  │  ├─ rate-limit.ts           # DB-backed fixed-window limiter
│  │  ├─ jobs.ts                 # Job queue primitives (enqueue, claim, complete, fail, recover)
│  │  ├─ mailer.ts               # Email outbox + local transport + job handler
│  │  ├─ notifications.ts        # In-app notifications + email fan-out
│  │  ├─ plans.ts                # Plan limits, serialisation, plan-limit assertions
│  │  ├─ storage.ts              # Storage adapter abstraction + local adapter + MIME sniffing
│  │  ├─ audit.ts                # Append-only audit log writer
│  │  └─ constants.ts            # Cookie names, lifetimes, roles, notification categories, upload limits
│  └─ middleware.ts              # Cookie-presence guard: unauthenticated users leave protected prefixes; never trusted for authorisation
├─ tests/
│  ├─ unit/                      # Pure logic (crypto, TOTP, validation, plans, utils, permissions)
│  ├─ integration/               # Route handlers + services against a real PostgreSQL database
│  ├─ e2e/                       # Playwright specs (auth, team, admin, responsive)
│  ├─ helpers/                   # Factories, HTTP call helpers, email helpers
│  └─ setup/                     # Vitest env + DB reset helpers
├─ Dockerfile / docker-compose.yml / .dockerignore
├─ playwright.config.ts / vitest.config.ts / eslint.config.mjs
├─ DEVELOPMENT_PROGRESS.md / TESTING_STRATEGY.md / TEST_CASES.md / BUG_REPORTS.md
├─ ENVIRONMENT_VARIABLES.md / README.md
```

---

## 3. Request lifecycle

```
Browser ──▶ middleware.ts (no session cookie on a protected path → /login?next=…)
        ──▶ App Router page (Server Component)
              └─ requireSessionContext() / requireOrgContext() / admin layout guard
                   └─ getSessionContextFromToken() → resolves user, memberships, active org/workspace, role
              └─ Client Component (forms call apiFetch → /api/...)
        ──▶ Route Handler: export async function POST(req) { return api(req, async (ctx) => { ... }); }
              ├─ api() blocks cross-origin mutations (Origin header ≠ APP_URL origin → 403)
              ├─ requireUserFromRequest(ctx) → validates session token (hash lookup, expiry, revocation, user status)
              ├─ schema.safeParse(body) → 422 VALIDATION_ERROR with field details
              ├─ Service layer: requireOrgAccess / requirePermission → 404 for non-members, 403 for missing permissions
              ├─ Prisma transaction(s) + recordAudit()
              └─ jsonResponse({...})  |  Errors.* thrown → { error: { code, message, details?, retryAfterSeconds? } }
```

### API conventions

- **Envelope**: success responses are plain JSON objects; errors are always
  `{ "error": { "code": "...", "message": "...", "details"?: [...], "retryAfterSeconds"?: n } }` with a
  matching HTTP status and `Cache-Control: no-store`.
- **Stable error codes** (see `src/lib/errors.ts`): `VALIDATION_ERROR` (422), `UNAUTHORIZED` (401),
  `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `INVALID_TOKEN` (400), `INVALID_CREDENTIALS` (401),
  `INVALID_CODE` (400), `EMAIL_NOT_VERIFIED` (403), `ACCOUNT_LOCKED` (423 + `Retry-After`),
  `ACCOUNT_SUSPENDED` (403), `EMAIL_IN_USE` (409), `PLAN_LIMIT_REACHED` (403), `OWNERSHIP_REQUIRED` (409),
  `RATE_LIMITED` (429 + `Retry-After`), `CROSS_ORIGIN` (403), `INTERNAL_ERROR` (500).
- **Tenant isolation**: non-members receive **404** for organizations, workspaces and resources they cannot
  see (no existence leak); members who are missing a permission receive **403**. Every tenant-scoped service
  function takes the authenticated actor id and re-derives access from the database — the browser never sends
  an organization id that is trusted without a membership check.
- **Origin check**: every non-GET/HEAD/OPTIONS request carrying an `Origin` header must match `APP_URL`'s
  origin, otherwise 403 `Cross-origin request blocked.` (defence in depth alongside `SameSite=Lax` cookies).
- **Rate limiting**: `enforceRateLimit(key, limit, window)` persists fixed windows in `RateLimitBucket`
  (shared across app instances). Applied to login, registration, password reset, verification resend,
  invitations, and other abuse-prone endpoints; the worker purges expired buckets.

---

## 4. Authentication

| Concern | Implementation |
| --- | --- |
| Passwords | `bcryptjs`, cost 12. Minimum 10 characters with upper/lower/digit/symbol; strength meter in UI. Login is timing-equalised for unknown emails (`fakeVerifyPassword`). |
| Sessions | Opaque 256-bit random token; only its SHA-256 hash is stored (`Session.tokenHash`). Cookie `weblance_session` is `HttpOnly`, `SameSite=Lax`, `Secure` in production, path `/`. Lifetime 24 h, or **30 days** with "Remember me". |
| Session validation | `validateSessionToken` rejects unknown, revoked, expired sessions and non-ACTIVE/deleted users; `lastSeenAt` is refreshed at most every 5 minutes. Suspending a user or resetting a password revokes sessions. |
| Registration | Creates user → sends verification email (24 h token) → user verifies via `/verify-email?token=...` (auto-signs in) → `/onboarding` to create the first organization + workspace. Optional `next` destination is carried through register → verification email → verify → redirect (`safeNextPath` blocks open redirects). |
| Email verification | Single-use tokens (SHA-256 hashed in `VerificationToken`). Replaying a used/expired link returns 400 `INVALID_TOKEN`. Resend endpoint issues a fresh link and invalidates previous ones. |
| Password reset | Generic response for any email (no account enumeration). Single-use 1 h token. On reset, all sessions are revoked. |
| Two-factor auth | TOTP (RFC 6238, SHA-1, 6 digits, ±1 step) with secret encrypted at rest (AES-256-GCM via `APP_ENCRYPTION_KEY`). Enable requires a valid code; 10 single-use recovery codes (`XXXX-XXXX`, SHA-256 hashed, display-once). Login with 2FA returns a signed 5-minute `challengeToken`; `/api/auth/2fa/verify` accepts a TOTP code or a single-use recovery code, and wrong codes count toward the same 5-attempt / 15-minute lockout as password failures (`ACCOUNT_LOCKED`). |
| OAuth | Google, Microsoft, and a development-only **mock** provider (`OAUTH_ALLOW_MOCK=true`). Authorization Code + PKCE (S256) with a signed, `HttpOnly` state cookie. New OAuth users are created verified with no password; existing emails are linked. Suspended accounts are rejected. |
| Account security | Active session list with per-session revocation and "sign out everywhere else"; login history; change password (revokes other sessions); account deletion (soft delete + session revocation); platform-admin suspension. |
| Route protection | `src/middleware.ts` only sends cookie-less requests for protected prefixes to `/login?next=…`; it never redirects cookie-bearing requests away from `/login`, `/register` or `/forgot-password` (a cookie can outlive its session after revocation, suspension or expiry, so a cookie-presence bounce there would loop against the server-side session check). Those pages validate the session with `getOptionalSessionContext()` and redirect only when it is genuinely valid. **Authorisation is always enforced server-side** in layouts (`requireSessionContext`, `requireOrgContext`), route handlers (`requireUserFromRequest`, `requirePlatformAdmin`) and services. |

### Secrets & crypto (`src/lib/crypto.ts`)

- `randomToken(bytes)` — `crypto.randomBytes` base64url.
- `sha256(value)` — hashes session tokens, verification tokens, recovery codes, TOTP replay markers.
- `encryptSecret` / `decryptSecret` — AES-256-GCM with a random 96-bit IV and auth tag, key = `APP_ENCRYPTION_KEY`.
- `signPayload` / `verifyPayload` — HMAC-SHA256 signed, expiring payloads (2FA challenge token, OAuth state).

---

## 5. Multi-tenancy & authorisation

### Hierarchy

```
User ──< OrganizationMember >── Organization ──< Workspace >── (Phase 2+) Websites, Pages, Domains, ...
   │                                  │
   │                                  └─ Subscription (plan limits)
   └──< WorkspaceMember >── Workspace
```

- **Organization roles**: `OWNER`, `ADMIN`, `EDITOR`, `DESIGNER`, `MARKETER`, `VIEWER`.
- **Workspace roles**: `ADMIN`, `EDITOR`, `DESIGNER`, `MARKETER`, `VIEWER`.
- Org `OWNER`/`ADMIN` implicitly have `ADMIN` access to **every** workspace in the organization
  (`resolveSessionContext` returns all non-deleted workspaces for them). Other org members only see
  workspaces where they hold an explicit `WorkspaceMember` row.
- The session stores `activeOrganizationId` / `activeWorkspaceId`; `POST /api/context/switch` re-validates
  membership before switching, so a stale or forged id can never grant access.
- The permission matrix lives in `src/lib/tenancy/permissions.ts` (`PERMISSIONS`, `ROLE_PERMISSIONS`,
  `hasPermission`). Checks are performed by `src/lib/tenancy/access.ts`:
  - `requireOrgAccess(actorId, organizationId, permission?)` → 404 if not a member or org soft-deleted;
    403 if the org is suspended or the permission is missing.
  - `requireWorkspaceAccess(actorId, workspaceId, permission?)` → resolves effective workspace role.

### Role capability summary (Phase 1)

`ROLE_PERMISSIONS` is the single source of truth; the table below is a human-readable summary. Every
role includes the Viewer baseline (read-only `*:read` permissions for the organization, members,
workspaces, websites/assets/forms/leads/CMS/blog/analytics/experiments, billing, integrations, activity
and templates).

| Role | Additional permissions on top of the read-only baseline |
| --- | --- |
| **Viewer** | None (read-only). |
| **Marketer** | `website:create`, `website:update`, `website:publish`; `asset:upload`, `asset:update`; `form:manage`, `lead:manage`, `cms:manage`, `blog:manage`, `experiment:manage`, `integration:manage`; `ai:use`. |
| **Designer** | `website:create`, `website:update`; `asset:upload`, `asset:update`, `asset:delete`; `template:manage`; `ai:use`. |
| **Editor** | `website:create`, `website:update`, `website:delete`, `website:publish`; `asset:upload`, `asset:update`; `form:manage`, `cms:manage`, `blog:manage`, `template:manage`; `ai:use`. |
| **Administrator** | Every permission except `org:delete` and `org:transfer_ownership`. This includes `org:update`, `member:invite` / `member:update_role` / `member:remove`, `workspace:create` / `workspace:update` / `workspace:delete`, `billing:manage` and all module permissions. |
| **Owner** | Every permission. |

Service-level rules layered on top of the matrix:

- Only the **Owner** may invite someone as `ADMIN`, grant or modify the `ADMIN` role, transfer ownership,
  or delete the organization. Administrators manage all other roles and members.
- Administrators and Owners implicitly hold the `ADMIN` workspace role for every workspace in the
  organization; other roles see only workspaces where they have an explicit `WorkspaceMember` row.
- Self-removal, self-demotion, removing/demoting the last Owner, and an Admin changing their own role are
  rejected by the services.

Module permissions for later phases (`website:*`, `form:*`, `experiment:*`, …) are already defined and
enforced wherever a Phase 1 service touches them (workspace deletion refuses workspaces that still own
websites, plan limits cover websites/forms, etc.).

### Plan limits (`src/lib/plans.ts`)

Every organization has a `Subscription` (Free by default: 3 members, 1 workspace, 2 websites, 1 form).
`assertWithinPlanLimit` runs **inside the same transaction** as resource creation (workspaces, websites, …)
and counts pending invitations against the member limit. Exceeding a limit throws 403 `PLAN_LIMIT_REACHED`
with the limit name, current usage and the limit value. Plans: Free, Starter, Pro, Agency (seeded; pricing
shown on `/pricing` and in Settings → Billing). Payment processing is **not** part of Phase 1.

### Audit log

`src/lib/audit.ts` appends immutable `AuditLog` rows (`actorId`, `actorEmail`, `organizationId?`, `action`,
`targetType`, `targetId`, `metadata`, `ipAddress`, `userAgent`). Labels are mapped in
`src/lib/audit-labels.ts`. Org-scoped events are shown on `/activity` (paginated, newest first) to anyone
with `activity:read`; platform-level events (`admin.user_suspended`, `admin.user_activated`, auth events)
are visible in the admin console's audit log.

---

## 6. Data model

65 models and 32 enums are defined in `prisma/schema.prisma`. Phase 1 actively uses:

- **Identity**: `User`, `Session`, `OAuthAccount`, `VerificationToken`, `TwoFactorAuth`, `RecoveryCode`,
  `LoginHistory`, `NotificationPreference`, `Notification`.
- **Tenancy**: `Organization`, `OrganizationMember`, `Workspace`, `WorkspaceMember`, `Invitation`.
- **Billing (data only)**: `Plan`, `Subscription`.
- **Platform**: `AuditLog`, `PlatformSetting`, `RateLimitBucket`, `Job`, `EmailMessage`.
- **Content/editor/site models** (`Website`, `Page`, `WebsiteRevision`, `PageRevision`, `Template`,
  `TemplateCategory`, `Domain`, `Deployment`, `Form`, `FormSubmission`, `Lead`, `CmsCollection`, `CmsRecord`,
  `BlogPost`, `Product`, `Order`, `Experiment`, `AiGeneration`, `SupportTicket`, `Integration`, …) are
  migrated and ready for later phases; they are intentionally not exposed as working features yet.

Key conventions: cuid ids; soft delete (`deletedAt`) on user/organization/workspace/website-ish entities;
`createdAt`/`updatedAt` timestamps; explicit foreign keys with cascading deletes where safe; unique
constraints for slugs, emails, hashes and dedupe keys; indexes on tenant ids, status columns and lookup
hashes. JSON columns for schema-versioned editor documents are validated with Zod by the modules that own them.

---

## 7. Background jobs, email, storage & notifications

- **Job queue (`src/lib/jobs.ts`)**: `Job` rows with `status` (`PENDING`/`PROCESSING`/`COMPLETED`/`FAILED`),
  `runAt`, `attempts`, `maxAttempts`, exponential backoff, `dedupeKey` for idempotent enqueue, and atomic
  claim via `updateMany` (safe with multiple workers). `recoverStalledJobs` returns stale `PROCESSING` jobs
  to the queue. `scripts/worker.ts` polls every 2 s, recovers stalled jobs every minute, and purges expired
  rate-limit buckets every 10 minutes.
- **Email (`src/lib/mailer.ts`)**: transactional emails are persisted in `EmailMessage` (outbox) and
  enqueued as `email.send` jobs. With `MAIL_TRANSPORT=local` the job runs inline so development and tests
  need no worker; the local transport records `SENT` and logs the delivery (E2E reads tokens from the outbox).
  `MAIL_TRANSPORT=smtp` fails loudly until an SMTP adapter is configured — emails are never silently dropped.
- **Storage (`src/lib/storage.ts`)**: `StorageAdapter` (`put`, `get`, `delete`) with path-traversal protection.
  Avatars: PNG/JPEG/WebP, ≤ 2 MB, MIME sniffed from magic bytes, stored at `avatars/{userId}/{ts}-{rand}.{ext}`,
  served by `/api/media/[...key]` (authentication required, only the `avatars/` prefix, `X-Content-Type-Options: nosniff`,
  `Cache-Control: private`). The S3 adapter slot throws when selected without configuration.
- **Notifications (`src/lib/notifications.ts`)**: in-app notifications with per-category preferences
  (security, team, billing, websites, forms, product); each category independently controls in-app and
  email delivery, with defaults (`security`, `team`, `billing`, `websites` and `forms` email on; `product`
  email off) overridable per user. Security-critical transactional emails (verification, password reset,
  password changed) are not notifications and are always sent.

---

## 8. Frontend architecture & design system

- **Design tokens** live in `src/app/globals.css` as CSS custom properties and are bridged into Tailwind v4 via
  `@theme inline`. Components only use semantic names (`bg-surface`, `text-foreground`, `border-border`,
  `text-muted-foreground`, `bg-primary`, `rounded-card`, `rounded-field`, `shadow-card`, …) so light and dark
  themes stay consistent.
- **Midnight Pulse palette**: Navy `#10172A`, Electric Violet `#7657F6` (primary), Vivid Indigo `#5145CD`,
  Neon Cyan `#22D3EE`, Soft Mint `#A7F3D0`; light surface `#F5F7FC`, card `#FFFFFF`, text `#172033`.
  Light theme is the default; dark theme is opt-in and persisted in `localStorage` + cookie (`weblance_theme`)
  and applied before paint by an inline script in the root layout.
- **Typography**: Inter (body/UI), Manrope (display headings), JetBrains Mono (code/metadata) via `@fontsource-variable`.
- **Radii**: controls 6px, fields 8px, cards 12px, modals 14px, sections 16px. **Spacing**: 4px base scale.
- **UI primitives** (`src/components/ui`): Button, Input, Select/Textarea, Field, Checkbox, Switch, Badge,
  Card, Dialog, AlertDialog (ConfirmDialog), DropdownMenu, Tabs, Tooltip, Avatar, EmptyState, PageHeader,
  Skeleton, Logo, toast wrapper (Sonner). All interactive controls have visible focus rings, `aria-*`
  wiring and keyboard support via Radix.
- **App shell** (`src/components/app/app-shell.tsx`): persistent sidebar on `lg+` (org/workspace switchers,
  navigation, user menu) and an accessible drawer on smaller screens. The header shows the active organization
  and the effective workspace role. The same shell works on 360 px phones and 1440 px desktops (verified by
  the responsive E2E suite).
- **Session context** is resolved on the server and passed from layouts to a `SessionProvider`; client
  components read `context`, `can(permission)` and `role` from it. After mutations, views call
  `router.refresh()` and/or `reload()` from `useApi`.
- **Forms** use React Hook Form with shared Zod schemas (`src/lib/validation/*`); server field errors are
  mapped back onto fields via `applyFieldErrors`. Every async action has loading, empty and error states;
  every destructive action asks for confirmation and displays the server result via toast.

---

## 9. Security controls summary

| Threat | Control |
| --- | --- |
| Cross-tenant data access | Membership re-checked in every service call; non-members get 404; integration + E2E tests cover cross-tenant rejection. |
| Privilege escalation | Server-side permission matrix; only Owner can grant Admin/Owner, transfer ownership or delete the org; self-removal/self-demotion guards. |
| Session hijacking | HttpOnly + SameSite cookies; hashed opaque tokens; rotation via revocation; per-session revoke; suspend revokes all sessions. |
| CSRF | SameSite=Lax cookies + Origin header check on every mutating API request. |
| XSS | React escaping; no `dangerouslySetInnerHTML` on user input; `nosniff`; CSP-friendly markup (no inline event handlers). |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` headers in `next.config.ts`. |
| Brute force | DB-backed rate limits on auth endpoints; account lockout after 5 failed attempts (15 min); 2FA challenge lockout. |
| Enumeration | Generic forgot-password response; timing-equalised login; invite preview requires the token. |
| Open redirects | `safeNextPath` only allows same-origin absolute paths without `//` or backslashes. |
| Malicious uploads | Magic-byte MIME sniffing, allowlist, size limit, generated file names, authenticated media route. |
| Secret exposure | Secrets only from environment; TOTP secrets encrypted with AES-256-GCM; tokens/codes stored hashed. |
| Brute-forcing tokens | 256-bit random tokens; 2FA recovery codes hashed; verification/reset tokens single-use and expiring. |

No analytics, payment, publishing or domain-verification features are faked: routes or UI for those
capabilities arrive only when the real implementation does (later phases).

---

## 10. Deployment

- **Local development** uses an embedded PostgreSQL cluster (`npm run db:start`) and the local mail/storage
  adapters — no Docker required.
- **Containers**: `Dockerfile` builds a standalone Next.js runner image (`node:22-bookworm-slim`, non-root
  user, `/api/health` health check). `docker-compose.yml` defines `postgres`, a one-shot `migrate` job
  (Prisma migrate deploy + idempotent seed), `web` and `worker`, all with health checks and dependency
  ordering (`web` and `worker` start only after `postgres` is healthy and `migrate` completed).
- The health endpoint `GET /api/health` checks process liveness **and** database connectivity
  (`SELECT 1`) and returns `503` when the database is unreachable.

---

## 11. Extension points for later phases

- **New modules** add Prisma models (already migrated), Zod schemas, service functions under
  `src/lib/services`, route handlers under `src/app/api/...` wrapped in `api()`, and UI under
  `src/components/app` + `src/app/(app)/...` guarded by `requireOrgContext`.
- **Permissions** are already defined for every module (`website:*`, `page:*`, `domain:*`, `deployment:*`,
  `form:*`, `lead:*`, `cms:*`, `blog:*`, `analytics:read`, `experiment:*`, `ai:use`, `template:*`, …).
- **Adapters**: mail transport (`MAIL_TRANSPORT`), storage driver (`STORAGE_DRIVER`), job queue
  (`JOB_QUEUE_DRIVER`), OAuth providers, and future payment/AI providers are selected via environment
  variables and fail loudly when selected without configuration.
- **Billing**: `Plan` and `Subscription` rows already back plan-limit enforcement; Stripe integration will
  attach to these records and the existing `billing:read`/`billing:manage` permissions.
