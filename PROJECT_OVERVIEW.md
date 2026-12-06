# MoneySaver SPA repository overview

The Blazor WebAssembly frontend for MoneySaver. It provides the browser UI for authentication, transactions, categories, budgets, reports, and application configuration while delegating business data to backend APIs.

## Main areas

- `Pages` and `Components`: routed screens, dialogs, budget UI, confirmation flows, and chart components.
- `Services`: API calls for authentication, transactions, categories, budgets, and reports.
- `AuthProviders` and `Features`: JWT storage/parsing, authentication state, route protection, and bearer-token request handling.
- `Models` and `wwwroot`: client DTOs/view models, settings, JavaScript chart helpers, CSS, and static assets.

## Important context

This is a thin client. Reuse the existing service layer and partial component/page pattern instead of adding ad hoc HTTP calls or duplicating backend business rules.

## Technology

.NET 9, Blazor WebAssembly, Radzen.Blazor, Blazored.LocalStorage, JWT authentication, and JavaScript chart helpers.
