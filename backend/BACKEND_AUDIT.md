# Krushi Sarthi Backend Technical Audit

**Audit scope:** read-only review of backend source, test suite, and configured MongoDB data. No application source or database records were changed. A single audit report file was created.

## 1. Executive summary

The backend is a compact Express/Mongoose application with working route wiring, a centralized error handler, AGMARKNET ingestion, stored market discovery, transport and cost services, statistical forecast utilities, and an integrated comparison flow. The local automated suite passed **63/63 tests**.

The primary blocker is data readiness, not missing source modules. The configured database currently has only **13 market records**: one report day for each of 13 Pomegranate series. Every record is grade `Local`, state `Maharashtra`, and variety `Other`. There are no `TransportRate` or `SellingCostConfig` documents. A live comparison for grade `Local` found 13 eligible markets, evaluated none, and excluded all 13 for insufficient history. The sample request for grade `A` would additionally exclude all 13 as incompatible grade.

**Overall verdict:** the server and mocked business logic are in place, but the end to end farmer comparison is not currently usable with this database. Accumulating historical dates and configuring real route/cost data are launch blockers. The test suite does not cover a successful complete comparison against live database records or a valid HTTP request through all services.

## 2. Current architecture

```text
src/
  app.js                    Express middleware and route mounts
  server.js                 dotenv, DB connection, cron startup, HTTP listener
  config/db.js              Mongoose connection
  controllers/              Request adapters for market, discovery, costs, forecast, compare
  routes/                   Express routers
  services/                 Provider, storage, discovery, costs, forecast, comparison, decisions
  models/                   MarketPrice, sync state, transport rates, selling cost config
  middleware/               404 and centralized error responses
  utils/                    ApiError and ApiResponse
  jobs/                     Scheduled/manual market sync and optional demo rate seed
test/                       node:test and Supertest suites
```

### Entry points and routes

- `src/server.js` is the production/development entry point. It loads dotenv, awaits MongoDB connection, starts the cron task, then calls `app.listen`.
- `src/app.js` mounts `/health`, `/api/v1/market`, `/api/v1/markets`, `/api/v1/costs`, `/api/v1/forecast`, and `/api/v1/compare`.
- Routes: `GET /health`; `GET /api/v1/market/prices`; `GET /api/v1/markets/eligible`, `/states`, `/districts`, `/crops`; `POST /api/v1/costs/estimate`; `GET /api/v1/forecast`; `POST /api/v1/compare`.
- Controllers call a service, wrap successful values in `ApiResponse`, and pass failures to `next`.

### Major modules

- `services/market.service.js`: AGMARKNET HTTP client, request validation, provider response normalization, 10 second timeout.
- `services/marketRecord.js`: stored-record normalization, title-cased names, numeric values and strict `DD/MM/YYYY` parsing.
- `services/marketSync.service.js`: paged provider sync, duplicate-key upserts, stored market price reads.
- `services/marketDiscovery.service.js`: scope-specific query construction, geographic options, grouping, freshness, and both paginated and complete result reads.
- `services/transport.service.js`: manual quote priority and active stored route lookup.
- `services/costCalculation.service.js`: pure monetary calculation and break-even math.
- `services/costEstimate.service.js`: selling cost config lookup, override merge, transport resolution, then pure calculation.
- `services/forecast.utils.js`: moving averages, regression, variability, trend, unit conversion, coverage and rolling backtesting.
- `services/forecast.service.js`: MongoDB series selection and forecast response construction.
- `services/recommendation.service.js`: pure recommendation categories, deterministic ranking and explanations.
- `services/comparison.service.js`: validation, complete market candidate retrieval, bounded market evaluation, exclusions, scenario recalculation and final pagination.
- Mongoose models: `MarketPrice`, `MarketSyncState`, `TransportRate`, `SellingCostConfig`.
- Jobs: `marketSync.cron.js` schedules the sync; `syncMarket.js` is the manual CLI; `seedTransportDemo.js` inserts explicitly marked demo rates and refuses `NODE_ENV=production`.
- Middleware/utilities: `errorHandler.js`, `ApiError.js`, `ApiResponse.js`.

### Dependencies and environment

All declared runtime dependencies are used: Express, CORS, dotenv, Mongoose and node-cron. `nodemon` and `supertest` are used for development/tests. No Python or ML service is present. `.gitkeep` placeholders remain in folders that now contain source files; they are harmless and unnecessary. `getMarketPrices` in `market.service.js` is a compatibility alias; current production controllers use MongoDB reads, and sync calls `fetchAgmarknetPage`.

Required to start the server: `MONGODB_URI`. AGMARKNET sync additionally needs `AGMARKNET_API_KEY` and `AGMARKNET_RESOURCE_ID`; missing those does not stop server startup, but the scheduled/manual sync fails when it runs. Optional settings found in source: `PORT`, `MARKET_SYNC_ENABLED`, `MARKET_SYNC_CRON`, `MARKET_SYNC_COMMODITIES`, `MARKET_SYNC_STATES`, `MARKET_SYNC_PAGE_SIZE`, `MARKET_SYNC_MAX_PAGES`, `MARKET_DATA_FRESHNESS_DAYS`, `FORECAST_MAX_DAYS_AHEAD`, `FORECAST_WINDOW_SIZE`, `FORECAST_MIN_OBSERVATIONS`, `FORECAST_BACKTEST_MIN_TESTS`, and `COMPARISON_MIN_GAIN_PERCENTAGE`. There is no tracked `.env.example`. The local `.env` is ignored and is not tracked by Git; no credential was included in this report.

## 3. Feature implementation matrix

| Feature | Status | Evidence and limit |
|---|---|---|
| Express server initialization | IMPLEMENTED AND TESTED | `server.js`, `app.js`; Supertest exercises the app and compare route validation. A long-running server process was not launched during this audit. |
| MongoDB connection | IMPLEMENTED BUT UNVERIFIED | `config/db.js` uses `mongoose.connect`; read-only audit queries connected successfully. Full server-plus-cron startup was not run. |
| Centralized error handling | IMPLEMENTED AND TESTED | `middleware/errorHandler.js`; app tests cover 404 and `ApiError` response. Non-`ApiError` parser failures become 500 (P2). |
| AGMARKNET API integration | IMPLEMENTED BUT UNVERIFIED | `fetchAgmarknetPage`; existing tests mock fetch. No live provider request was made in this audit. |
| External API pagination | IMPLEMENTED AND TESTED | `synchronizeMarketData` advances offset, caps limit at 100 and stops at short/empty/total pages; mock tests cover it. |
| Market price normalization | IMPLEMENTED AND TESTED | `normalizeRecord`, `normalizeMarketRecord`, `parseArrivalDate`; tests cover prices and dates. Invalid source records can abort a whole sync page (P1). |
| Historical price storage | IMPLEMENTED BUT UNVERIFIED | `bulkWrite` upserts preserve older report dates. Current database contains 13 rows, all for one date. Full provider-to-storage sync was not run. |
| Duplicate prevention | IMPLEMENTED AND TESTED | Unique `market_daily_record_unique` index and sync dedupe. Read-only DB check found zero duplicate keys; actual index is present. |
| Scheduled synchronization | IMPLEMENTED BUT UNVERIFIED | node-cron runs 02:00 Asia/Kolkata by default, `noOverlap` plus process lock. No live cron execution or multi-instance test. |
| Geographic filtering | IMPLEMENTED AND TESTED | `buildEligibleMarketMatch`, `createEligibleMarketPipeline`, `findAllEligibleMarkets`; all four scopes tested. |
| Transportation estimation | IMPLEMENTED BUT UNVERIFIED | Manual/stored behavior unit-tested. Actual DB has zero transport rates; no route estimate can be produced without manual quotes or configuration. |
| Selling cost calculation | IMPLEMENTED AND TESTED | `calculateSellingCosts`; scenario math and input checks have unit tests. Stored configurations are absent in the actual DB. |
| Historical price forecasting | IMPLEMENTED BUT UNVERIFIED | Utilities/service tested with fixtures; live DB only supports `INSUFFICIENT_HISTORY`, no live baseline. |
| Price volatility | IMPLEMENTED AND TESTED | Population standard deviation and coefficient of variation tested. Trend thresholds are heuristics, not calibrated. |
| Forecast backtesting | IMPLEMENTED AND TESTED | Rolling prefix evaluation, MAE/RMSE and insufficient status tested synthetically. No real series can currently be evaluated. |
| Market comparison | IMPLEMENTED BUT UNVERIFIED | Mocked orchestration and one invalid HTTP request tested. Live comparison returned no ranked market due insufficient history. |
| Risk recommendations | IMPLEMENTED AND TESTED | `classifyMarketDecision` covers all five categories with pure tests. Historical scenario use can still be read as stronger risk evidence than it is (P2). |
| Market ranking | IMPLEMENTED AND TESTED | Expected-net and downside sorting, followed by pagination, tested with mocks. |
| Break-even price | IMPLEMENTED AND TESTED | Cost calculation matches the specified percentage-aware formula. |
| Farmer cost overrides | IMPLEMENTED AND TESTED | Per-market field overrides including explicit zero tested. Real cost configuration data is absent. |

## 4. Complete `POST /api/v1/compare` request flow

1. `app.js` parses JSON, mounts `comparison.routes.js` at `/api/v1/compare`, then installs `notFoundHandler` and `errorHandler`.
2. `comparison.routes.js` maps `POST /` to `compareMarkets` in `comparison.controller.js`.
3. `compareMarkets` awaits `compareSellingOptions(req.body)`. Success is wrapped in `ApiResponse`; errors go to centralized middleware.
4. `parseRequest` checks object shape, allowed keys, commodity/grade, positive quantity, non-negative local offer, location, scope, selected states, date/horizon, threshold, sort/page/limit and override field types.
5. `makeEligibleQuery` builds an existing discovery-service request. It intentionally omits grade so grade mismatches can be reported; it sets `includeStale: 'true'` so stale candidates can be listed as excluded.
6. `findAllEligibleMarkets` calls `createEligibleMarketPipeline`, removes `$skip` and `$limit` from the result facet, then runs one Mongo aggregation. This avoids silently comparing only page one.
7. A worker pool limits concurrent market evaluations to four by default, hard-capped at eight.
8. Each candidate first checks requested grade and eligibility freshness, then calls `getTransportationCost`, then `estimateMarketPrice` for the market’s exact grade/variety. Stored `travelTimeDays` shifts forecast target date.
9. If historical data is sufficient, `estimateSellingCosts` loads the market/crop config, merges farmer overrides, and receives the already resolved transport result to avoid a second transport lookup.
10. `calculateSellingCosts` computes expected net, expenses and break-even. It is called again for downside/upside prices so percentage fees are recalculated.
11. `classifyMarketDecision` classifies the market. `rankMarkets` sorts all complete markets before page slicing; global highest return and best supported downside are computed from the full list.
12. The controller returns `ApiResponse` with farmer input, local income, totals, recommendation/explanation, ranked page, exclusions, warnings and estimate disclaimer.

### Request-flow issues found

- **P1 — transport quantity can be wrong when configured produce loss is non-zero.** `comparison.service.js`, `evaluateMarket`: transport is resolved before selling cost configuration is read and uses `overrides.lossPercentage ?? 0`. If the stored config has a loss percentage and the farmer did not override it, route cost is calculated from gross quantity, then passed unchanged into cost calculation. It overstates per-kg transport charges (or can cross a minimum-charge boundary incorrectly).
- **P1 — full request cannot succeed with present data.** Actual rows are all grade `Local`, only one report date each, and cost/transport collections are empty. The provided grade `A` request therefore exits at grade filtering; a `Local` request exits at historical sufficiency before selling-cost calculation.
- **P2 — `ALL_INDIA` materializes every fresh/stale candidate inside one `$facet` document.** `findAllEligibleMarkets` removes pagination and returns all rows from a facet result. MongoDB’s 16 MB BSON document limit can be hit as market coverage expands; `allowDiskUse` does not remove the facet output document limit.
- No incorrect imports, missing exports, or un-awaited database/service calls were found in the traced path. Static code and tests confirm route registration and service arguments align.

## 5. Database and data quality

### Read-only database findings

Database access was available. Queries were read-only.

| Check | Result |
|---|---:|
| MarketPrice records | 13 |
| Distinct commodities | 1: Pomegranate |
| Distinct states | 1: Maharashtra |
| Distinct state/district/market combinations | 13 |
| Earliest report date | 2026-12-29 |
| Latest report date | 2026-12-29 |
| Pomegranate series (market/variety/grade) | 13 |
| Pomegranate distinct report days per series | 1 for every series; 13 total series-days |
| Stored grades / varieties | Local / Other for all 13 rows |
| Missing/empty required fields or invalid BSON types/ranges/price bounds | 0 rows in the audit predicates |
| Unsupported price units | 0 rows in the audit predicate |
| Duplicate daily identity keys / extra rows | 0 / 0 |
| TransportRate rows | 0 |
| SellingCostConfig rows | 0 |

Historical observations are **not sufficient** for the default 7-observation WMA or rolling backtests. The live compare request with grade `Local` returned 13 eligible markets, 0 evaluated, 13 excluded for insufficient history. Current test fixtures do not represent additional stored observations.

### Schema and query review

- `MarketPrice` has typed required fields and a unique compound identity across state, district, market, commodity, variety, grade and `arrivalDate`. The corresponding unique index exists in the actual database.
- Discovery and forecast indexes also exist in the actual database. The forecast index starts with state/district/market/commodity and supports its required exact filters.
- Sync parses `DD/MM/YYYY` to UTC midnight, stores known AGMARKNET unit `INR per quintal`, and preserves each historical date. Forecast conversion divides recognized quintal prices by 100 and accepts recognized INR/kg without conversion.
- Invalid source price/date/name data is rejected by normalizers. However, one invalid record in `records.map(normalizeMarketRecord)` rejects the entire page before `bulkWrite`, preventing valid records in that page from being stored (P1).
- The sync upsert overwrites a matching daily key but does not delete older days. Duplicate rows are prevented by both in-page key collapse and Mongo unique index.
- Discovery counts report dates with `$addToSet`, latest report is selected after sort/group, and result ordering/pagination are deterministic.
- Forecast queries group by exact market/commodity/variety/grade series and use distinct dates; when variety/grade are omitted, it selects the series with the most reported dates and newest latest date on ties.
- `SellingCostConfig.boxCapacity` is schema-minimum 0 rather than strictly positive; the calculator rejects 0 at use time. Partial config fields have no defaults, and comparison mode checks that costs are configured or explicitly overridden.

## 6. Business logic and calculation audit

For the supplied test case:

| Item | Calculation | Result |
|---|---|---:|
| Local income | 1,000 × 50 | ₹50,000 |
| APMC gross revenue | 1,000 × 65 | ₹65,000 |
| Sorting | 1,000 × 1 | ₹1,000 |
| Packaging | ceil(1,000 / 20) × 40 | ₹2,000 |
| Transport | Manual quote | ₹4,000 |
| Loading + fixed market charge | 500 + 500 | ₹1,000 |
| Total selling expenses | 1,000 + 2,000 + 4,000 + 1,000 | ₹8,000 |
| APMC net income | 65,000 − 8,000 | ₹57,000 |
| Expected gain | 57,000 − 50,000 | ₹7,000 |
| Gain percentage | 7,000 / 50,000 × 100 | 14% |
| Break-even | (50,000 + 8,000) / 1,000 | ₹58/kg |

The code matches these values. For percentage charges, cost calculation applies the percentage to saleable gross revenue and break-even divides by `saleableQuantity × (1 − feePercent/100)`. APMC produce loss reduces saleable quantity once for revenue and box count; sorting uses harvested quantity. `Math.ceil` handles partial boxes. Explicit zero inputs are valid. Negative values, zero quantity/capacity, and 100% loss/market fee are rejected. Missing transport is status-bearing, not a zero cost.

No double-counting of loading/unloading occurs: the combined field is a display subtotal, while total expenses add loading and unloading once each. Local-agent income is `quantity × offer`; the agent option has no APMC expenses, consistent with the project context.

## 7. Forecasting audit

- WMA uses chronological values and weights 1..N, so recent values have larger weights. For `[58,59,60,62,61,64,65]`, weighted numerator is 1,748, weight sum is 28, yielding **62.4285714286**. Unit tests confirm this.
- SMA averages the latest configured window. Standard deviation is population standard deviation; coefficient of variation is `SD / mean × 100` and guards empty/zero cases.
- Regression uses actual UTC report-day offsets and least squares. Missing dates remain gaps; regression is a separate candidate and is not blended into the WMA baseline.
- Rolling backtesting uses only rows before the target row, requires an exact calendar-day gap equal to the requested horizon, and computes MAE/RMSE for last observation, SMA, WMA and regression. It returns `INSUFFICIENT_HISTORY` when fewer than the configured test cases exist.
- Historical min/max is only returned as `HISTORICAL_SCENARIO_ONLY` when backtests are inadequate. Evaluated WMA errors produce a labelled 90th-percentile absolute-error envelope; no accuracy/confidence score is invented.
- The requested horizon does affect target date and regression candidate. The primary WMA baseline itself is horizon-independent; its usefulness for a multi-day arrival horizon is therefore not empirically established.
- Standalone `GET /api/v1/forecast` does not apply a freshness threshold. Comparison independently rejects a stale latest valid forecast observation, but standalone forecast consumers may receive a stale series with status `SUFFICIENT_HISTORY` (P1).
- Trend thresholds (15% CV for volatile and 3% relative fitted movement for direction) are fixed heuristics. They are explainable but not calibrated against historical outcomes (P2).
- The live DB has one date per series, so all actual forecast baselines and backtest metrics are unavailable. Current outputs correctly show insufficiency.

## 8. Recommendation engine audit

Pure decision tests cover `LOCAL_PREFERRED`, `LOW_GAIN`, `HIGHER_RETURN_WITH_RISK`, `APMC_PREFERRED`, and `INSUFFICIENT_DATA`, including equal income and absent downside. Ranking is deterministic and happens before pagination. Highest expected return and best supported downside are global across the evaluated set, not just the current page.

Unknown mandatory cost configs and missing transport exclude a market from confident ranking. Grade comparisons are exact case-insensitive strings; FAQ is never mapped to Grade A. Individual failures are caught per market. Demo-rate rows require `allowDemoRates: true` and mark the whole response `SIMULATION`.

**P2 risk semantics:** if rolling backtesting is insufficient but the forecast has enough observations for WMA, the service uses the historical observed min/max as a supported downside/upside scenario. It labels this `HISTORICAL_SCENARIO_ONLY`, but `APMC_PREFERRED` can still be emitted when that historical-min scenario net is above local income. This is not a statistical forecast interval; downstream UI must show the scenario label and estimate disclaimer prominently.

The default minimum-gain percentage is 5%, configurable, and explicitly marked unvalidated. No confidence score is returned.

## 9. Reliability and performance

- AGMARKNET uses a 10 second fetch timeout, HTTP/JSON validation, API page cap 100 and offset pagination. Sync keeps existing DB rows on provider failure.
- Cron uses Asia/Kolkata and node-cron `noOverlap`; a module boolean also blocks overlap within one Node process. This does not coordinate multiple server replicas (P2).
- Comparison uses a bounded worker pool (default four, maximum eight) and one full eligible-market aggregation. It then performs roughly one route lookup, one historical aggregate and one config lookup per candidate. These are N+1-style market-specific reads but bounded; no external calls occur per candidate (P2 at national scale).
- Full comparison candidate materialization in `$facet` can hit BSON response limits and consumes memory as nationwide market coverage grows (P2).
- No cache, request timeout for MongoDB queries, graceful shutdown, or readiness health check is present. `/health` returns healthy without checking database state (P2/P3).
- A provider failure does not delete old market records. A malformed individual record can nevertheless stall the entire synchronization page (P1).
- `server.js` does not retain the HTTP server or cron task for graceful shutdown; process termination is abrupt (P3 for prototype).

## 10. Defensive security findings

- No hardcoded credentials were found in inspected source. `.env` is ignored and not tracked by Git. It was not printed or copied into the report.
- Dynamic market/forecast text filters escape regex metacharacters; comparison input objects and override keys are allow-listed. No user-supplied Mongo operator is passed through.
- `app.js` uses `cors()` with unrestricted default origin reflection and has no auth or rate limiting. Routes perform no writes except sync/seed CLI operations, but `/compare` can trigger broad DB work. Restrict origins and add request throttling before public deployment (P1/P2).
- `express.json()` has the Express body-parser default limit (100 KB), but the error middleware maps only `ApiError`; malformed or oversized JSON parser errors become generic 500 responses instead of 400/413 (P2).
- Unexpected server errors are logged with `console.error(error)` and DB startup logs `error.message`; audit logs were not observed to expose credentials, but structured redacted logging is safer (P2).
- 404 response includes the complete `originalUrl`; callers could put sensitive values in a URL and receive/log them (P2).
- No unauthenticated public synchronization endpoint exists. Demo seeding is CLI-only and has a production guard.
- No explicit Helmet/security headers, rate limiting, or per-user quotas. Request-size default exists, but comparison fan-out remains an abuse/performance concern.

## 11. Test results

Command run: `node --test` from `backend`.

- Total: **63**
- Passed: **63**
- Failed: **0**
- Skipped: **0**
- Coverage percentage: **not measured**; no coverage script/tool is configured.

Existing tests cover service utilities, mocked provider calls, model index declarations, sync pagination/overlap, cost calculations, forecast math/backtesting, comparison classification/ranking/exclusions, and basic app routes. Test fixtures are local test data. The app integration test only exercises compare input validation before DB access; there is no successful full HTTP+MongoDB+transport+cost integration test, no cron execution test, and no live AGMARKNET test.

## 12. Missing functionality and prioritized fix roadmap

### P0 — Current database cannot produce a real recommendation

- **Path:** database `MarketPrice` collection; `forecast.service.js` `estimateMarketPrice`; `comparison.service.js` `evaluateMarket`.
- **Problem:** one report day per series vs default seven required; no time-series backtest cases. Live comparison evaluated zero markets.
- **Why it matters:** the core product objective cannot currently produce an APMC expected net result.
- **Recommended solution:** operate/schedule ingestion over time and verify multiple distinct report dates per exact market/variety/grade. Keep insufficient status until data accumulates; do not pad or fabricate history.

### P1 — No real route/cost data is configured

- **Path:** `TransportRate.js`, `SellingCostConfig.js`, `transport.service.js`, `costEstimate.service.js`.
- **Problem:** DB has zero rows in both cost-related collections. User must supply complete market overrides/manual quote or the market is excluded.
- **Why it matters:** even with history, no current APMC net comparison can be ranked by stored configuration.
- **Recommended solution:** curate and validate route/cost values with source, update date, and estimated/verified status. Do not promote demo rates as real.

### P1 — Comparison transport quantity ignores config loss percentage

- **Path:** `src/services/comparison.service.js`, `evaluateMarket` around the `getTransport` call.
- **Problem:** transport kg uses only per-market override loss, defaulting to zero; stored `SellingCostConfig.lossPercentage` is read later.
- **Why it matters:** transport cost can be computed against a different quantity than the cost estimate’s saleable quantity.
- **Recommended solution:** resolve/validate selling config before transport lookup, calculate saleable quantity once, and share it between transport and cost calculation.

### P1 — Standalone forecast has no freshness status

- **Path:** `src/services/forecast.service.js`, `estimateMarketPrice` response construction.
- **Problem:** it can label old history sufficient without checking report-date age. Only comparison performs an extra freshness check.
- **Why it matters:** `/api/v1/forecast` may look current while based on stale reports.
- **Recommended solution:** return `FRESH`/`STALE` based on `latestReportDate` and the shared threshold; avoid presenting a stale WMA as current.

### P1 — One bad provider record aborts its complete sync page

- **Path:** `src/services/marketSync.service.js`, record normalization loop before `bulkWrite`.
- **Problem:** normalization throws on any malformed row and prevents valid rows from the same page being written.
- **Why it matters:** a single bad provider row can repeatedly block good incoming data.
- **Recommended solution:** validate per row, collect valid operations, count/report rejected rows, and preserve page-level/API failure behavior separately.

### P2 — Broad CORS and expensive public comparison route

- **Path:** `src/app.js` and `src/routes/comparison.routes.js`.
- **Problem:** permissive CORS and no request throttle; comparison can run many market-specific database operations.
- **Why it matters:** a public deployment can be abused for resource exhaustion.
- **Recommended solution:** explicit allowed origins, request rate/size policy, and per-request market/query budget appropriate to deployment.

### P2 — All-market aggregation result is unbounded

- **Path:** `src/services/marketDiscovery.service.js`, `findAllEligibleMarkets`.
- **Problem:** removing pagination returns all grouped eligible rows inside one `$facet` result document.
- **Why it matters:** national coverage could exceed MongoDB’s 16 MB BSON document limit or consume excessive memory.
- **Recommended solution:** use a cursor/streaming or a paged ranking strategy that still computes global metadata safely, or enforce a documented candidate ceiling.

### P2 — Historical min/max can influence `APMC_PREFERRED`

- **Path:** `src/services/forecast.service.js`, `errorEnvelope`; `src/services/comparison.service.js`, scenario classification.
- **Problem:** an observed historical minimum is treated as a supported downside scenario when backtest error history is insufficient.
- **Why it matters:** `APMC_PREFERRED` may sound like a statistically supported low-risk result despite a historical-only scenario.
- **Recommended solution:** keep the source label in all UI-facing explanations and consider a stricter decision policy that requires evaluated backtest downside for `APMC_PREFERRED`.

### P2 — Error middleware misclassifies JSON parser errors

- **Path:** `src/middleware/errorHandler.js`, `errorHandler`.
- **Problem:** only `ApiError` status is honored; malformed/oversized request parser errors return 500.
- **Why it matters:** clients receive the wrong status and operational logs may show avoidable errors.
- **Recommended solution:** map safe known parser statuses to 400/413 while retaining sanitized 500 handling.

### P2 — Missing full integration coverage

- **Path:** `test/comparison.test.js`, `test/app.test.js`, forecast/cost suites.
- **Problem:** complete comparison is mocked; no successful endpoint-through-Mongo scenario exists.
- **Why it matters:** dependency wiring and DB aggregation compatibility can regress despite passing unit tests.
- **Recommended solution:** add an isolated disposable MongoDB integration test environment with fixture-owned collections and guaranteed teardown.

### P2 — Multiple app replicas can overlap scheduled sync

- **Path:** `src/services/marketSync.service.js` module boolean; `src/jobs/marketSync.cron.js`.
- **Problem:** overlap protection is process-local.
- **Why it matters:** two replicas can run duplicate full provider pulls concurrently.
- **Recommended solution:** use a Mongo lease/lock or run sync from one designated worker in multi-replica deployments.

### P3 — Health check is not readiness

- **Path:** `src/routes/healthRoutes.js`.
- **Problem:** responds healthy regardless of MongoDB status.
- **Why it matters:** a load balancer can route traffic to a process that cannot serve database-backed endpoints.
- **Recommended solution:** distinguish liveness from readiness and include a bounded DB ping in readiness.

## 13. Frontend integration readiness

Route shapes and `ApiResponse` envelopes are stable enough for a prototype frontend to call, and compare responses expose exclusions and warnings. However, the UI must handle `INSUFFICIENT_DATA`, `INSUFFICIENT_HISTORY`, missing transport/configuration, historical-only price scenarios, and `SIMULATION` distinctly. The actual database currently cannot return a ranked comparison, so presenting the screen as an operational recommendation flow would be misleading.

## 14. Hackathon demonstration readiness

The backend is suitable for a **technical flow demo** using explicitly mocked test fixtures or enabled demo transport data labelled as simulation. It is **not ready for a real farmer comparison demo** with the current DB: there is only one historical date, all grades are Local, and no route/cost config is stored. A Grade A sample request returns no compatible market recommendations. Do not use demo transport values as verified rates or claim forecast accuracy.

## 15. Answers to the requested questions

1. **Can the backend currently run successfully?** The Express app and DB connector are implemented, MongoDB was reachable for read-only queries, and tests pass. A complete `node src/server.js` startup with cron was not run, so that exact runtime path remains unverified.
2. **Can a farmer complete the entire comparison?** Not with current actual data. Live comparison had 0 ranked markets; history, route rates and cost configs are insufficient/missing.
3. **Are we using actual market data?** Yes. The collection contains 13 stored Pomegranate AGMARKNET records for 2026-12-29. The actual data is not enough to forecast.
4. **Is historical data sufficient?** No. Every exact market/variety/grade series has one distinct report day, below the default seven-observation WMA requirement and with no rolling backtest basis.
5. **Are selling cost calculations correct?** The audited formulas and tests match the supplied case: ₹50,000 local income, ₹65,000 gross, ₹8,000 expenses, ₹57,000 net, ₹7,000 gain, 14%, ₹58/kg break-even. Comparison has a separate route-quantity/configured-loss integration bug described above.
6. **Is forecasting mathematically valid?** The WMA, SMA, standard deviation, date-based regression, MAE/RMSE and rolling-prefix implementation are mathematically consistent with their stated definitions and pass synthetic tests. They are not validated as accurate predictors on the current one-day database.
7. **Is the backend ready for frontend integration?** API contracts can be integrated for prototype/error-state work, but not for a live recommendation experience until data and complete costs exist and freshness is exposed on standalone forecast.
8. **Top five issues to fix first:** (1) accumulate sufficient real historical dates; (2) add sourced route and market selling-cost configuration; (3) use configured produce-loss quantity for transport; (4) enforce freshness on standalone forecast; (5) isolate invalid provider records so one bad row cannot stall a page.
