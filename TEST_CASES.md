# Test Cases

Complete catalogue of automated checks in Weblance Phase 1 and the manual/acceptance checks that
complement them. Test IDs are stable for traceability into `BUG_REPORTS.md` and future regression runs.

- **Unit** (Vitest): 6 files, **57 cases** — pure functions, no database.
- **Integration** (Vitest + real PostgreSQL via real route handlers): 7 files, **72 cases**.
- **End-to-end** (Playwright, production build, real browser): 4 specs, **23 scenarios** covering 5 viewports.
- **Total automated cases:** **152** (129 Vitest + 23 Playwright). Latest results: see
  [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

Legend: **Status** — ✅ passed in the latest verified run; ⚠️ passed with a documented limitation.

---

## A. Unit tests

### U-CRYPTO — `tests/unit/crypto.test.ts` (7)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-CRYPTO-01 | Generates URL-safe random tokens with the requested entropy | Token length/alphabet match requested byte size; two tokens differ. |
| U-CRYPTO-02 | Computes the standard SHA-256 digest | Known-answer SHA-256 hex digest. |
| U-CRYPTO-03 | Compares strings in constant time without throwing on length mismatch | `safeEqual` true/false cases incl. different lengths. |
| U-CRYPTO-04 | Encrypts and decrypts secrets with AES-256-GCM | Round-trip of TOTP secrets; random IV per call. |
| U-CRYPTO-05 | Rejects tampered ciphertext, tags and formats | Ciphertext, auth tag and malformed payload tampering are rejected. |
| U-CRYPTO-06 | Signs payloads and verifies them until they expire | HMAC payload round-trip; expired payload rejected. |
| U-CRYPTO-07 | Rejects tampered or malformed signed payloads | Signature, payload and format tampering rejected. |

### U-PERM — `tests/unit/permissions.test.ts` (9)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-PERM-01 | Exposes the full permission list without duplicates | `PERMISSIONS` is unique and covers every module prefix. |
| U-PERM-02 | Grants the owner every permission | Owner superset of all roles. |
| U-PERM-03 | Reserves organization deletion and ownership transfer for the owner only | `org:delete`, `org:transfer_ownership` absent from Admin and below. |
| U-PERM-04 | Gives viewers read-only access | Viewer has only `*:read` permissions. |
| U-PERM-05 | Keeps every other role additive on top of viewer permissions | Each role ⊇ Viewer permissions. |
| U-PERM-06 | Applies role-specific write permissions correctly | Editor/Designer/Marketer/Admin writes match the matrix. |
| U-PERM-07 | Treats workspace roles consistently with the shared matrix | Workspace roles map to the same permission definitions. |
| U-PERM-08 | Maps organization roles to workspace roles without OWNER | Org→workspace role mapping (Owner/Admin→Admin). |
| U-PERM-09 | Returns a defensive copy from `permissionsForRole` | Mutating the returned array does not affect the matrix. |

### U-SLUG — `tests/unit/slug-utils.test.ts` (11)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-SLUG-01 | Produces lowercase, hyphenated ASCII slugs | `slugify` basic transformations. |
| U-SLUG-02 | Returns an empty string when nothing slug-worthy remains | Symbols-only input → empty. |
| U-SLUG-03 | Respects the max length and never ends with a hyphen | Truncation boundary. |
| U-SLUG-04 | Returns the base slug when it is free | `uniqueSlug` happy path. |
| U-SLUG-05 | Appends -2, -3 … until a free slug is found | Collision suffixing. |
| U-SLUG-06 | Uses the fallback when the base slug is empty | Empty base → fallback slug. |
| U-SLUG-07 | Exposes reserved page slugs | Reserved slug list integrity. |
| U-SLUG-08 | Normalizes emails, initials and HTML escaping | Utility helpers (`normalizeEmail`, `initials`, `escapeHtml`). |
| U-SLUG-09 | Formats bytes and currency for the UI | `formatBytes`, `formatCurrency`. |
| U-SLUG-10 | Truncates long text with an ellipsis and leaves short text alone | `truncate`. |
| U-SLUG-11 | Validates email-like strings and builds absolute URLs | `isEmailLike`, `absoluteUrl`. |

### U-STORAGE — `tests/unit/storage.test.ts` (7)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-STORAGE-01 | Accepts nested avatar keys | Valid keys pass validation. |
| U-STORAGE-02 | Rejects traversal, absolute paths, empty segments and unexpected characters | `..`, leading `/`, `//`, odd characters rejected. |
| U-STORAGE-03 | Detects supported image formats from magic bytes | PNG/JPEG/WebP/GIF sniffing. |
| U-STORAGE-04 | Never trusts file extensions: HTML/JS/SVG/text payloads are not images | Spoofed content rejected. |
| U-STORAGE-05 | Stores, reads and deletes objects under the storage root | Local adapter round-trip. |
| U-STORAGE-06 | Refuses to read or write outside the root through unsafe keys | Defence in depth at adapter level. |
| U-STORAGE-07 | Maps known extensions to content types | `contentTypeForKey`. |

### U-TOTP — `tests/unit/totp.test.ts` (8)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-TOTP-01 | Base32 encodes and decodes losslessly | RFC 4648 base32 round-trip. |
| U-TOTP-02 | Matches every RFC 4226 HOTP test vector (6 digits, counters 0–9) | Standards compliance. |
| U-TOTP-03 | Matches every RFC 6238 TOTP test vector (8 digits, SHA-1) | Standards compliance. |
| U-TOTP-04 | Generates a 6-digit code for the current time | `generateTotp` shape. |
| U-TOTP-05 | Verifies codes within a ±1 step window and rejects stale codes | Clock-skew tolerance and expiry. |
| U-TOTP-06 | Rejects malformed tokens | Non-numeric / wrong length rejected. |
| U-TOTP-07 | Creates 160-bit base32 secrets for authenticator apps | Secret length/alphabet. |
| U-TOTP-08 | Builds a standard `otpauth://` URI | Issuer, account, secret parameters. |

### U-VALID — `tests/unit/validation.test.ts` (15)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| U-VALID-01 | Normalizes emails and rejects invalid ones | Common email schema. |
| U-VALID-02 | Enforces the password policy | Length, cases, digit, symbol rules. |
| U-VALID-03 | Validates slugs | Slug schema. |
| U-VALID-04 | Coerces pagination query strings and clamps the limit | Page/limit defaults and max. |
| U-VALID-05 | Requires non-empty ids | Id schema. |
| U-VALID-06 | Accepts a valid registration and lowercases the email | Register schema normalisation. |
| U-VALID-07 | Rejects registration without accepting terms | Terms flag required. |
| U-VALID-08 | Defaults remember-me to false on login | Login schema default. |
| U-VALID-09 | Validates two-factor codes, challenges and disable payloads | 6-digit / recovery-code formats. |
| U-VALID-10 | Validates profile updates and account deletion confirmation | Name/timezone/theme, DELETE confirmation. |
| U-VALID-11 | Validates notification preference updates | Boolean in-app/email toggles. |
| U-VALID-12 | Validates organization creation and updates | Name/slug rules. |
| U-VALID-13 | Never allows OWNER to be assigned through invitations or role updates | Privilege-escalation guard at schema level. |
| U-VALID-14 | Validates workspace payloads and membership roles | Workspace schema. |
| U-VALID-15 | Requires an organization or workspace when switching context | Context switch schema. |

---

## B. Integration tests

Each case calls the real route handler(s) through `callRoute` against PostgreSQL, with real sessions,
cookies, mail outbox and audit logging.

### I-ADMIN — `tests/integration/admin.test.ts` (8)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-ADMIN-01 | Rejects anonymous callers with 401 and regular users with 403 on every admin endpoint | Every `/api/admin/*` route enforces platform-admin access. |
| I-ADMIN-02 | Lets a platform administrator without any organization use the admin API | Admin does not need a tenant. |
| I-ADMIN-03 | Computes counts, sessions and billing figures from persisted records only | Overview metrics; soft-deleted organizations excluded (BUG-004). |
| I-ADMIN-04 | Lists users with organizations, search, pagination and lock state, without private fields | Directory shape + no password hashes/secrets. |
| I-ADMIN-05 | Suspends a user, revokes every session immediately, blocks login and records an audit trail | Suspend side effects + `admin.user_suspended`. |
| I-ADMIN-06 | Reactivates a user, clears lockouts and restores sign-in, while protecting admins and self | Activate side effects; self/Admin protection. |
| I-ADMIN-07 | Lists live organizations with owner, plan and counts, supporting search and excluding deleted tenants | Organization directory. |
| I-ADMIN-08 | Filters the platform audit log by action and free text and enriches actor/organization names | Audit log query contract. |

### I-AUTH — `tests/integration/auth.test.ts` (13)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-AUTH-01 | Registers an unverified user, stores a bcrypt hash and queues a verification email | Registration, hashing (never plaintext), outbox email delivered by inline handler (BUG-001). |
| I-AUTH-02 | Rejects duplicate emails, invalid payloads and missing terms | 409 `EMAIL_IN_USE`, 422 validation. |
| I-AUTH-03 | Verifies the email, signs the new user in and routes them to onboarding | Single-use token, auto sign-in, redirect target. |
| I-AUTH-04 | Rejects an expired verification token | 400 `INVALID_TOKEN`. |
| I-AUTH-05 | Rejects wrong passwords, unknown accounts and unverified emails with the documented codes | 401 `INVALID_CREDENTIALS` (same message), 403 `EMAIL_NOT_VERIFIED`. |
| I-AUTH-06 | Signs in with email + password, applies the remember-me lifetime and records login history | 1-day vs 30-day cookie, `LoginHistory`. |
| I-AUTH-07 | Locks the account after five failed attempts and unlocks after the lockout expires | 423 `ACCOUNT_LOCKED`, `Retry-After`. |
| I-AUTH-08 | Rejects a suspended account with `ACCOUNT_SUSPENDED` | Suspension blocks login. |
| I-AUTH-09 | Logs out by revoking the session and clearing the cookie, and rejects expired sessions | Logout + expiry handling. |
| I-AUTH-10 | Rejects state-changing requests from a foreign origin | 403 `Cross-origin request blocked.`. |
| I-AUTH-11 | Completes the forgot/reset password flow, revokes old sessions and invalidates the token | Single-use reset token; all sessions revoked. |
| I-AUTH-12 | Changes the password, keeps the current session and revokes all others | Password change semantics. |
| I-AUTH-13 | Enables 2FA with a live TOTP code, returns single-use recovery codes and gates login behind a challenge | Setup, encrypted secret, recovery codes, `twoFactorRequired` + challenge token. |

### I-HEALTH — `tests/integration/health.test.ts` (1)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-HEALTH-01 | Reports ok with a reachable database and never caches the response | `GET /api/health` → 200 `{status:'ok', service:'weblance', checks:{database:'ok'}, latencyMs}` with `Cache-Control: no-store`. |

### I-INVITE — `tests/integration/invitations-workspaces.test.ts` (11)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-INVITE-01 | Creates an invitation, emails a single-use hashed token and lists it as pending | Token hashed at rest, outbox email, list shape. |
| I-INVITE-02 | Enforces invite permissions, admin-invite restrictions, duplicates and payload validation | Only Owner/Admin invite; only Owner grants Admin; duplicates conflict. |
| I-INVITE-03 | Enforces the plan member limit across active members and pending invitations | Pending invitations count toward Free limit (3); re-inviting same email excluded (BUG-002). |
| I-INVITE-04 | Previews publicly, accepts only with the invited email, assigns roles and notifies the inviter | Preview + email match + welcome email + inviter notification. |
| I-INVITE-05 | Cancels, expires and rejects tampered invitation tokens | Cancel, expiry, tampered token rejection. |
| I-INVITE-06 | Supports workspace-scoped invitations with a dedicated workspace role | Workspace invitation carries workspace role. |
| I-WS-01 | Creates workspaces with unique slugs, enforces plan limits and requires `workspace:create` | Free = 1 workspace; Owner/Admin only. |
| I-WS-02 | Returns workspace details with effective roles, permissions and explicit members only where access allows | Visibility: implicit Admin for org admins, explicit members only otherwise. |
| I-WS-03 | Updates workspace name and description with validation and permission checks | Update permissions. |
| I-WS-04 | Grants, changes and revokes workspace access for existing organization members only | Workspace memberships limited to org members. |
| I-WS-05 | Deletes workspaces with typed confirmation, never the last one and never one that still has websites | Typed confirmation + invariants. |

### I-PROFILE — `tests/integration/notifications-profile.test.ts` (12)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-PROFILE-01 | Returns the sanitized current user and requires authentication | `GET /api/users/me` shape, 401 anonymous. |
| I-PROFILE-02 | Updates name, timezone and theme with partial patches and validation | `PATCH /api/users/me`. |
| I-AVATAR-01 | Stores a sniffed PNG and serves it through the authenticated media route | Upload → `/api/media/avatars/...` with auth, `nosniff`, private cache; unauthenticated rejected. |
| I-AVATAR-02 | Rejects missing, empty, oversized and spoofed uploads without storing anything | 2 MB limit, magic-byte sniffing. |
| I-NOTIF-01 | Lists, paginates, marks read/unread, marks all read and deletes only the caller’s notifications | Tenant/user scoping of notifications. |
| I-NOTIF-02 | Returns default preferences, persists overrides and applies them to new notifications and emails | Category defaults + override effect on delivery. |
| I-SESSION-01 | Lists active sessions with the current one flagged and revokes a single other session | Session management. |
| I-SESSION-02 | Revokes all other sessions at once while keeping the current one alive | `revoke-others`. |
| I-SESSION-03 | Records successful and failed login attempts in the user’s own login history | Login history scoping. |
| I-ACCOUNT-01 | Requires the correct password and the DELETE confirmation, and blocks owners of shared organizations | Account deletion guards. |
| I-ACCOUNT-02 | Deletes a sole-member owner with their organizations, clears the cookie and frees the email for re-registration | Soft delete + cleanup + email reuse. |
| I-ACCOUNT-03 | Lets a non-owner member delete their account without touching the organization, and OAuth-only users need no password | Membership removal without org impact. |

### I-OAUTH — `tests/integration/oauth.test.ts` (11)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-OAUTH-01 | Redirects to the mock provider with PKCE + state and sets a short-lived HttpOnly state cookie | 302, `code_challenge` S256, signed state cookie. |
| I-OAUTH-02 | Redirects to the login page with `oauth_not_configured` for unconfigured or unknown providers | No fake provider. |
| I-OAUTH-03 | Renders the identity form only for its registered client and redirect URI | Mock authorize GET contract. |
| I-OAUTH-04 | Redirects back to the callback with a signed code and validates the submitted identity | Mock authorize POST. |
| I-OAUTH-05 | Token endpoint answers with OAuth-style errors and never issues tokens | Invalid/mismatched codes rejected. |
| I-OAUTH-06 | Creates a verified, passwordless account on first sign-in, starts a session and routes to onboarding | New OAuth user. |
| I-OAUTH-07 | Signs in an existing OAuth user without duplicating accounts and routes to dashboard once they have an organization | Returning OAuth user. |
| I-OAUTH-08 | Links by verified email to existing password accounts, verifying unverified ones and preserving credentials | Account linking. |
| I-OAUTH-09 | Refuses suspended accounts, both when linking by email and when already linked | Suspension enforced for OAuth. |
| I-OAUTH-10 | Rejects missing, malformed and mismatched state before touching the provider | CSRF protection + PKCE state binding. |
| I-OAUTH-11 | Maps provider errors, missing codes, tampered codes and disabled providers to login error codes | Error mapping. |

### I-ORG — `tests/integration/organizations.test.ts` (16)

| ID | Case | Verified behaviour |
| --- | --- | --- |
| I-ORG-01 | Creates the organization, first workspace, FREE subscription and makes it the active context | Onboarding side effects. |
| I-ORG-02 | Generates unique slugs for organizations with the same name and switches context for repeat founders | Slug uniquing + context switch. |
| I-ORG-03 | Validates input, requires authentication and blocks cross-origin writes | 422/401/403. |
| I-ORG-04 | Returns details with role, permissions and live counts for members only | Org detail + non-member 404. |
| I-ORG-05 | Lets owners and administrators rename the organization and change its slug, enforcing role and uniqueness rules | Update permissions. |
| I-ORG-06 | Restricts deletion to the owner with an exact typed-name confirmation and hides the organization afterwards | Typed-name confirm, soft delete → 404. |
| I-ORG-07 | Lists members with public fields only and lets admins change non-admin roles | Member directory + role rules. |
| I-ORG-08 | Removes members along with their workspace access and revokes visibility immediately | Removal cascade. |
| I-ORG-09 | Transfers ownership atomically and moves owner-only powers to the new owner | Ownership transfer. |
| I-ORG-10 | Lets non-owner members leave, blocks the owner, and re-validates the active context | Leave semantics. |
| I-ORG-11 | Validates membership on every switch and sets the active organization/workspace on the session | Context switch authorisation. |
| I-ORG-12 | Returns the paginated, tenant-scoped audit activity feed | Activity feed. |
| I-ORG-13 | Reports the real plan, subscription and usage counters computed from the database | Billing overview from real data. |
| I-ORG-14 | Builds a zero-filled dashboard from real data and scopes workspace visibility by role | Dashboard + workspace visibility. |
| I-ORG-15 | Returns 404 (never 403 or data) for every organization-scoped endpoint when called by an outsider | Cross-tenant isolation across endpoints. |
| I-ORG-16 | Rejects members without the required permission with 403 and leaks nothing about other tenants | Permission enforcement + non-disclosure. |

---

## C. End-to-end scenarios (Playwright, production build)

All E2E tests run against `next start` on port 3100 with a freshly migrated and seeded database.
Every page visited in the responsive spec is also checked for zero horizontal overflow.

### E-AUTH — Registration, verification, onboarding (`tests/e2e/auth.spec.ts`)

| ID | Scenario | Steps & expected result |
| --- | --- | --- |
| E-AUTH-01 | New visitor registers, verifies email, creates an organization and reaches the dashboard | `/register` empty submit shows local validation ("Name is required.", "Email is required.", password length) and stays on page. Register succeeds and shows the email-sent state. Unverified login is blocked with "Please verify your email address before signing in."; resend shows the new-link confirmation. Opening the newest verification link in a clean browser context verifies and signs in → `/onboarding`. Creating "Lovelace Labs" / "Marketing" lands on `/dashboard` with "Welcome back, Ada", "No websites yet", org/workspace switcher texts, all tenant nav items, and **no** admin nav. Replaying the verification link in a fresh context shows the invalid-link state. |
| E-AUTH-02 | Login is not granted to unverified accounts, and registration rejects duplicate emails | Second registration with the same email shows the 409 message; sign-in attempt remains blocked. |
| E-SESS-01 | Protected routes redirect to login with `next`; sign-in returns to the requested page; sign-out ends the session | After registering and signing out, `/dashboard`, `/team`, `/activity`, `/notifications`, `/settings/profile`, `/admin` each redirect to `/login?next=<encoded>`; requesting `/team`, wrong credentials show "Incorrect email or password." and stay on `/login?next=%2Fteam`; unknown account shows the same message; correct credentials land on `/team`; "Keep me signed in" yields a `HttpOnly`, `SameSite=Lax` `weblance_session` cookie with a ~30-day lifetime; signing out clears the cookie and `/dashboard` redirects to login again. |
| E-SESS-02 | A signed-in user visiting login or register is sent to the app | `/login` and `/register` redirect to `/dashboard`. |
| E-RESET-01 | Password reset through the emailed link; old password and used links stop working | Forgot-password sends a single-use link (generic "If an account exists…" response). Mismatched passwords show a validation error. Reset succeeds and the "continue" link goes to `/login?email=…`; old password fails, new password signs in; replaying the link shows the invalid state; a reset link without token shows invalid immediately. |
| E-2FA-01 | Enable 2FA with an authenticator app, then sign in with a TOTP code and a recovery code | Settings → Security → enable: QR image and manual secret shown; wrong setup code rejected; valid TOTP enables 2FA and reveals 10 recovery codes (`XXXX-XXXX`), acknowledged via "I've saved my codes"; enabled state shows "Your account is protected with two-factor authentication." and "10 unused recovery codes remaining." Password login now shows the 2FA step; wrong code shows "That code is incorrect or has already been used. Try again." and stays on the step; valid TOTP completes login; after sign-out, a recovery code signs in while the remaining count drops. Active sessions panel lists current and other sessions. |
| E-OAUTH-01 | Mock OAuth sign-up and sign-in create a verified passwordless account | Clicking the mock provider button → consent form ("Sign in to continue to Weblance") → continue as a new email → lands on `/onboarding`; skipping onboarding (creating org) reaches `/dashboard`; sign-out; signing in again via the same provider lands on `/dashboard` with no duplicate account. |
| E-OAUTH-02 | A protected route requested before OAuth sign-in is restored afterwards | Visiting `/team` signed out → redirected to login with `next`; completing mock OAuth returns to `/team`, not the default page. |
| E-ACCT-01 | A solo owner deletes their account from Settings → Security after password and `DELETE` confirmation | New owner "Dana Delete" onboards "Solo Studio" and opens Settings → Security. Clicking "Delete account" opens "Delete your account?"; submitting empty fields shows "Enter your account password." and "Type DELETE in capital letters to confirm." with no data change. A lowercase `delete` is rejected client-side and the `User` row still exists. Typing `DELETE` deletes the account, redirects to `/`, shows the public page with a Sign in link, and the database has zero `User` rows for the email, zero sessions and no live "Solo Studio" organization. Signing in again with the deleted credentials shows the generic "Incorrect email or password." error. |

### E-TEAM — Invitations, roles, activity, organization settings (`tests/e2e/team.spec.ts`)

| ID | Scenario | Steps & expected result |
| --- | --- | --- |
| E-TEAM-01 | Owner invites a teammate who signs up through the link, then changes their role and removes them | Owner (onboarding "Nimbus Studio") invites `teammate…` as Editor from `/team`; pending row appears with role badge and "1 pending" badge. In a clean context the invitee opens the email link → invitation preview shows organization, inviter and role → "Create an account" goes to `/register?next=…` → registers, verifies email, and is returned to **`/accept-invitation?token=…`** (the `next` survives the email round-trip) → accepts and lands on the dashboard. The invitee (Editor) sees the team page read-only (no invite form, no role selects). The owner changes the role to Designer; the invitee's next visit to `/team` shows the Designer badge and still no controls; the activity log for both shows "Member role changed". The owner removes the invitee; the removed user's next visit to a tenant page redirects to `/onboarding`. Audit rows record invitation/member events. |
| E-TEAM-02 | Owner cancels a pending invitation, renames the organization, and both appear in the activity log | Inviting a second address, then cancelling via the "Cancel this invitation?" dialog removes the pending row ("0 pending") and the emailed link becomes unusable (dead-invitation page). Renaming the organization in `/settings/organization` updates the sidebar; "Organization updated." toast; activity feed shows "Organization updated". Sign-out ends the session. |

### E-ADMIN — Platform administration (`tests/e2e/admin.spec.ts`)

| ID | Scenario | Steps & expected result |
| --- | --- | --- |
| E-ADMIN-01 | Seeded platform admin lands on `/admin` after sign-in (not tenant onboarding) | Sign in with `admin@weblance.io` → final URL `/admin`; overview shows real persisted metric labels (Active sessions, Organizations, Websites, Paid subscriptions, Monthly recurring revenue); admin nav items visible. |
| E-ADMIN-02 | Admin console is invisible to tenant users; admin routes return 404 | A freshly onboarded tenant has no `nav-admin`; `/admin` and `/admin/users` render the 404 page (HTTP 404). |
| E-ADMIN-03 | Admin suspends and reactivates a user; live session is revoked and sign-in blocked | Tenant "Sam Suspect" onboarded on a second browser context. Admin signs in, searches in Users, opens the Suspend confirmation ("Suspend Sam Suspect?" → "Suspend user"), sees "User suspended and signed out of all sessions." and a **Suspended** badge + Activate button; DB shows `SUSPENDED` and zero active sessions. The target's original browser still holds its session cookie, but `/dashboard` is refused by the server-side session check and lands on `/login` (no redirect loop, login form visible); a login attempt shows "This account has been suspended. Please contact support." and the admin audit view lists "User suspended" with both emails. Reactivating via "Reactivate Sam Suspect?" → "Activate user" shows "User reactivated.", Suspended badge disappears, DB `ACTIVE` with both audit actions; the target can sign in and lands on `/dashboard` ("Welcome back, Sam"). Self and platform-admin rows show "Protected" instead of action buttons. |
| E-ADMIN-04 | Admin directories search organizations and audit logs; admin console signs out cleanly | Tenant "Zephyr Robotics" created (explicit owner email). Admin signs in → `/admin`. Organization directory search finds the org by name and shows owner/plan/members. Audit log full-text search by the creator's email lists "Organization created" for the org with actor name and excludes unrelated actions; clearing search + filtering by `organization.created` shows only that action. Admin sign-out returns to `/login` and `/admin` afterwards redirects to `/login?next=%2Fadmin`. |

### E-RESP — Responsive layout (`tests/e2e/responsive.spec.ts`)

| ID | Scenario | Steps & expected result |
| --- | --- | --- |
| E-RESP-01 | Public pages fit every viewport without horizontal scrolling | At 1440×900, 1024×768, 768×1024, 480×800 and 360×740: `/`, `/pricing`, `/features`, `/login`, `/register` each render an `h1` and report `scrollWidth <= innerWidth` for `<html>` and `<body>` after webfonts load. |
| E-RESP-02 | Marketing navigation collapses into a working drawer on small screens | At 360 px the desktop "Main" nav is hidden; "Open navigation menu" opens a dialog with heading "Menu" and links Features, Pricing, About, FAQ, Get started free, Sign in; no overflow with the drawer open; clicking Pricing navigates to `/pricing`, closes the drawer and shows the pricing heading. |
| E-RESP-03 | Authenticated tenant pages fit every viewport; the app drawer navigates on mobile | A new organization visits `/dashboard`, `/team`, `/activity`, `/notifications`, `/settings/profile`, `/settings/security`, `/settings/organization`, `/settings/workspaces`, `/settings/billing` at all five viewports with no horizontal overflow. At 360 px the desktop sidebar is hidden; the menu button opens the drawer showing org switcher ("Viewport Studio"), nav links, and sign-out without overflow; navigating to Team closes the drawer and loads the page; the account menu opens without overflow. |
| E-RESP-04 | Admin console fits every viewport | `/admin`, `/admin/users`, `/admin/organizations`, `/admin/audit-logs` at all five viewports: root visible, no horizontal overflow, sign-out control visible. |

---

## D. Acceptance checks outside the automated suites

These are verified manually or documented as limitations; they are **not** claimed as automated passes.

| ID | Check | Result in Phase 1 verification |
| --- | --- | --- |
| M-01 | Brand & visual review (exact name "Weblance", Midnight Pulse palette, Inter/Manrope/JetBrains Mono, light default + dark toggle, radii/spacing) | Verified through the shared design tokens/components and rendered pages during E2E runs; no separate pixel-diff suite. |
| M-02 | Real Google / Microsoft OAuth consent screens | ⚠️ Not exercised — requires real provider credentials. The OAuth authorization-code + PKCE + state flow is verified end-to-end through the mock provider, which implements the same contract; Google/Microsoft configuration follows the same code path. |
| M-03 | Real SMTP delivery | ⚠️ Not available in Phase 1 — `MAIL_TRANSPORT=smtp` fails loudly by design. Emails are verified through the persisted outbox and local transport. |
| M-04 | Real S3-compatible storage | ⚠️ Not available in Phase 1 — `STORAGE_DRIVER=s3` fails loudly by design. Uploads/serving are verified against the local adapter. |
| M-05 | Docker image build & `docker compose up` health checks | ⚠️ Not executed in the verification environment (no Docker daemon available). Dockerfile/compose are provided; health probe logic is verified via I-HEALTH-01. |
| M-06 | Screen-reader pass (NVDA/VoiceOver) | Not performed with dedicated assistive technology. Accessibility is enforced structurally (Radix primitives, labelled fields, `aria-invalid`/`aria-describedby`, focus rings, dialog titles); the duplicate-`id` defect that broke label association was fixed and is covered by E2E (BUG-005). |
| M-07 | Cross-browser (Firefox/Safari) | Not run. Playwright executes against installed Google Chrome only in this environment. |
| M-08 | Email client rendering | Not run against external clients (Gmail/Outlook). Templates carry HTML + plain-text alternatives and escaped URLs; links are validated by integration and E2E tests. |
| M-09 | High-volume/load and penetration testing | Out of scope for Phase 1; rate limiting, lockout, origin checks and tenant-isolation tests provide baseline coverage. |
| M-10 | No fake analytics / payments / publishing / domain verification | Verified by inspection: no such routes or UI exist; schema and permissions are reserved only. |
