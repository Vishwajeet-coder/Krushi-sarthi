# Frontend API integration

The API client reads `VITE_API_BASE_URL`, `VITE_API_TIMEOUT_MS`, and `VITE_APP_MODE`. The application supports only `demo` and `live`; live failures surface as errors and never invoke demo data.

## Local startup

From PowerShell, use two terminals:

```powershell
cd backend
$env:PORT = '8000'
npm.cmd run dev
```

```powershell
cd frontend
npm.cmd run dev
```

The explicit `PORT` assignment overrides a pre-existing ignored backend `.env` that may still set port 5000. The checked-in backend example and server default now use 8000. For demos, set `VITE_APP_MODE=demo` in `frontend/.env` and restart Vite; the checked-in `frontend/.env.example` selects live mode on port 8000.

## Implemented backend endpoints

All API responses use `{ success, statusCode, message, data }` on success. Errors use `{ success: false, statusCode, message }` and do not return stack traces.

| Purpose | Endpoint and parameters | `data` shape |
| --- | --- | --- |
| Crops | `GET /api/v1/markets/crops` with optional `commodity`, `state`, `district`, `market` | `{ crops: string[], count }` |
| Market states | `GET /api/v1/markets/states` | `{ states: string[], count }` |
| Market districts | `GET /api/v1/markets/districts?state=...` (`state` required) | `{ districts: string[], count }` |
| Grades / varieties | `GET /api/v1/markets/grades` or `/varieties`, optional commodity and geography filters | `{ grades: string[], count }` or `{ varieties: string[], count }` |
| Eligible markets | `GET /api/v1/markets/eligible` with `commodity`, `scope`, optional `state`, `district`, comma-separated `states`, `variety`, `grade`, `page`, `limit`, `includeStale` | `{ markets, total, page, limit, totalPages, freshnessThresholdDays, includeStale }` |
| Stored historical prices | `GET /api/v1/market/prices` with optional `commodity`, `state`, `district`, `market`, `fromDate`, `toDate`, `page`, `limit` | `{ records, total, page, limit, totalPages, reportDate, latestDailySnapshotDate, lastSynchronizationAt }` |
| Forecast | `GET /api/v1/forecast` with commodity and location/market filters, variety/grade, and either `daysAhead` or `expectedDate` | forecast fields including `dataAvailabilityStatus`, `estimatedBaselinePrice`, `observationCount`, `latestReportDate`, `priceTrend`, and `uncertainty` |
| Cost estimate | `POST /api/v1/costs/estimate` with direct cost-estimate input fields (no `location` wrapper) | `{ localAgent, directApmc }` plus cost configuration source |
| Comparison | `POST /api/v1/compare` | farmer input, local income, ranked forecasts, price comparisons, missing-cost markets, excluded markets, and backend recommendation |

The stored price records use `arrivalDate`, `modalPrice`, `unit`, `variety`, and `grade`. The historical-prices route has no variety or grade query parameters, so the details page filters its returned page to the selected variety/grade and converts INR/quintal prices to INR/kg; it renders a chart only when at least two matching valid records remain. Forecast responses currently expose counts, summary statistics, and uncertainty, but not the underlying historical observations.

## Comparison request example

```json
{
  "commodity": "Pomegranate",
  "variety": "Bhagwa",
  "grade": "FAQ",
  "quantity": 1000,
  "localOffer": 50,
  "location": { "state": "Maharashtra", "district": "Pune" },
  "scope": "MULTIPLE_STATES",
  "states": ["Maharashtra", "Karnataka"],
  "daysAhead": 1
}
```

The four scopes are `DISTRICT`, `STATE`, `MULTIPLE_STATES`, and `ALL_INDIA`. `states` is accepted only for `MULTIPLE_STATES`; `expectedSellingDate` and `daysAhead` are mutually exclusive. Quantity, prices, and override values must be JSON numbers. Optional per-market override objects are keyed by `State|District|Market` (market name alone is also accepted): `costOverridesByMarket` supports `sortingRate`, `boxCapacity`, `costPerBox`, `transportQuotation`, `loadingCost`, `unloadingCost`, `fixedMarketCharges`, `marketChargePercentage`, loss fields, and `otherExpenses`; `manualMarketPricesByMarket` supports `{ price, unit }` with unit `INR per kg` or `INR per quintal`.

## Statuses and known contract limits

- Comparison row `status`: `FORECAST_SUPPORTED`, `PRICE_COMPARISON_ONLY`, or `MISSING_COSTS`.
- Comparison row `comparisonMode`: `FORECAST`, `LATEST_REPORTED_PRICE`, or `MANUAL_MARKET_PRICE` when a price scenario exists.
- Forecast `dataAvailabilityStatus`: `NO_HISTORICAL_DATA`, `INSUFFICIENT_HISTORY`, or `SUFFICIENT_HISTORY`.
- Freshness values include `FRESH`, `STALE`, and `UNKNOWN`. Excluded rows carry reasons such as `STALE_MARKET_REPORT`, `INCOMPATIBLE_GRADE`, `INCOMPATIBLE_VARIETY`, `MISSING_COST_CONFIGURATION`, and `MARKET_EVALUATION_FAILED`.
- Recommendation classifications include `APMC_PREFERRED`, `HIGHER_RETURN_WITH_RISK`, `LOW_GAIN`, `LOCAL_PREFERRED`, `PRICE_COMPARISON_ONLY`, and `INSUFFICIENT_DATA`.
- The backend has no separate farmer-origin geography catalog or destination-scope fields. Comparison uses `location.state` and `location.district` both as farmer origin (for route cost lookup) and as the `STATE`/`DISTRICT` market filter. The frontend therefore keeps origin text entry open and uses discovered market geography only for suggestions and the multiple-state market scope. Fully separating origin from destination filtering requires a backend contract change.
- `/market/prices` reads stored MongoDB observations. `/markets/states`, districts, crops, grades, and varieties also read stored records; no independent all-India farmer-location directory is implemented.
