# React migration plan

## Goal

Build a new React frontend for MoneySaver alongside the existing Blazor SPA. The new interface may use a different design and libraries; the goal is to preserve the agreed user capabilities, not the existing visual layout. Keep the existing Identity and Data APIs unless a separately approved change is needed.

## Working agreement

- Update this document after each step with its status, concrete result, decisions, notes, verification, and any remaining issues.
- Record deviations from the agreed scope before implementing them.
- Do not mark a step complete while its acceptance criteria or verification are outstanding.
- Keep the Blazor application available until the React release is accepted and a rollback path exists.
- Make ordinary implementation decisions autonomously. Record additional backend issues and follow-up work for later instead of expanding the migration into backend fixes.

## Page redesign specifications

Manual-review requests, page-by-page acceptance criteria, implementation order, and results are tracked in `REACT_PAGE_SPECIFICATIONS.md`. The Transactions, Budgets, Budget details and Reports frontend redesigns await manual review; exact report date filtering requires backend work, and Categories remains planned.

## Agreed first-release scope

| Area | Scope |
|---|---|
| Accounts | Registration, login, logout, protected pages, and clear handling of invalid or expired sessions. |
| Dashboard | Recent transactions, active-budget status, and top spending categories. Recent transactions must remain visible without an active budget. |
| Transactions | Paginated listing, existing search behavior, creation, editing, confirmed deletion, and multi-transaction entry with per-entry results. |
| Categories | Parent/child hierarchy, creation, and editing, with parent context displayed where appropriate. |
| Budgets | Browse, create, edit, set in use, and manage category limits; display spent, remaining, and progress. |
| Budget reuse | Copy items from the active budget into an empty budget, with visible partial failures. |
| Reports | Spending by category, spending over time, and category trends, with date and category filters. |
| Common experience | Responsive layout, accessible forms and dialogs, and clear loading, empty, error, and success states. |

Category deletion, advanced transaction filtering/sorting, and other new financial features are not included by default. Category deletion needs a separate decision and review of its effects on related data.

## Step 1: Product baseline and scope

**Status:** Complete for initial scope; detailed API contracts and design remain to be verified during later steps.

**Result:** Reviewed the current Blazor workflows and relevant backend services. Agreed to redesign all current core workflows, retain multi-transaction entry, show recent transactions without an active budget, and build React alongside Blazor. Refined the user journeys and acceptance criteria below; API behavior still requires runtime verification.

**Decisions:**

- Use a clean, modern, responsive finance-dashboard direction; do not copy the existing interface.
- Preserve functional behavior where agreed, rather than preserve every current screen or route.
- Keep the Identity and Data APIs as the initial integration targets.
- Allow up to 10 transactions in a multi-entry submission.
- Require users to sign in again when switching to React; do not depend on carrying over Blazor sessions.
- If existing API responses prevent reliable write outcomes, identify targeted backend fixes and propose them for approval before implementation.

**Notes and findings:**

- Multi-transaction entry currently sends separate create requests; it is not an atomic batch. Handle success and failure per entry, including uncertain outcomes, without blindly retrying writes.
- The current dashboard fetches recent transactions only when there is an active budget. The React version will deliberately improve this.
- Category deletion is shown in Blazor, but its UI handler is empty. The backend endpoint exists; safe behavior for related transactions, budget items, and child categories is not yet established.
- Existing transaction search matches text in notes or an exact category name; broader filtering or search requires further backend assessment.
- Budget types are weekly, monthly, yearly, and custom. The backend checks for duplicate categories within a budget.
- The existing SPA stores JWTs in browser local storage. A move to HttpOnly cookies requires a separate authentication/security decision and potentially backend changes.
- Amount precision, date/time boundaries, currency formatting, validation rules, and error responses need contract-level verification. Some transaction service error paths return null or an empty result, so frontend handling alone may not identify every failure.
- Design details, component and chart libraries, exact React project location, and the need for old-route redirects remain open.

**Evidence:** `MoneySaver.SPA\Pages`, `MoneySaver.SPA\Components`, `MoneySaver.SPA\Services`, `MoneySaver.Api\MoneySaver.Api\Controllers`, and `MoneySaver.Api\MoneySaver.Api.Services\Implementation`.

**Verification:** Source review and user confirmation of scope, direction, batch size, session transition, and backend-change approach; no runtime comparison or end-to-end testing has been performed.

### User journeys and acceptance criteria

These are product targets, not claims that the current APIs already guarantee every outcome. Keep visual design and component selection open.

**Account and session**

1. A new user registers with an email, password, and confirmation; errors remain visible, and a successful registration directs the user toward login.
2. A user signs in and reaches the application; invalid credentials or an inactive account do not create an authenticated session.
3. An unauthenticated user attempting a private page is directed to login. Logout clears the React session; an expired or rejected session prompts the user to sign in again.

Acceptance: validation and server errors are clear; failed requests do not look successful; registration, login, logout, protected navigation, and session expiry are verified against Identity.

**Categories**

1. A user sees existing parent categories and their children, creates a parent or a child, and edits an existing category.
2. When choosing a category elsewhere, the user can distinguish a child from similarly named entries by seeing its parent context.

Acceptance: successful changes are reflected in category selection; rejected names and other API errors are displayed. Category deletion is outside this release.

**Transactions**

1. A user browses paginated transactions and searches using the currently supported API behavior.
2. A user adds up to 10 entries in one workflow, each with a date, category, amount, and optional note.
3. A user edits an existing transaction or confirms its deletion and sees the updated list.

Acceptance: form errors do not discard entered data; each batch entry shows confirmed success, confirmed failure, or an uncertain outcome. Successful entries are not silently submitted again after partial failure. Confirmed deletions update the list, while failed or uncertain requests are not presented as confirmed success. If no categories exist, guide the user to create one.

**Budgets**

1. A user browses budgets, creates or edits a budget with name, type, dates, and in-use status, and opens its details.
2. A user adds, edits, or removes category limits and sees each category's limit, spending, remaining amount, and progress, as well as totals.
3. For an empty budget, a user can copy category limits from the active budget when available.

Acceptance: the UI reflects the API's actual active-budget and date behavior; duplicate-category and other validation errors are visible. A copy reports individual successes, failures, and uncertain outcomes without resubmitting confirmed items. No-active-budget and no-category states offer clear next steps. Confirmation behavior for removing a budget item remains a design decision.

**Dashboard**

1. A signed-in user sees recent transactions independently of whether a budget exists.
2. When an active budget exists, the user sees its status and relevant spending categories; otherwise, the budget area explains what is missing and offers a path to budgets.

Acceptance: transaction and budget sections have independent loading, empty, and error states; a failure in one section does not hide an unrelated successful section. Avoid presenting a failed request as an empty result.

**Reports**

1. A user selects a date range and categories, then views spending by category, spending over time, and trends per category.
2. A user changes filters and can distinguish empty data from a failed request.

Acceptance: chart labels and values correspond to the API response and selected filters; invalid ranges are explained, and charts include an accessible textual or tabular alternative. Exact date-boundary semantics and filter defaults must be verified before implementation.

**Cross-cutting**

Acceptance: primary workflows are usable on desktop and mobile, with labeled controls, keyboard-operable navigation and dialogs, visible focus, and understandable feedback. Preserve entered values on recoverable errors, and avoid logging credentials or financial payloads unnecessarily.

### Open questions and implementation risks

- Verify API response codes and bodies for create, update, and delete failures; some transaction service paths return null, an empty result, or swallow errors. Propose targeted backend fixes if reliable confirmation cannot otherwise be achieved.
- Verify amount sign and precision, currency settings, timezone and inclusive date boundaries, report defaults, active-budget rules, and validation against real API behavior before specifying stricter UI rules.
- Decide the visual identity, exact React project location, libraries, navigation and old-route redirects during foundation/design work.
- Decide how to reconcile uncertain write outcomes and safely resume partial multi-entry or budget-copy operations without duplicating data.
- The current implementation sends separate requests for multi-entry and budget-item copying. Neither is assumed atomic.

## Step 2: React foundation

**Status:** Implemented; responsive and accessibility review still needed.

**Planned work:** Create a separate React + TypeScript application alongside Blazor; select libraries; establish routing, responsive layout, styling, API configuration, linting, and test tooling. Decide the exact project location and design direction details.

**Acceptance:** React runs independently; configuration and build are documented; navigation and basic responsive layout work; Blazor remains unaffected.

**Result:** Created `MoneySaver.SPA\react` alongside Blazor with routing, navigation, responsive styling, API proxy, container configuration, and documentation.

**Decisions and notes:** React, TypeScript, Vite, React Router, TanStack Query, Recharts, and custom CSS; no new component library. Development uses a Vite proxy to the existing same-origin routes. React is a subdirectory of the SPA repository and has its own dependencies and build. A root `.dockerignore` excludes React from the existing Blazor Docker build context.

**Verification and remaining issues:** React build and lint pass; the Blazor project also builds after restoring its missing browser runtime pack (six existing warnings). Vite deep-link routing and both API proxy routes responded. Automated desktop and mobile Chromium-emulated checks found no page-level horizontal overflow on the primary pages in their tested states. Manual responsive review remains; Vite reports a large JavaScript chunk.

## Step 3: Authentication

**Status:** Implemented and exercised against disposable Identity; activation workflow and wider release review remain.

**Planned work:** Integrate the existing Identity API, registration, login, logout, session handling, and protected routes. Decide whether existing Blazor sessions need to carry over and verify the token contract.

**Acceptance:** Authentication and logout work against Identity; private routes are protected; invalid or expired sessions and API authorization failures receive clear handling.

**Result:** Added registration, login, logout, protected navigation, expiry checks, and 401 handling.

**Decisions and notes:** A separate React token is kept in session storage, requiring a new login and ending the session when the browser tab closes. It remains accessible to JavaScript; HttpOnly-cookie authentication is not implemented. Cached data is cleared on logout and before a new login.

**Verification and remaining issues:** Automated tests cover protected-route redirection, password confirmation, token expiry, and 401 handling. Mocked browser journeys cover registration, login, and logout on desktop and mobile. With freshly built services and disposable databases, registration now reaches the login form through its in-app link; inactive account rejection, login with a manually activated test account, and logout work. A real API 401 clears the session and the login screen explains why sign-in is needed. A component test also covers locally expired tokens. The account was activated directly in the isolated database, not through an application activation workflow.

## Step 4: API layer and categories

**Status:** Implemented; live contract verification pending.

**Planned work:** Verify API contracts, define TypeScript types and shared HTTP/error handling, then implement category hierarchy, creation, and editing.

**Acceptance:** Category workflows use the existing API, display parent context, and surface validation and request failures. Contract behavior is verified against the backend.

**Result:** Added typed API methods, shared HTTP error handling, category creation/editing, and parent-context labels.

**Decisions and notes:** API responses are based on current source contracts, not generated types. Network failures and server errors on writes are surfaced as potentially uncertain. Category deletion remains out of scope.

**Verification and remaining issues:** Tests cover category labels, authorization headers, and malformed transaction-page responses. Mocked browser journeys cover creation of a child category. Real category creation, editing and selection were exercised with a disposable test account. Full contract and error coverage remain unverified.

## Step 5: Transactions

**Status:** Partially implemented; API failure handling fixed in source, but deployment and remaining acceptance checks are pending.

**Planned work:** Implement paginated listing, existing search, create/edit/delete, and multiple-entry creation. Handle each write result independently.

**Acceptance:** Users can complete transaction workflows, see per-entry success or failure, and confirm deletion. Uncertain write outcomes are not blindly retried.

**Result:** Added paging, existing search, transaction editing, confirmed-delete prompt, and entry of up to 10 transactions. Batch entries retain individual success, failure, or uncertain states; writes are not automatically retried.

**Decisions and notes:** A null create/update result is treated as uncertain. The existing delete endpoint returns success even when its service catches a failure, so the UI labels deletion as unconfirmed and tells users to verify before retrying. Do not treat this implementation as production-ready until backend outcomes are reliable.

**Verification and remaining issues:** Tests cover request shape, malformed list responses, a lost write response without retry, and retrying only failed entries after a simulated partial batch. Backend tests verify that persistence errors propagate instead of being returned as success and missing transactions return 404. Freshly built disposable services confirmed missing get/delete return 404 and invalid update IDs return 400, exercised create/edit/delete and a three-entry batch, and returned HTTP 500 for injected database failures on create, update and deletion. The React deletion warning remains because deployments may still run an older API. Real partial batch failures, precision edge cases, and timezone boundaries remain unverified.

## Step 6: Budgets

**Status:** Partially implemented; zero-spending responses fixed in source, but copying and safe active-budget transitions remain.

**Planned work:** Implement budget listing, creation, editing, active-budget selection, budget-item management, progress, and copying items from the active budget into an empty budget.

**Acceptance:** Users can manage budgets and category limits, see spent and remaining amounts, and understand validation errors and partial copy failures.

**Result:** Added budget list/create/edit, active selection through editing, category limits, and displayed spending/remaining/progress for items returned by the API.

**Decisions and notes:** Users first create a budget and then set it in use through editing. Correction: the create request does not expose an in-use property; the active-budget invariant still needs atomic enforcement across update and copy paths under concurrency and failures. The source API now returns zero-spending items, but the UI retains its warning and copy remains disabled because deployed services can be older and safe partial-copy outcomes need further work.

**Future specification:** `BUDGET_COPY_SPECIFICATION.md` details copying limits from the active budget into an existing empty budget, including API consistency, recovery and deployment prerequisites.

**Verification and remaining issues:** Desktop and mobile Chromium tests against fresh disposable services exercised budget item add, edit and removal, active-budget switching, and a zero-spending category with a 50 limit and zero spent. Backend tests cover zero-limit and mixed-spending items. This does not verify concurrent changes, error paths, budget date boundaries, or old deployments. Safe partial-result copying remains unimplemented.

## Step 7: Dashboard and reports

**Status:** Partially implemented; financial-data and end-to-end verification pending.

**Planned work:** Build the redesigned dashboard and reports, including spending charts, date and category filters, and recent transactions independent of an active budget.

**Acceptance:** Dashboard and report values reflect API data and selected filters; no-budget, no-data, loading, and error states are understandable.

**Result:** Added independent dashboard requests for recent transactions and active-budget spending, including a no-active-budget state. Added report date/category filters, spending-category summary, charts, and tabular alternatives.

**Decisions and notes:** Recharts provides bar charts rather than copying the Blazor visuals. Report filtering is applied explicitly by the user. The zero-spending item fix exists in source but older deployed endpoints remain incomplete.

**Verification and remaining issues:** Mocked desktop and mobile browser journeys cover recent transactions without an active budget, report filters, charts, and a chart-data table. Tests against disposable real services confirmed a 12.50 report total and, for one January date range, inclusion of transactions on both endpoints and exclusion of one on February 1. This is not a timezone, daylight-saving, or currency/precision verification. Automated accessibility scans cover the primary pages in selected states; manual and additional state reviews remain. The API can return success-shaped errors, so a displayed empty result is not always provably empty.

## Step 8: Verification, deployment, and cutover

**Status:** In progress; not ready for deployment or cutover.

**Planned work:** Test complete workflows, API integration, accessibility, responsive layouts, financial edge cases, and direct-route navigation. Deploy React alongside Blazor, confirm environment configuration and health checks, then switch traffic after acceptance.

**Acceptance:** Agreed workflows pass verification against the existing services; deployment and rollback are verified; documentation and agent instructions reflect the final architecture.

**Result:** Added a multi-stage Dockerfile, Nginx SPA fallback and health route, developer instructions, automated React tests, and an opt-in localhost-only Compose preview. The preview was built alongside the development stack; health/deep links and unauthenticated API/Identity proxy routing responded as expected. A separate disposable router rehearsal served a deep link from Blazor, switched it to React, and switched it back to Blazor. No existing traffic was switched.

**Decisions and notes:** No existing Compose service, reverse proxy, running application, or traffic was switched. The preview binds to `127.0.0.1:5180` and uses the existing development network and services; it accesses real development data, so use an isolated test account. Vite proxies the same routes in development. The rollback rehearsal used a newly built React image, an existing Blazor development image, and a temporary loopback-only Nginx router; it did not test production configuration, HTTPS, API routing, cached assets, or authenticated sessions during cutover. Keep Blazor as the active deployment; do not perform cutover before acceptance.

**Verification and remaining issues:** Build, lint, and 10 focused unit/component tests passed. Eight mocked browser checks passed on Chrome and Edge across desktop and mobile emulation, and four mocked checks passed on desktop Firefox. Playwright WebKit passed six mocked checks across both layouts but failed the registration keyboard-focus assertion twice; see the deferred findings. Eight real-service Chromium checks across desktop and mobile covered registration with the direct-login workaround, 401 rejection, financial workflows, and one report boundary case. Locally built API/Identity images may not match the latest source; this is not full contract or production validation. Automated axe checks found no serious or critical tagged WCAG violations on login, overview, transactions, budgets, reports and categories in selected mocked states, and no page-level overflow on the tested primary pages; this does not establish accessibility conformance or cover all populated/error/dialog states. The temporary integration and rehearsal stacks used separate networks and were removed; database storage was temporary. Real devices, Safari, manual accessibility, production deployment integration, and a production rollback remain unverified. Do not cut over until these checks and the backend blockers below are resolved.

## Additional findings deferred for follow-up

1. **React registration navigation — fixed in source:** auth routes remount their form on route change; the in-app link was verified on mocked and fresh disposable services.
2. **Identity seeding — source fixed; deployment action required:** default administrator credentials were removed from the seeder and opt-in bootstrap added. Existing databases and sessions are not changed; review and rotate or disable affected existing accounts, and revoke sessions where appropriate. See the Identity README.
3. **Dependencies:** API and Identity builds reported moderate-severity OpenTelemetry exporter advisories; Identity also reported high-severity AutoMapper advisories. Assess applicability and upgrade paths before release.
4. **Session-expiry feedback — fixed in source:** login displays a session notice after a real 401 or local expiry; normal logout clears it.
5. **WebKit keyboard focus:** after successful registration, the existing test expects one Tab press to focus the “Sign in” link; that assertion failed in Playwright WebKit on both desktop and mobile emulation, while it passed in Chromium and desktop Firefox. Investigate browser keyboard settings, focus placement, and the test's assumptions on real Safari before deciding whether the application, the test, or both need changes. This is separate from the known sign-in navigation bug.

## Proposed backend fixes before release

Status after the release-blocker work:

1. Transaction service failures now propagate, with missing get/update/delete returning 404 and invalid update IDs returning 400. Tests cover injected read/write failures and disposable HTTP write failures; verify client compatibility and deployment before relaxing the React warning.
2. The spent-items endpoint now includes zero-spending categories and handles zero limits without division by zero. Mixed-spending and zero-limit tests passed; the React warning remains for compatibility with old services. Implement and test safe partial-result copying before release.
3. Enforce the single-active-budget invariant atomically in update and copy paths and cover concurrent and failure cases. Create requests currently do not set in-use.
4. Verify and document monetary precision, date/time boundaries, currency behavior, response schemas, and validation rules; address any confirmed issues as separate approved work.
5. Improve bundle splitting (the current production JavaScript bundle exceeds Vite's 500 kB warning threshold), expand accessibility checks to populated/error/dialog states and manual review, and verify Chrome, Firefox, and Safari on real desktop/mobile devices.

## Release-blocker work log

### Identity provisioning

**Status:** Implemented in source; existing deployments need operational remediation.

**Decision and result:** Create the administrator role without creating a default account. Explicit `AdministratorSeed__Email` and `AdministratorSeed__Password` settings enable a one-time bootstrap only when no administrator exists; refuse to promote an existing user, validate a strong bootstrap password, check Identity results, and attempt cleanup on failed role assignment. Configure only one instance for initial bootstrap and remove the settings afterward. Existing accounts, passwords, sessions, and databases are deliberately untouched.

**Verification:** Five Identity tests cover unconfigured startup, configured bootstrap and idempotence, refusal to promote an existing user, and invalid or weak configuration. Fresh disposable PostgreSQL startup without seed configuration created no administrator membership. A test account was activated directly in the disposable database. Existing installations must independently rotate or disable affected credentials and revoke sessions; this cannot be accomplished by changing source.

### Transaction outcomes

**Status:** Implemented and exercised against disposable services; deployment and client compatibility remain.

**Decision and result:** Let logged repository exceptions propagate as server failures; distinguish missing records with 404 and invalid update IDs with 400. Preserve the existing success response contracts and keep uncertain-write handling and the delete warning in React until the updated backend is deployed and verified. Do not retry failed writes automatically.

**Verification:** Focused service tests inject read and create/update/delete failures, and controller tests verify missing and invalid IDs. Fresh disposable API instances returned 404/400 for missing/invalid requests and passed normal financial workflows. A temporary PostgreSQL trigger caused create, update, and delete persistence failures; each returned HTTP 500 and the trigger was removed. Existing API consumers should be checked for changed failure status handling.

### Budget-item completeness

**Status:** API source fixed; copying and deployment remain.

**Decision and result:** Return budget categories even when no transaction exists, with zero spending. Define legacy progress as zero for a zero limit to avoid undefined division; React displays a dash for zero-limit progress. Budget item creation now propagates unexpected persistence failures rather than reporting them as validation errors, allowing clients to treat server failures as uncertain. Keep the existing warning for older API deployments and do not enable copy until interrupted and partial-copy outcomes are safely handled.

**Verification:** Budget tests cover zero-limit/zero-spend, mixed-spending results, and injected add-item persistence failure; a PostgreSQL-backed service built before the add-item exception change returned a zero-spend item in desktop and mobile Chromium workflows. The add-item failure change still needs HTTP integration verification; the active-budget invariant remains unresolved.

### React authentication

**Status:** Implemented in source; full browser/device accessibility review remains.

**Decision and result:** Remount authentication forms between login and registration, and store a short-lived session notice in session storage when a token expires or receives 401. Successful login and explicit logout clear the notice.

**Verification:** React build, lint, 11 unit/component tests, and desktop/mobile mocked Chrome workflows passed. Fresh disposable services verified the registration link and 401 feedback on both emulated layouts. The earlier WebKit keyboard-focus assertion remains an open investigation.
