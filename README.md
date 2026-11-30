# Nordic Concrete cost and budget dashboard

Working source for the fictional concrete-factory student case. The application reads a private Google Sheet server-side, retrieves DK1 electricity prices, and displays accounting costs, budgets, production and an electricity variance analysis. Visitors need no login. They cannot edit the sheet through this application.

## What is implemented

- Monthly and year-to-date costs, category distribution and budget trend.
- Budget variances in DKK and percent, with zero-budget percentages unavailable.
- Transaction drill-down, operating notes and downloadable comparison CSV.
- Read-only Google Sheets access using a server-side service-account JWT.
- Active historical electricity API retrieval; interval matching, negative prices and daylight saving are supported. Prices are cached for one hour. Refresh rereads Sheets; unchanged historical prices may be reused from cache.
- A clearly labelled saved-price fallback when the price API is unavailable.
- Electricity energy, service and subscription reconciliation, and a sequential volume/intensity/price bridge.
- Optional Gemini explanation requests in totals-only and evidence modes. These buttons remain disabled until an AI key and model are configured; no generated explanation is fabricated in their place.

Only selected operating expenses are shown. This is not a full financial statement or production accounting system. All bundled company records and consumption readings are fictional. External prices are real saved DK1 values from the case package.

## Local demonstration

Requires Node.js 22 or newer. There are no runtime packages to install.

1. Copy `.env.example` to `.env` locally. This file is ignored by Git.
2. To inspect the supplied demonstration without a Google connection, set `DATA_MODE=demo` and `PRICE_MODE=saved` in `.env`.
3. Run `npm start`, then open `http://localhost:3000`.
4. Run `npm test` for accounting, credit-note, interval and budget checks.

Demo mode is explicitly labelled on the page. Use the following configuration for the real sheet connection. Do not present a saved-price demonstration as a successful API integration.

## Render setup

Create **New > Web Service**, connect `MikeSDU/nordic-concrete-dashboard`, and select the free instance:

| Setting | Value |
| --- | --- |
| Language | Node |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/health` |
| `DATA_MODE` | `google` |
| `PRICE_MODE` | `live` |
| `GOOGLE_SHEET_ID` | `1xBpHumZ2TdA4W5Inz78SzZ0bbbR6WNtTMCaDlZLZ_cU` |
| `GOOGLE_CREDENTIALS_FILE` | `/etc/secrets/google-service-account.json` |

Under **Environment > Secret Files**, add a file named `google-service-account.json` and paste the downloaded service-account JSON contents directly into Render. Never upload this file to GitHub or include it in a ZIP. Do not send its contents through chat.

Share the native Google Sheet with `nordic-concrete-reader@nordic-concrete-dashboard.iam.gserviceaccount.com` as **Viewer**. Keep general spreadsheet access restricted. Enable Google Sheets API in that service account's Cloud project. No project-level Editor/Owner role or domain-wide delegation is needed.

Free Render instances can sleep when inactive. Their in-memory caches and limits reset when the instance restarts. No data is written back to Google Sheets.

`render.yaml` provides an alternative Blueprint configuration, but the secret file must still be added manually. The health endpoint verifies server liveness, not Google access; verify the actual dashboard after deployment.

## Optional AI

Choose an available Gemini model in your own AI account and add `GEMINI_API_KEY` and `GEMINI_MODEL` as Render environment variables. Model availability, free quotas and pricing depend on the provider; inspect your account before enabling. The service-account JSON is not a Gemini API key.

The server sends only the selected category's totals in totals mode. Evidence mode additionally supplies that month's production, relevant transactions, operating notes, and selected bundled supporting documents. Review the output and citations yourself. The API is not tested against a real model until credentials are configured. The public demonstration defaults to 20 AI requests per day per running instance, plus a short-window limit; these are demonstration limits, not a guaranteed spending cap. Set provider-side quotas as appropriate.

## Data contract and calculations

The sheet tabs use the exact names and headers in `sample-data/*.csv`. The saved prices tab is not the normal price source. Date cells read through Sheets may be numeric Excel serials; interval timestamps must remain ISO strings with offsets. Append rows below the headers without adding totals inside the source tables. Current ranges support up to 9,999 transactions and 19,999 meter intervals; extend them in `lib/data.mjs` for a larger case.

- Accounting amounts are validated and summed in integer cents. Credits remain negative.
- Actual costs come only from `accounting_transactions`; bill-component rows support reconciliation and are not added again.
- Materials are consumption expenses, as specified in the case package.
- Electricity is calculated at interval precision and rounded monthly. The fictional bill uses the saved price snapshot as its contract reference; newly fetched historical revisions may produce a visible reconciliation difference.
- Energy bridge: budget production × budget kWh/m³ × budget price; then change production, intensity and weighted price in that order. The displayed rounding adjustment reconciles rounded driver effects. Intensity includes site background consumption and does not prove equipment efficiency.
- A missing or duplicated interval blocks the electricity calculation. Missing account mappings and budget rows raise errors; they are not discarded or treated as zero.
- Error messages never include tokens, private keys or upstream response bodies. The static server serves only the public UI files.

## Sources

- [Google Sheets batchGet](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchGet)
- [Google service-account authentication](https://developers.google.com/identity/protocols/oauth2/service-account)
- [Electricity API](https://www.elprisenligenu.dk/elpris-api)
- [Render web services](https://render.com/docs/deploy-node-express-app)
- [Render secret files](https://render.com/docs/configure-environment-variables#secret-files)
- [Gemini generateContent](https://ai.google.dev/api/generate-content)

AI assisted development. Successful automated checks show behavior for this constructed case, not independent evidence of real-world accuracy or student learning. Live Sheets, Render and AI verification remain separate steps requiring the owner's account configuration.
