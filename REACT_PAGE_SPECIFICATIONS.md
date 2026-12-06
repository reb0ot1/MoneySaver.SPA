# React page redesign specifications

## Purpose and status

These are implementation specifications based on the manual review, not completed features. Implement and review one page at a time, starting with Transactions. Record results, decisions, tests, and remaining issues in this document after each page; keep release blockers and deployment status in `REACT_MIGRATION_PLAN.md`.

The React preview currently connects to the existing development services. The zero-spending budget fix and more reliable transaction errors exist in backend source but are not necessarily deployed there. Do not remove safety warnings or enable budget copying merely because a newer API exists in source.

## Shared layout and interaction rules

**Status:** Proposed; implement only the parts needed by each page.

- On desktop, navigation, including Sign out, remains visible while page content or a designated list scrolls. A long table or list must not extend the sidebar below the viewport. Keep horizontal table scrolling inside its container.
- On narrow screens and at browser zoom, preserve readable content and accessible navigation. The menu and Sign out must remain reachable even where a permanently fixed desktop sidebar is impractical. Avoid clipping controls or trapping users in nested scrolling regions.
- Dialogs have a title, clear close/cancel actions, appropriate focus placement and return, keyboard operation and Escape behavior. Keep focus inside an open modal. Warn before discarding unsaved changes; do not interrupt an in-flight write or silently discard uncertain results.
- Loading, empty, error, success, and uncertain states must remain distinguishable. Errors retain entered values. Notifications are accessible and are shown only for confirmed outcomes.
- Update the existing Playwright journeys and focused component tests as each page changes. Exercise desktop and mobile layouts, keyboard/focus behavior, long lists, and error states; use disposable services for destructive real-service checks.

## 1. Transactions

**Status:** Implemented; awaiting manual review.

**Goal:** Keep activity visible and move transaction creation, editing and deletion confirmation into dialogs.

### Specification

- Replace the always-visible entry form with an **Add transactions** action that opens a modal. It starts with one entry and supports adding/removing entries up to the existing maximum of 10.
- Preserve existing date, category, amount and optional note fields, validation, and parent-category context. If there are no categories, explain why entry is unavailable and provide a route to Categories.
- Each table-row **Edit** action opens a modal prefilled with that transaction. Saving updates the list; canceling does not modify it.
- Replace the browser-native deletion confirmation with an application modal. Identify the selected transaction by date, category and amount; include explicit **Cancel** and **Delete transaction** actions. Cancel or closing makes no request.
- Remove the **Start new batch** button (the current label; called “Start new branch” in the review). Opening a new add modal begins a fresh batch once the previous workflow has been resolved.
- Batch submission remains non-atomic: show success, failure, or uncertain outcome for each entry, never automatically resubmit confirmed or uncertain entries. Retain failed input for an intentional retry. Keep results visible until the user can review them, including after partial failure.
- Prevent accidental loss of unsaved input or unresolved/uncertain results when closing. Deletion remains labeled unconfirmed when the deployed API cannot reliably confirm it; do not treat an interrupted or failed write as success.
- Keep search and pagination available. Constrain the transaction table to the available content area, allowing vertical list scrolling and horizontal scrolling when needed, without hiding navigation or Sign out.

### Acceptance and verification

1. Add one or several entries and edit an existing entry using dialogs on desktop and mobile; success refreshes activity and the entered form values survive validation or request failures.
2. A simulated partial batch retains per-entry outcomes and retries only explicitly retryable failed entries. Closing an unresolved dialog does not silently lose the results; no **Start new batch** button is present.
3. Canceling delete sends no request; confirming sends one request and reports success, failure, or uncertainty accurately for the deployed API.
4. With enough rows to overflow and at a narrow viewport, the table is usable, navigation and Sign out are reachable, and no content is clipped. Test keyboard operation, focus return, and dialog accessibility.

### Implementation result — 2026-12-06

- Added modal add/edit and delete confirmation workflows. The browser dialog remains open to show per-entry batch results; confirmed and uncertain entries are not resubmitted. Failed entries can be corrected and retried. The old **Start new batch** button is removed; reopening the add dialog starts a fresh batch.
- Closing with unsaved changes or failed/uncertain results requires explicit confirmation. Browser back navigation is blocked while work is unresolved, and the browser's unload warning protects refresh/close. In-flight operations cannot be dismissed. An uncertain update or delete cannot be resubmitted from the same dialog.
- Used native modal dialogs with explicit keyboard focus containment and focus return. The desktop sidebar stays viewport-bound and scrollable; the activity table has its own vertical and horizontal scrolling. Mobile retains page scrolling so navigation remains reachable.
- Build and lint passed, 12 component/unit tests passed, and 10 mocked desktop/mobile Chrome browser checks passed. The focused dialog and overflow check also passed in desktop Firefox and desktop/mobile WebKit. This does not substitute for a full manual accessibility or real-device review.
- The running preview still uses the existing development API. Its delete response may be success-shaped on backend failure, so the existing unconfirmed deletion warning remains. No destructive tests were run against the development data. The opt-in disposable-service browser tests were updated for the dialogs but not rerun in this step.

## 2. Budgets

**Status:** Implemented; awaiting manual review.

**Goal:** Make budget creation and the budget list compact, navigable and clear.

### Specification

- Retain budget browsing, paging, creation, editing, date/type validation, and activation via edit; do not imply that creation sets a budget active.
- Reduce unused space in the create/edit form through a compact layout and sensible sizing. Do not remove fields or make touch targets or labels unusable on mobile.
- Make a long budget list scroll within its designated region on desktop, while preserving access to navigation, Sign out, editing, details and pagination. On mobile, use a responsive alternative that avoids inaccessible nested scrolling.
- After a confirmed create or edit, show a brief, accessible success toast or equivalent notification naming the action. Do not show a success notification for failure or an uncertain result; retain the form and show the issue instead.
- Preserve access to details and category limits for both active and non-active budgets when details move out of the list page.

### Acceptance and verification

1. Create and edit a budget on desktop and mobile; the form is compact, validation remains clear, and a confirmed save produces a visible, announced success notification.
2. Failed or uncertain saves do not display success or discard entered values.
3. Populate enough budgets to overflow: list scrolling, paging, details and edit work, and Sign out remains reachable.

### Implementation result — 2026-12-06

- Made the budget form compact and independently sized rather than stretching with the list. Retained all fields and activation through editing; form controls are disabled during a save.
- Bounded the budget list on desktop with keyboard-accessible scrolling and kept pagination outside the scrolling region. On mobile the list grows naturally with the page. Active and non-active budget details remain on this page until the next specification.
- Added a six-second, accessible status notification for a confirmed create or edit. Failed and uncertain saves retain form values; uncertain responses also warn the user to check the list before retrying.
- React build and lint passed, as did 12 unit/component tests and 14 mocked desktop/mobile browser tests, including success, failure, uncertainty, list overflow, paging, details and editing. Browser checks do not replace manual or real-device review.
- Added focused mocked desktop/mobile browser checks for invalid date ranges preventing writes, success-notice expiry, disabling controls during an in-flight edit, and retaining edited values after an uncertain 503 response. All 10 budget-related browser checks passed.
- The running preview still uses the existing development backend; API responses that incorrectly report success can still produce misleading confirmations. Its budget-item completeness warning and disabled copying remain in place. Activation is not atomic under concurrent requests or failure; dedicated budget details are deferred to specification 3.

## 3. Budget in use and budget details

**Status:** Implemented; awaiting manual review.

**Goal:** Provide a dedicated view of the active budget rather than showing its details at the bottom of the Budgets page.

### Specification

- Add a discoverable **Budget in use** navigation destination and dedicated page. It loads the current active budget, displays its name and period, and shows a helpful empty state with a link to Budgets when none is active.
- Preserve access to a selected non-active budget's details from the budget list on a separate detail view or route. Do not accidentally edit the active budget when the user selected another budget. Handle loading, missing, and API error states distinctly.
- Show prominent, clearly labeled **Limit**, **Spent**, and **Left** summary values above the category list. Mark totals as incomplete if the deployed API cannot guarantee a complete item list. Left can be negative and must not be hidden or presented as a positive value.
- Open add-category-limit and edit-item forms in modal dialogs. Preserve category selection, limit validation, cancellation, per-request error/uncertainty handling, and refresh after confirmed changes. Keep removal available with confirmation.
- Show each item's **percentage spent** numerically and with a progress bar or chart. As requested, larger percentages are green, middle percentages yellow, and lower percentages red. **Provisional presentation thresholds:** below 33% red, 33% to below 67% yellow, 67% and above green. Label this as percentage *spent*, not financial health or remaining budget.
- Spending over the limit must be explicitly labeled **Over budget**, with its actual percentage in red and negative amount left. Show an empty bar for over-budget items without presenting it as 0% spent to assistive technology. Exactly 100% is not over budget. For a zero limit, show the spent amount and “Not applicable” for the percentage rather than divide by zero. Do not rely on color alone; provide accessible text and a non-color indicator.
- Keep budget copying disabled until complete source data and safe copy/recovery behavior are verified against the deployed API. See `BUDGET_COPY_SPECIFICATION.md` for the separate future implementation specification.

### Acceptance and verification

1. Active and non-active details show the correct budget; no-active-budget, missing budget and request failure states are understandable. Navigation to the active budget works directly and after reload.
2. Add and edit limits from accessible dialogs, preserve values on failures, and confirm before removal.
3. Summary values match the returned items and clearly indicate incomplete data when applicable. Test zero limits, no spending, threshold boundaries, and spending above the limit; meaning remains clear without color.
4. Long lists and mobile views remain usable without hiding navigation or Sign out.

### Implementation result — 2026-12-06

- Added **Budget in use** at `/budget` and selected-budget details at `/budgets/:id`. Details are fetched by ID, including on reload; an inactive budget's item writes target that budget, not the active one. API errors are displayed separately from empty or missing-budget responses.
- Moved category-limit management to the details pages. Add and edit use accessible dialogs; removal requires confirmation. Unsaved or uncertain work prompts before dismissal or navigation, in-flight writes cannot be dismissed, and uncertain writes cannot be retried from the same dialog. The item list is refreshed after uncertain outcomes for review. A removal response is described as a request to verify, since older API deployments may return success-shaped errors.
- Summary cards display totals for the returned items, explicitly marked potentially incomplete. Percentage-spent bars use the specified red/yellow/green thresholds; numeric labels, zero-limit handling, negative balances and an explicit over-budget label remain visible. Copying remains disabled.
- Build, lint and 12 unit/component tests passed. Mocked desktop/mobile browser checks cover active and selected routes, reload, empty/error states, thresholds, totals, zero and overspending, keyboard focus, uncertain saves, selected-budget writes, removal confirmation and long lists. Focused Firefox desktop checks passed. The opt-in disposable-service journey was updated but not run against real services in this step.
- The preview still uses the existing development API, which can omit unspent categories or return misleading success responses. Total completeness and delete confirmation remain backend/deployment limitations; manual accessibility and real-device review are still needed.
- Review adjustment: show an empty bar and red percentage for spending above the limit, retaining the actual percentage, negative balance and **Over budget** text. The empty visual bar is hidden from assistive technology to avoid reporting an incorrect 0%; exactly 100% remains a full bar.

## 4. Reports

**Status:** Frontend implemented; awaiting manual review and backend date-range correction.

**Chart-library decision:** Keep **Recharts**, which is already installed and used by the React app, for the first implementation. It supports the requested responsive bar charts and avoids a new dependency. Reassess it if the required accessibility, performance or interaction cannot be achieved; Highcharts remains an alternative subject to its applicable license. Retain accessible textual/table equivalents regardless of library.

### Specification

- Replace the always-expanded date controls with a compact **Filters** dropdown/popover containing the date range and an explicit Apply action. Structure it to accommodate future filter controls without adding them now. Validate the range and preserve the previous applied filters on cancel.
- The applied date range affects all report charts. Category selection belongs only to **Category trends** and must not alter **Spending by category** or **Spending over time**. Update request/query keys and applied-state handling accordingly; existing APIs currently take a category ID list, so unfiltered charts must explicitly request all available categories rather than inherit the trend selection.
- Display **Spending by category** as a chart ordered from highest amount to lowest. Show category names and amounts; provide an accessible data list or table, including an empty state and any negative amounts without hiding them.
- Keep **Spending over time** and **Category trends**, with accessible data alternatives and clear loading, empty and error states. The trends selector supports multiple categories and has an understandable empty-selection state.
- On desktop, scroll the report content rather than the whole application shell; keep the filter control pinned at the top of the report content during scrolling. On mobile, preserve access to the filter without covering charts, navigation, or Sign out.

### Acceptance and verification

1. Apply a valid date range and verify all charts use it; invalid ranges show an error without applying. The filter remains accessible while scrolling.
2. Change only the trend categories: Category trends changes, while both other charts retain their category coverage and data for the same date range. Cover category loading/error and zero selections.
3. The category chart is sorted descending and its accessible values match the displayed data. Test long labels, empty results, negative values, desktop and mobile sizes, and keyboard access.

### Implementation result — 2026-12-06

- Retained Recharts. The date filter opens as a compact popover, validates the draft range, and supports Apply, Cancel and Escape. On desktop, the Reports content scrolls independently and the filter bar remains pinned; mobile uses normal page scrolling.
- Split trend category selection from the common date filter. Spending by category and spending over time request all available category IDs; the trends request uses only the selected IDs. An empty trend selection sends no request because the current API interprets an empty category list as all categories.
- Spending by category now has a descending horizontal bar chart and a visible table with complete names and amounts, including negatives. Other charts retain accessible data tables and distinct loading, error and empty states. Category loading and errors are handled before requests are sent.
- **Unmet backend dependency:** the current Reports service expands every requested range to whole calendar months using `DateUtility.GetStartEndDateByMonthInterval`. Consequently, dates within a month do not produce day-exact results. The UI warns about this; the specification's exact-date expectation is not yet fulfilled. The Reports service also catches some query errors and returns empty-looking data; reliable error propagation needs backend work. No backend changes were included in this page redesign.
- React build, lint and 12 unit/component tests passed. Mocked desktop/mobile browser checks cover independent request filters, changing date ranges, validation and cancellation, zero selections, negative and long category labels, empty/error states, scrolling, focus and automated accessibility. The disposable-service browser journey was updated but not rerun here; it does not prove mid-month boundary behavior.
- Review adjustments: Reports uses the full available content width, defaults to an immediately applied local year-to-date range, and offers a chart/table switch for spending by category. The table remains available to screen readers in chart mode. The full-month backend limitation still applies to YTD.
- Added the same independent **Show table / Show chart** switch to Spending over time and Category trends; each chart retains its table as a screen-reader alternative in chart mode.

## 5. Categories

**Status:** Implemented; awaiting manual review.

**Goal:** Make parent/child relationships immediately understandable.

### Specification

- Display categories as grouped hierarchical rows: top-level categories are visually distinct and children appear beneath their parent with indentation and a non-color relationship cue. Preserve names and each category's Edit action.
- Retain create/edit and parent selection behavior; do not add category deletion. Clearly represent categories whose parent cannot be resolved rather than silently dropping them.
- Keep the hierarchy in a bounded scrollable region on desktop so a long list does not push navigation or Sign out off-screen. Adapt the layout for mobile without clipping the form, list, or actions.
- Retain loading, empty, validation and request-error states and preserve entered values after recoverable failures.

### Acceptance and verification

1. Parent and child categories are distinguishable with and without color, including duplicate child names under different parents and an unresolved parent.
2. Create and edit both parent and child categories; changes appear in the hierarchy and other category selectors.
3. With a long hierarchy and on a narrow viewport, the list, form, Edit actions and Sign out remain reachable; keyboard navigation and readable labels are preserved.

### Implementation result — 2026-12-06

- Replaced the flat list with nested category groups, distinct root rows and indented child lists with a visible relationship line. Existing create/edit and top-level parent selection are retained; categories with missing or cyclic parent references are displayed rather than omitted. Editing a category with an unavailable parent preserves its existing parent selection unless changed.
- The hierarchy is keyboard-focusable and scrolls independently on desktop; mobile retains natural page scrolling. Input and edit controls are disabled while a save is in flight, and failed saves retain entered values.
- React build, lint and 12 unit/component tests passed. Mocked desktop/mobile browser checks cover duplicate child names, unresolved and cyclic parents, long lists, adding and editing categories, failure retention, selector updates and automated accessibility. Manual review and the opt-in disposable-service journey remain outstanding.

## Implementation sequence and tracking

1. Transactions and the minimum shared layout/dialog behavior needed for it.
2. Budgets list, compact form and save notifications.
3. Budget in use and selected budget details.
4. Reports filters and charts.
5. Categories hierarchy.

After each page, add a dated result here with implementation decisions, checks performed, and any newly discovered issue or dependency. Do not mark the page complete while its acceptance criteria are unmet.
