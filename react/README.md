# MoneySaver React

React + TypeScript frontend developed alongside the existing Blazor SPA. It calls the existing Identity and Data APIs and does not change the Blazor deployment.

```powershell
cd .\MoneySaver.SPA\react
npm ci
npm run dev
npm run build
npm run lint
npm test
npm run test:e2e
```

The Vite development server proxies `/api` and `/identity` to `https://moneysaver.local` by default. Set `MONEYSAVER_PROXY_TARGET` in the shell or a local Vite environment file to override the target. Certificate validation is disabled for this development proxy only.

For deployment, route `/api` and `/identity` to the corresponding services on the same origin and serve the frontend container at `/`. The provided Nginx configuration supplies SPA route fallback and `/health` but does not itself proxy API requests. Do not expose the container as a production service without the outer reverse proxy and HTTPS.

For an **opt-in local preview** alongside the running development stack, run from this directory:

```powershell
docker compose -p moneysaver-react-preview -f .\docker-compose.preview.yml up -d --build
```

Open `http://127.0.0.1:5180`. The preview binds only to localhost and proxies to the existing development API and Identity containers on `moneysaveapp_moneysavernet-dev`; it uses their real data, so use an isolated test account and avoid unintentional changes. Stop only the preview with `docker compose -p moneysaver-react-preview -f .\docker-compose.preview.yml down`. It does not change the Blazor proxy or deploy to production.

Browser tests intercept API and Identity requests with in-memory mock data and require installed Google Chrome. They do not prove compatibility with the actual services.

To run the mocked desktop suite with Playwright's Firefox, first install it with `npx playwright install firefox`, then run `$env:PLAYWRIGHT_BROWSER='firefox'; npx playwright test workflows.spec.ts --project=desktop`. Firefox does not support the configured mobile emulation. To use installed Microsoft Edge instead of Chrome, run `$env:PLAYWRIGHT_CHROMIUM_CHANNEL='msedge'; npx playwright test workflows.spec.ts`. Clear these environment variables before switching browsers.

For Playwright WebKit, install it with `npx playwright install webkit` and run `$env:PLAYWRIGHT_BROWSER='webkit'; npx playwright test workflows.spec.ts`. The registration keyboard-focus assertion currently fails in WebKit; see the migration plan. Playwright WebKit is not a substitute for testing Safari on an Apple device.

`e2e\isolated-backend.spec.ts` is an additional destructive integration test: it registers users and creates financial records. It is skipped unless `ISOLATED_BACKEND_CONFIRM=disposable`, `ISOLATED_API_ORIGIN`, `ISOLATED_IDENTITY_ORIGIN`, `ISOLATED_TEST_EMAIL`, and `ISOLATED_TEST_PASSWORD` are set. Only use it with disposable services and databases: loopback URL checks do not prove that the target data is disposable. The account supplied for login must already be active. Run it with `npx playwright test isolated-backend` after preparing those services.

React uses a separate session-storage token and requires a fresh login. The current backend can return success-shaped results on transaction failures; deletion is therefore reported as unconfirmed, and users must check the list before retrying uncertain writes.

This is not ready for production: the budget-item API omits categories without spending, so budget lists and totals may be incomplete and copying is disabled. See `..\REACT_MIGRATION_PLAN.md` for proposed backend fixes and remaining verification.
