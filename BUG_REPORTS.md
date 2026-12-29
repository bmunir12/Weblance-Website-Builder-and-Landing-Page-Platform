# Bug Reports

Defects found while building and verifying Weblance **Phase 1**. Every entry records how the defect was
found, its root cause, the product fix and the regression tests that guard it.

**Severity scale**

| Level | Meaning |
| --- | --- |
| **Critical** | Data loss, cross-tenant data exposure, authentication bypass or complete outage. |
| **High** | A core Phase 1 journey is broken for real users (or the defect blocks a whole console/flow). |
| **Medium** | A feature works incorrectly in common conditions (wrong counts, broken layout on common devices). |
| **Low** | Cosmetic, wording, inconsistent presentation or developer-experience issues. |

**Status summary**

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| BUG-001 | High | Mail delivery (local transport) | Fixed & verified |
| BUG-002 | Medium | Invitations / plan limits | Fixed & verified |
| BUG-003 | High | Admin access (onboarding redirect) | Fixed & verified |
| BUG-004 | Medium | Admin overview metrics | Fixed & verified |
| BUG-005 | High | Auth form accessibility / automation | Fixed & verified |
| BUG-006 | Medium | Responsive pricing table | Fixed & verified |
| BUG-007 | Medium | Responsive activity feed | Fixed & verified |
| BUG-008 | Low | Admin Users status badge text | Fixed & verified |
| BUG-009 | High | Session revocation / login redirect loop | Fixed & verified |
| BUG-010 | Medium | Account deletion UI missing (documented, API only) | Fixed & verified |

No Critical or open defects remain in the Phase 1 scope.

---

## BUG-001 — Local mail transport left transactional emails undelivered

- **Severity:** High
- **Area:** `src/lib/mailer.ts`
- **Found by:** Integration tests for registration/reset/invitation flows (verification emails stayed
  `QUEUED` instead of `SENT`, so token extraction from the delivered email failed).
- **Symptom:** With `MAIL_TRANSPORT=local` (the default in development and tests), `sendTransactionalEmail`
  persisted the `EmailMessage`, enqueued an `email.send` job and drained the queue inline — but the job had no
  registered handler in the web process, so nothing was ever delivered.
- **Root cause:** The `email.send` handler was registered only by the worker entrypoint
  (`scripts/worker.ts` → `registerMailerJobHandlers()`). The web process drained the queue without registering
  the handler first.
- **Fix:** `sendTransactionalEmail` calls `registerMailerJobHandlers()` before `processJobsOnce` when running
  the local transport. Handler registration is idempotent.
- **Regression tests:** `tests/integration/auth.test.ts` (verification, reset, 2FA/changed-password emails),
  `tests/integration/invitations-workspaces.test.ts` (invitation + acceptance emails),
  `tests/integration/notifications-profile.test.ts` (notification email preferences). E2E flows recover every
  token from `EmailMessage` rows that must be `SENT`.

---

## BUG-002 — Pending invitations were not counted against the plan's member limit

- **Severity:** Medium
- **Area:** Invitations + plan limits (`src/lib/services/organization-service.ts`, `src/lib/plans.ts`)
- **Found by:** Design review of plan-limit enforcement and the invitation integration tests
  (`I-INVITE-03`).
- **Symptom:** On the Free plan (3 members), an Owner with 1 active member could send unlimited pending
  invitations because the limit check counted only `OrganizationMember` rows. Each invitee would then be
  unable to accept once the real limit was reached.
- **Root cause:** `assertWithinPlanLimit` for `members` ignored pending invitations.
- **Fix:** The member limit now counts active members **plus** pending, non-expired invitations, and excludes
  the same email address when re-inviting so resending/re-inviting does not double-count. The check runs
  inside the same transaction that creates the invitation, so concurrent requests cannot exceed the limit.
  Accepting an invitation re-checks the limit as well.
- **Regression tests:** `I-INVITE-03` ("enforces the plan member limit across active members and pending
  invitations"); invitation/acceptance integration cases; E2E `E-TEAM-01`.

---

## BUG-003 — Platform administrators without an organization were sent to tenant onboarding

- **Severity:** High
- **Area:** `src/lib/auth/current.ts` (`requireOrgContext`)
- **Found by:** Production smoke test: signing in as the seeded platform admin `admin@weblance.io` landed on
  `/onboarding` instead of the admin console.
- **Symptom:** After login the browser navigated to `/dashboard`; the dashboard layout called
  `requireOrgContext`, which redirects org-less users to `/onboarding`. Platform admins belong to no tenant by
  design (the seed does not create an organization for them), so they could never reach `/admin`.
- **Root cause:** `requireOrgContext` treated every user without an active organization as a tenant needing
  onboarding.
- **Fix:** When the user has no active organization **and** `isPlatformAdmin` is true, `requireOrgContext`
  redirects to `/admin`. Admins can still open `/onboarding` directly and create an organization if they want
  a tenant to test with.
- **Regression tests:** E2E `E-ADMIN-01` (seeded admin lands on `/admin`), `E-ADMIN-04` (admin sign-out →
  `/login?next=%2Fadmin`), and `tests/integration/admin.test.ts` ("lets a platform administrator without any
  organization use the admin API"). The E2E admin specs sign in and search/drive the admin console from a
  user with no organization.

---

## BUG-004 — Soft-deleted organizations inflated admin overview metrics

- **Severity:** Medium
- **Area:** `src/lib/services/admin-service.ts` (`getAdminOverview`)
- **Found by:** Integration test `I-ADMIN-03`: expected 1 workspace after an organization deletion, received 2.
- **Symptom:** After an owner deleted their organization (soft delete: `deletedAt` set; workspaces,
  websites and subscriptions remain for recovery/audit), the platform overview still counted the deleted
  organization's workspaces, websites and paid subscriptions, while the organization counts themselves were
  correct.
- **Root cause:** Workspace, website and paid-subscription aggregates did not filter on the parent
  organization's `deletedAt`, unlike the organization count queries.
- **Fix:** Workspaces, websites and paid subscriptions are now aggregated only through
  `organization: { deletedAt: null }`, consistent with the organization metrics and directories.
- **Regression tests:** `I-ADMIN-03` ("computes counts, sessions and billing figures from persisted records
  only"), `I-ADMIN-07` (live organizations exclude deleted tenants), and E2E `E-ADMIN-01` (overview labels
  render from persisted data).

---

## BUG-005 — Duplicate `id="password"` on the login form (broken label association)

- **Severity:** High (accessibility of the primary login form; blocked 10 E2E scenarios on first run)
- **Area:** `src/components/auth/login-form.tsx`, `src/components/ui/field.tsx`,
  `src/components/app/settings-profile-view.tsx`
- **Found by:** First Playwright run — ten tests failed with
  `strict mode violation: locator('#password') resolved to 2 elements`:
  a `<div id="password">` wrapper and the real `<input id="password">`.
- **Symptom:** The login form rendered two elements with `id="password"`. Clicking the "Password" label
  resolved to the wrapper `<div>` instead of the input; the `aria-invalid`/`aria-describedby` props and the
  label target were associated with the wrong element, and assistive technology/automation addressing
  `#password` was ambiguous.
- **Root cause:** `Field` clones its direct child to inject `id`, `aria-invalid` and `aria-describedby`. The
  login form's `Field` child was a layout `<div className="relative">` wrapping the input and the show/hide
  button, so the injected props landed on the wrapper while the `<input>` already carried `id="password"`.
  A code scan for other wrapper children found one more instance (profile email field).
- **Fix:**
  - `Field` no longer injects control props into DOM wrapper tags (`div`, `span`, `p`, `section`,
    `fieldset`); it only clones real control/component children that forward props.
  - The login form now uses the shared `PasswordInput` component (forwards id/aria/register props to the real
    `<input>`).
  - The profile email field passes its Verified/Unverified badge through the new `labelAction` prop instead of
    wrapping the input in a `<div>`.
- **Regression tests:** E2E `E-AUTH-01`, `E-AUTH-02`, `E-SESS-01`, `E-RESET-01`, `E-2FA-01`, `E-OAUTH-01/02`,
  `E-ADMIN-01`, `E-ADMIN-03`, `E-ADMIN-04`, `E-RESP-04` — all fill `#password` on the login form. The profile
  field is covered structurally (label points at a single `#profile-email` input).

---

## BUG-006 — Pricing comparison table caused page-level horizontal scrolling on small screens

- **Severity:** Medium
- **Area:** `src/app/(marketing)/pricing/page.tsx` (and table scroll wrappers generally)
- **Found by:** Playwright responsive suite `E-RESP-01` at 480×800 and 360×740:
  `document overflows horizontally (scrollWidth 668 > viewport 360/480)`.
- **Symptom:** The pricing comparison table (minimum width 720 px) sat in an `overflow-x-auto` wrapper and
  scrolled inside it, yet the **document** reported `scrollWidth` 668 at both widths — a page-level
  horizontal scrollbar in addition to the table's own scrollbar.
- **Root cause:** A Chrome layout quirk: overflow from a wide `<table>` inside a scroll container that is not
  itself positioned propagated into `documentElement.scrollWidth` (while `body.scrollWidth` stayed at the
  viewport width). Diagnosis in the browser showed the only overflowing elements were the table and its
  descendants (clipped by the wrapper), and that `position: relative`, `transform` or `contain: paint` on the
  wrapper stopped the leak while preserving internal scrolling.
- **Fix:** Added `relative` to every horizontal table scroll wrapper: pricing page, admin users, admin
  organizations, settings → security (sessions table), settings → notifications (preferences table) and the
  admin section nav.
- **Regression tests:** `E-RESP-01` (public pages at all five viewports), `E-RESP-03` (settings pages include
  the security/notifications tables), `E-RESP-04` (admin tables at all five viewports).

---

## BUG-007 — Activity feed overflowed horizontally at 360 px for long actor emails

- **Severity:** Medium
- **Area:** `src/components/app/activity-view.tsx`
- **Found by:** Playwright responsive suite `E-RESP-03`: `/activity at 360x740: document overflows
  horizontally (scrollWidth 371 > viewport 360)`. Offender reported:
  `<span class="text-subtle-foreground">` (286 px wide) extending to x=371.
- **Symptom:** Activity entries render the actor as `Name (email@example.test)`. The email token is longer
  than the available column width on a 360 px phone and has no break opportunity, so it pushed the page
  11 px wider than the viewport.
- **Root cause:** The metadata paragraph had no word-breaking rule for long unbroken tokens inside a
  `min-w-0` flex column.
- **Fix:** Added `break-words` (`overflow-wrap: break-word`) to the actor/target paragraph so long emails and
  identifiers wrap within the column.
- **Regression tests:** `E-RESP-03` — the Activity page is visited at 1440, 1024, 768, 480 and 360 px and
  must report no overflow.

---

## BUG-008 — Admin Users directory showed lowercase status text

- **Severity:** Low
- **Area:** `src/components/app/admin-users-view.tsx`
- **Found by:** E2E `E-ADMIN-03` (`expected "Suspended"`, received `"suspended"` in the row's text content).
- **Symptom:** The status badge rendered `active` / `suspended` in lowercase while neighbouring badges read
  "Verified", "Unverified", "Locked out" and every other status badge in the app is Title Case.
- **Root cause:** The badge text was produced with `user.status.toLowerCase()`.
- **Fix:** Render `Active` for `ACTIVE`, `Suspended` for `SUSPENDED`, and the raw value for any future status.
- **Regression tests:** E2E `E-ADMIN-03` now asserts the "Suspended" badge appears after suspension **and
  disappears** after reactivation (previously the negative assertion matched the lowercase text and was
  vacuous).

---

## BUG-009 — Revoked or invalid session cookie caused an infinite redirect loop between `/dashboard` and `/login`

- **Severity:** High
- **Area:** `src/middleware.ts`, `src/app/(auth)/forgot-password/page.tsx`
- **Found by:** E2E `E-ADMIN-03` (after suspension the target browser navigated to `/dashboard` and
  Playwright reported `page.goto: net::ERR_TOO_MANY_REDIRECTS at http://localhost:3100/dashboard`).
- **Symptom:** Any browser still holding a `weblance_session` cookie whose session had been invalidated
  server-side (platform-admin suspension, "sign out everywhere", password reset/change from another device,
  removed account) could not reach the login page. `/dashboard` redirected to `/login?next=%2Fdashboard`
  (server-side session validation failed), and the edge middleware bounced `/login` straight back to
  `/dashboard` because the cookie was still present — an endless loop, so the affected user saw a browser
  error instead of the login form or the "account suspended" message.
- **Root cause:** `src/middleware.ts` redirected `/login`, `/register` and `/forgot-password` to `/dashboard`
  based on **cookie presence alone**, while `/dashboard` validated the session properly (token hash, expiry,
  revocation, suspension). Cookie presence is not session validity: server-side revocation does not delete the
  client's cookie.
- **Fix:**
  - The middleware now only sends requests **without** a session cookie from protected prefixes to
    `/login?next=…`. It no longer redirects cookie-bearing requests away from guest pages.
  - `/login` and `/register` already validated the session server-side with `getOptionalSessionContext()` and
    redirected only for a genuinely valid session; `/forgot-password` now does the same.
  - With an invalid cookie, the login page renders normally with the stale cookie still in place; submitting
    credentials replaces it. The suspended-user login therefore shows the real suspension message, and a user
    with an expired/revoked session simply signs in again.
- **Regression tests:** E2E `E-ADMIN-03` (suspension revokes the live session, the target's next `/dashboard`
  visit lands on `/login` **without looping** and shows the login form, and the sign-in attempt shows "This
  account has been suspended. Please contact support."); E2E `E-SESS-01` (sign-out, `next` return path);
  E2E `E-SESS-02` (signed-in users visiting `/login` and `/register` are still sent to `/dashboard`, now via
  the server-side validation on those pages).

---

## BUG-010 — Account deletion was documented and implemented in the API but had no interface in Settings → Security

- **Severity:** Medium
- **Area:** `src/components/app/settings-security-view.tsx` (plus E2E coverage in `tests/e2e/auth.spec.ts`)
- **Found by:** A documentation-to-product traceability check while preparing the user guide. The README,
  `ARCHITECTURE.md`, FAQ, Privacy Policy and Terms all describe deleting an account from Settings → Security,
  and `DELETE /api/users/me` existed with password + typed `DELETE` confirmation and the shared-organization
  guard (covered by integration test `I-ACCOUNT-01`). The Security page, however, offered no control that
  called it.
- **Symptom:** A signed-in user had no way to delete their own account from the product. The documented
  self-service privacy control was unreachable, so deletion of a real account required an operator with
  database access. Documentation promised a feature the UI did not provide.
- **Root cause:** The Security view implemented password change, two-factor authentication, active sessions
  and login history, but the "Danger zone" card and confirmation dialog from the screen specification were
  never added. Integration tests exercised the route handler directly, and no E2E scenario navigated to the
  control, so the missing UI was not detected by the automated suites.
- **Fix:**
  - Added a destructive **Delete account** card below login history in `src/components/app/settings-security-view.tsx`
    (shown as the "Danger zone"), explaining exactly what is removed and when deletion is blocked.
  - Added a confirmation dialog (`Delete your account?`) that requires the current password (only for accounts
    that have a password — OAuth-only accounts can delete without one) and typing `DELETE` in capitals. The
    client validates both fields before sending anything, then calls `DELETE /api/users/me` with
    `{ password, confirmation }`.
  - On success the server revokes every session and removes the account; the UI shows a toast and returns to
    the public home page. Owners of an organization with other members still receive the server-side
    "transfer ownership or remove members first" error inside the dialog.
  - Added stable hooks for automation: `open-delete-account`, `delete-account-password`,
    `delete-account-confirmation`, `delete-account-submit`.
- **Regression tests:** New E2E scenario **Account deletion** in `tests/e2e/auth.spec.ts` (ID `E-ACCT-01`):
  registers, verifies and onboards a solo owner ("Dana Delete" / "Solo Studio"), opens Settings → Security,
  confirms that submitting empty fields and a lowercase `delete` are rejected client-side while the `User`
  row still exists, then types `DELETE` and confirms. It asserts the redirect to `/`, that the `User`,
  `Session` and solely-owned `Organization` rows are gone from the database, and that the deleted email can
  no longer sign in. Integration test `I-ACCOUNT-01` continues to cover the API guards (wrong password,
  missing confirmation, owner of a shared organization).

---

## Appendix — test-harness corrections (not product defects)

While bringing the E2E suite up, several mistakes in the test code itself were found and fixed. They are
listed here for transparency; none of them changed product behaviour.

| Area | Issue | Correction |
| --- | --- | --- |
| `tests/e2e/helpers.ts` `emailLink` | Built `?token=…` from scratch and dropped the `&next=…` parameter carried by invitation-driven verification emails. | Parse the full app-relative link from the stored email text/HTML (decoding `&amp;`) and assert a `token` parameter exists. |
| `tests/e2e/helpers.ts` `signOutViaUi` | On mobile viewports the hidden desktop sidebar and the open drawer both contain `sidebar-signout`, causing a strict-mode violation. | Target `[data-testid="sidebar-signout"]:visible`; open the drawer only when no visible control exists. |
| `tests/e2e/helpers.ts` `expectNoHorizontalOverflow` | Measured layout before webfonts finished loading. | Wait for `document.fonts.ready` before measuring. |
| `tests/e2e/auth.spec.ts` | Expected validation/2FA wording that differed from the product's actual (correct) messages; expected homepage text that the dashboard does not contain. | Assert the real messages ("Name is required.", "Email is required.", "Password must be at least 10 characters.", "That code is incorrect or has already been used. Try again.", "No websites yet"). |
| `tests/e2e/auth.spec.ts` `E-SESS-01` | Loop over protected routes ends on `/admin`, but the test assumed the browser was still on the `/team` redirect without navigating there. | Added `page.goto('/team')` before entering credentials. |
| `tests/e2e/admin.spec.ts` | Filled the audit search box without submitting the form; expected a metric label ("Total users") that does not exist; left a sign-out step unimplemented. | Submit search with Enter using the owner's real email; assert the actual metric labels; exercise `admin-signout` and the post-sign-out redirect. |
| `tests/e2e/team.spec.ts` | Assumed a "Cancel" button was immediately visible on the team page, and expected a workspace role in the header for an org member without workspace access. | Assert on the pending-invitation row and "1 pending" badge; after the role change, verify the Designer badge on the invitee's Team page and the activity entry instead. |
| Test typing/lint | Unused imports/variables and strict TypeScript issues in test files (`StoredEmailRow` index signature, literal union for status, `File` construction from bytes, `NODE_ENV` assignment). | Corrected typings; `npm run typecheck` and `npm run lint` now pass with 0 errors. |
| `scripts/lib/embedded-pg.ts` (test/dev database teardown on Windows) | Running the E2E suite twice in quick succession failed the second run's `initdb` with `pre-existing shared memory block is still in use`: `embedded-postgres`' Windows `stop()` only force-kills the postmaster tree (`taskkill /f /t`), which occasionally left an orphaned `postgres` child process holding the port and shared memory. | `stop()` now performs a graceful `pg_ctl stop -m fast -w` first (postmaster reaps its children), falls back to the library kill with a bounded wait, and `fresh` starts clean up any leftover cluster before wiping the data directory. `npm run db:stop` uses the same graceful path. Verified with two consecutive start/stop cycles on a throwaway cluster (stopped in <1 s, no leftover processes, port free) and by back-to-back full E2E runs. |
