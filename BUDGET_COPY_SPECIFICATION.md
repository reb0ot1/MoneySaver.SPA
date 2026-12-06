# Budget category-limit copying specification

**Status:** Proposed; not implemented. Budget copying remains unavailable in the React app until the prerequisites below are satisfied and the deployed API is verified.

## Goal and scope

Allow a user to copy category limits from their budget in use into an existing, empty destination budget. This is a convenience for starting a new budget with the same category plan; it must not copy transactions, spending, progress, item IDs, or the source budget's dates, name, type, or active status. Spending for the destination is calculated from its own dates and transactions.

The initial scope is **active budget to existing empty budget only**. Selecting arbitrary sources, merging into a populated budget, overwriting existing limits, creating the destination, and automatically activating it are out of scope. Copying should not change which budget is in use.

## Why it is deferred

1. Older deployed versions of `GET /api/budget/{id}/items` can omit categories with no spending. A copy based on that response could silently leave out valid limits. The API source has been fixed to include those categories, but the development deployment may still use an older version; source changes alone are not proof that the running service is complete.
2. The previously planned client-side approach adds items in separate requests. An interruption, timeout or server error can leave some items copied without the client knowing which writes succeeded. Blind retries can duplicate work or produce conflicts. A trustworthy outcome and recovery mechanism are required.
3. The destination's apparent emptiness cannot be trusted if the deployed item endpoint omits unspent items. Concurrent edits or copy attempts can also invalidate a client-side emptiness check.

These are separate issues: deploying the zero-spending fix does not by itself make interrupted or concurrent copies safe.

## Existing implementation and distinction

- React currently has no copy action. `react\src\api.ts` exposes item reads and individual add-item requests; the budget details page warns that returned items and totals may be incomplete.
- `MoneySaver.Api\MoneySaver.Api\Controllers\BudgetController.cs` exposes `POST /api/budget/{id}/copy`. In current source, `BudgetService.CopyBudgetAsync` creates a **new budget** for a computed next period and copies its items. That is not the same operation as copying limits into an existing destination, and should not be connected to the proposed UI without changing and verifying its contract.
- `POST /api/budget/{id}/additem` adds one item and currently checks for an existing category. A client-side loop over this endpoint is not atomic; the check alone does not establish a concurrency-safe uniqueness guarantee.
- The source API's spending query now starts from budget items and includes zero-spending categories. Verify the actual deployed version and complete results before depending on it; preserve the current warning until compatibility is established.

## Proposed user workflow

1. The user opens the details page for an existing destination budget. Offer **Copy limits from budget in use** only when source and destination are distinct and the destination is confirmed empty by a reliable server-side check. Explain why the action is unavailable when there is no active budget, the source is the destination, the destination is populated, data cannot be verified, or the service does not support safe copying.
2. Open an accessible confirmation dialog identifying the source and destination by name and period. Show the complete source category names and limits, including zero-spending and zero-limit categories. Explain that only category limits are copied, and that no budget is activated.
3. If the source has no limits, show an empty state and do not submit a copy. If the preview cannot be loaded or verified as complete, show an error and do not offer confirmation. Cancel and closing the dialog before submission make no changes.
4. On confirmation, submit one explicitly identified operation. Disable repeated submission while it is in flight. Show a confirmed result only when the server confirms the operation; refresh the destination details and show the copied items.
5. If the response is lost or otherwise uncertain, retain an understandable pending/unknown state and offer reconciliation using the same operation identifier. Do not start a new operation or automatically retry individual items. Avoid silently dismissing unresolved results; warn before navigation or closing, and make recovery possible after reload.

Follow the existing dialog conventions for focus containment, focus return, keyboard operation and readable mobile layouts. Communicate outcomes in text and accessible status/error messages, not color alone.

## Recommended API and consistency contract

**Preferred approach:** add a dedicated server-side operation for copying into an existing destination, rather than iterating client-side over add-item requests. Define its precise route and DTOs during implementation; the following behavior is required regardless of naming:

- Authenticate and scope both source and destination to the current user, using the existing repository filters and soft-delete rules. Reject missing, deleted, inaccessible, or identical budgets without exposing another user's data.
- Resolve the active source on the server and verify it is still the source shown in the confirmation. The request should carry the expected source and destination IDs and a server-issued version, revision, or equivalent precondition for the preview. If the source, its active status, or its items changed, reject without copying and require a fresh preview.
- In one database transaction, validate the destination is empty, check both budgets and all source items, and insert all category IDs and limit amounts. Enforce the empty-destination and category uniqueness invariants under concurrent copy and manual-add requests; a client-side check is insufficient. Roll back all inserts on a validation or persistence failure.
- Preserve category association and limit precision, including a zero limit. Reject invalid or inaccessible categories and invalid limits rather than silently dropping them. Do not copy derived spending or progress.
- Support an idempotency key scoped to the authenticated user and operation. Persist the operation identity, request fingerprint and outcome transactionally with the copy. Repeating the same request with the same key returns the original outcome without additional inserts; reuse of a key with different parameters must be rejected. Concurrent uses of the same key must not execute twice.
- Provide an authenticated way to retrieve the durable outcome by operation key after a timeout, refresh, or browser restart. Distinguish committed, rejected, pending and unknown/not-found outcomes; do not treat a timeout, missing response, or lookup failure as success or as proof that no writes occurred. Define retention and expiry behavior before implementation so an expired key cannot be silently reused as a new operation.
- Return explicit validation/conflict and server-error statuses with actionable messages. A success response must identify the source, destination and copied items/count. Preserve user isolation in both execution and outcome lookup.

If a genuinely atomic, idempotent server operation cannot be delivered, a per-item design needs its own reviewed contract for durable per-item success/failure/unknown states and safe reconciliation before this feature can be enabled. An in-memory list or an assumed retry is not sufficient. Do not claim atomicity for the existing new-budget copy endpoint without verifying and changing its implementation.

## Edge cases and decisions

| Situation | Required behavior |
|---|---|
| No active budget or active source equals destination | Explain why copying is unavailable; no write. |
| Source has zero limits | Show an empty state; no write. |
| Source includes categories with no spending or zero limits | Include every limit, including zero, in preview and copy. |
| Destination already has any limit, even one with no spending | Reject without modifying it; merging and overwriting are out of scope. |
| Source, active selection, or destination changes after preview | Server rejects stale confirmation; refresh and ask for confirmation again. |
| Two copy requests or a copy and manual add race | Enforce invariants on the server; at most one compatible operation commits and no duplicate categories appear. |
| Request times out after the server commits | Show an uncertain outcome and reconcile using the same operation key; do not copy again. |
| Request fails before commit | Report a confirmed failure only when the server can establish that no writes committed; otherwise keep it unknown. |
| Category was deleted or is inaccessible | Reject safely with an actionable error; do not silently omit it or copy another user's category. |
| Different source and destination dates | Copy limits only; destination spending is recalculated from destination transactions. |

## Acceptance and verification

1. Against a deployed API that explicitly supports this contract, preview and copy a mixed source containing spent, unspent and zero-limit categories. Verify exact category/limit values and unchanged destination metadata and active budget.
2. Verify missing, inaccessible, same-source, empty-source, non-empty-destination, stale-preview and invalid-category cases. None may produce a partial copy or leak another user's data.
3. Exercise simultaneous copies and copy-versus-manual-add requests against the real database provider. Verify atomic rollback, category uniqueness and destination-empty enforcement under concurrency.
4. Simulate a response lost after commit, a failure before commit, a failed outcome lookup, and a reload while unresolved. The same key reconciles the result without duplicate writes; key reuse with different inputs is rejected.
5. Cover loading, disabled explanations, cancellation, confirmation, success, failure and uncertainty in component/browser tests on desktop and mobile, including keyboard focus and accessible announcements. Run destructive integration tests only against explicitly disposable services and data.
6. Verify deployment compatibility rather than assuming it from source or a non-empty response. Keep copying disabled for older or unverified services; retain the incomplete-data warning unless the running service's completeness is independently established.

## Implementation notes to record later

Record the final API contract, operation-key retention and recovery behavior, database constraints/transaction strategy, deployment/version gate, test results, and any unresolved limitations here when this work is implemented. No deployment or implementation is implied by this specification.
