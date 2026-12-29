# Environment variables

Weblance reads its configuration from environment variables (`.env` in development, injected by your
orchestrator in production). Copy `.env.example` to `.env` and fill in real values.

Server variables are validated lazily by `src/lib/env.ts` with Zod the first time a feature needs them, so
`next build` and pure unit tests never fail because of unrelated missing values — but any request that touches
an invalid feature fails loudly with `Invalid environment configuration - <details>`.

> **Never commit `.env`.** `.gitignore` and `.dockerignore` both exclude it. `.env.example` documents the
> shape only and contains placeholders.

---

## Core

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` or `production`. Production enables `Secure` cookies and stricter logging. |
| `APP_URL` | recommended | `http://localhost:3000` | Public origin of the application. Used for links in emails, OAuth redirect URIs, the **allowed Origin for mutating API requests**, and `Secure` cookie decisions. Must match the URL users open in the browser (e.g. `https://app.weblance.io`). |
| `PLATFORM_DOMAIN` | no | `weblance.app` | Root domain reserved for published sites and subdomains in later phases. |
| `DATABASE_URL` | **yes** | — | PostgreSQL connection string used by the app, Prisma CLI and worker. Example: `postgresql://postgres:postgres@127.0.0.1:55432/weblance_dev?schema=public`. |
| `TEST_DATABASE_URL` | tests only | `…:55433/weblance_test` | Database used by Vitest (`NODE_ENV=test`). An embedded PostgreSQL on port 55433 is booted fresh on every run. |
| `E2E_DATABASE_URL` | E2E only | `…:55434/weblance_e2e` | Database used by Playwright. Embedded PostgreSQL on port 55434, freshly migrated and seeded before the suite. |

### Secrets

| Variable | Required | Description |
| --- | --- | --- |
| `AUTH_SECRET` | **yes** | At least 32 characters. HMAC key for signed payloads: OAuth `state`, 2FA challenge tokens. Generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Rotating it invalidates in-flight OAuth/2FA challenges (users simply retry). |
| `APP_ENCRYPTION_KEY` | **yes** | Exactly 64 hex characters (32 bytes). AES-256-GCM key used to encrypt TOTP secrets at rest. Rotating it without re-encrypting existing secrets makes 2FA unusable for those users. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |

---

## Adapters

| Variable | Values | Default | Status in Phase 1 |
| --- | --- | --- | --- |
| `MAIL_TRANSPORT` | `local`, `smtp` | `local` | **`local` is implemented**: messages are persisted in `EmailMessage` and marked `SENT` (logged as `[mail:local] …`); E2E tests read tokens from this outbox. **`smtp` is not implemented yet** — selecting it makes `email.send` jobs fail loudly (never silently dropped). |
| `STORAGE_DRIVER` | `local`, `s3` | `local` | **`local` is implemented**: files are stored under `STORAGE_LOCAL_DIR`; avatars are served through the authenticated `/api/media/...` route. **`s3` is not implemented yet** — selecting it throws an explicit configuration error. |
| `STORAGE_LOCAL_DIR` | path | `storage` | Root directory for the local storage adapter, relative to the process working directory (Docker sets `/app/storage`; tests use `.data/test-storage` / `.data/e2e-storage`). |
| `JOB_QUEUE_DRIVER` | `database`, `redis` | `database` | **`database` is implemented**: durable `Job` table processed by `npm run worker` (or inline for local mail). `redis` is accepted by the schema as a forward-looking option but has no implementation yet — keep `database`. |

---

## Seeding (platform bootstrap)

Used by `npm run db:seed` (idempotent upserts; safe to run on every deploy — the `migrate` service in
`docker-compose.yml` does exactly that).

| Variable | Default | Description |
| --- | --- | --- |
| `SEED_ADMIN_EMAIL` | `admin@weblance.io` | Email of the platform administrator account. The account is created verified with `isPlatformAdmin=true`. |
| `SEED_ADMIN_PASSWORD` | _(empty)_ | Password for the seeded platform admin. **If empty, the admin account is skipped** (never seeded with a guessable password). Must satisfy the password policy. Change it after first login in any real deployment. |
| `SEED_ADMIN_NAME` | `Weblance Admin` | Display name of the seeded admin. |

The seed also upserts the plan catalogue (Free, Starter, Pro, Agency), template categories and platform
settings. It does **not** create an organization for the admin — platform admins belong to no tenant by
default and land on `/admin` after signing in.

---

## OAuth

| Variable | Default | Description |
| --- | --- | --- |
| `OAUTH_GOOGLE_CLIENT_ID` / `OAUTH_GOOGLE_CLIENT_SECRET` | _(empty)_ | Google OAuth 2.0 client. The button is only shown when both are set. Authorized redirect URI: `${APP_URL}/api/auth/oauth/google/callback`. |
| `OAUTH_MICROSOFT_CLIENT_ID` / `OAUTH_MICROSOFT_CLIENT_SECRET` | _(empty)_ | Microsoft Entra ID (Azure AD) app registration. Redirect URI: `${APP_URL}/api/auth/oauth/microsoft/callback`. |
| `OAUTH_MICROSOFT_TENANT` | `common` | Tenant segment used in Microsoft's authorize/token URLs (`common`, `organizations`, `consumers`, or a tenant id). |
| `OAUTH_ALLOW_MOCK` | `false` | Enables the built-in **mock OAuth provider** (`/api/auth/oauth/mock`) used by development and the E2E suite. **Must be `false` in production.** When `true`, a "Continue with mock provider" button appears and anyone can sign in as any email through the mock consent screen. |

---

## Reserved for later phases (not read by Phase 1 code)

These variables exist in `.env.example` so the shape of the configuration is documented early. They are
ignored until the corresponding module ships, and no feature pretends to work without them.

| Variable | Planned phase | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Billing | Stripe subscription checkout and webhooks. Phase 1 stores plans/subscriptions only; no payments are processed. |
| `AI_PROVIDER`, `AI_API_KEY` | AI features | Provider credentials for AI generation. Phase 1 has no AI generation UI or routes. |

---

## Runtime / platform variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | Port for `next start` (the standalone Docker server defaults to 3000). |
| `HOSTNAME` | `0.0.0.0` (Docker) | Bind address for the standalone server. |
| `NEXT_TELEMETRY_DISABLED` | `1` (Docker) | Disables Next.js anonymous telemetry in containers. |
| `POSTGRES_PASSWORD` | `postgres` | Only used by `docker-compose.yml` to initialise the bundled `postgres` service (compose interpolation; not read by the app). |
| `WEB_PORT` | `3000` | Host port mapped to the `web` container by `docker-compose.yml`. |

---

## Test-suite specific

The test runners override the relevant variables; you do not need to change your `.env` to run tests.

- **Vitest** (`vitest.config.ts`): `NODE_ENV=test`, `APP_URL=http://localhost:3000`,
  `DATABASE_URL=TEST_DATABASE_URL`, `MAIL_TRANSPORT=local`, `STORAGE_DRIVER=local`,
  `STORAGE_LOCAL_DIR=.data/test-storage`, `JOB_QUEUE_DRIVER=database`, `OAUTH_ALLOW_MOCK=true`, and the
  seeded admin credentials. `AUTH_SECRET` and `APP_ENCRYPTION_KEY` are read from `.env`.
- **Playwright** (`playwright.config.ts` + `tests/e2e/env.ts`): builds the app first (`npm run build`), then
  starts `next start -p 3100` with `NODE_ENV=production`, `APP_URL=http://localhost:3100`,
  `DATABASE_URL=E2E_DATABASE_URL`, `STORAGE_LOCAL_DIR=.data/e2e-storage`, `OAUTH_ALLOW_MOCK=true`, and empty
  Google/Microsoft credentials. Embedded PostgreSQL 55434 is booted, migrated and seeded by
  `tests/e2e/global-setup.ts`.

---

## Generating a production `.env`

```bash
# 64 hex chars for AES-256-GCM
node -e "console.log('APP_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
# 96 hex chars for HMAC signing
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
```

Production checklist:

- `APP_URL` is the public HTTPS origin; `NODE_ENV=production`; `OAUTH_ALLOW_MOCK=false`.
- `DATABASE_URL` points at a managed PostgreSQL 16 instance (or the compose `postgres` service with a
  strong `POSTGRES_PASSWORD`).
- `AUTH_SECRET` and `APP_ENCRYPTION_KEY` are unique, randomly generated and stored in a secret manager.
- `SEED_ADMIN_PASSWORD` is strong (or unset after the first seed), and the admin password is changed after
  first sign-in.
- `MAIL_TRANSPORT` / `STORAGE_DRIVER` are only switched away from `local` once the corresponding adapter
  is implemented; the app fails loudly rather than pretending to deliver.
