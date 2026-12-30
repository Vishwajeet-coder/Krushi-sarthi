# Phase 7.2B Part 1 — Historical Agricultural Market Data Investigation

**Investigation date:** 2026-12-30  
**Scope:** Read-only investigation. No database records were modified and no importer was implemented.

## 1. Available historical data sources

### Existing data.gov.in AGMARKNET resource

The backend uses the OGD resource endpoint `https://api.data.gov.in/resource/{AGMARKNET_RESOURCE_ID}`. It requires the locally configured `AGMARKNET_API_KEY` and `AGMARKNET_RESOURCE_ID`; their values were not printed or included here. The exact resource configured locally was not disclosed in command output or this report.

The current client supports `commodity`, `state`, `district`, `market`, `limit` and `offset` only. It does not send or validate an arrival-date range. Its record adapter expects `arrival_date`, `min_price`, `max_price`, `modal_price`, and the usual location/commodity/variety/grade fields. It labels source prices INR per quintal. Sync defaults to Pomegranate and Maharashtra and pages in batches capped at 100.

The OGD request URL pattern and request filter behavior are visible in [the existing AGMARKNET client](src/services/market.service.js). Whether the configured resource itself contains historical rows, supports a hidden date filter, or is current-only could not be established from source code alone.

### CEDA Data Portal API

The official [CEDA API documentation](https://api.ceda.ashoka.edu.in/documentation/) lists these Agmarknet operations:

| Method and path | Documented purpose |
|---|---|
| `GET /agmarknet/commodities` | List commodities |
| `GET /agmarknet/geographies` | List states and districts |
| `POST /agmarknet/markets` | List markets for a commodity, state and district |
| `POST /agmarknet/prices` | Get prices at national, state, district or market level |

The official API landing page says users register with an email and organisation, receive an OTP, and verify it to generate an API key ([CEDA Data Portal API](https://api.ceda.ashoka.edu.in/)). Therefore access is gated by API-key registration. The endpoint parameter and response schemas could not be inspected: the official Swagger page was returned without readable schema content, and direct documentation access was unavailable from this environment. No CEDA request was made without an authorized key.

CEDA’s published API terms allow use in other products for non-commercial purposes subject to citation and attribution, including CEDA credit in visualizations/apps. Confirm the project’s intended use against the [CEDA API terms](https://ceda.ifre.org.in/api-terms-conditions/) before integration.

The [CEDA Agri Market Data portal](https://agmarknet.ceda.ashoka.edu.in/) visibly provides start-date and end-date controls and describes DMI, Government of India as its source. This is evidence the portal is designed to display a date-bounded view, not evidence that Pomegranate/Maharashtra has observations in a particular period or that an API request returns daily market rows.

## 2. Actual API accessibility

### data.gov.in AGMARKNET

One bounded request was attempted via the existing client, using the local configured authorization and filters `commodity=Pomegranate`, `state=Maharashtra`, `limit=100`, `offset=0`. The request failed with the client’s sanitized error `Could not reach the AGMARKNET service`; there was no HTTP status, response body, or API data. The failure may indicate network/service reachability from this environment; it does not establish that the key/resource is invalid or that the provider lacks data.

### CEDA

The public API registration landing page and documentation listing were accessible through the web lookup. The endpoint schemas and API responses were not accessible. No sample was requested because no authorized CEDA API key was available to this investigation.

## 3. Sanitized sample responses

There is no successful live API response to reproduce. The sanitized AGMARKNET attempt result is:

```json
{
  "request": {
    "commodity": "Pomegranate",
    "state": "Maharashtra",
    "limit": 100,
    "offset": 0
  },
  "outcome": "Could not reach the AGMARKNET service",
  "httpStatus": null,
  "records": null
}
```

This is a client failure envelope, not a provider response. It provides no sample market, date, price, unit, grade, variety, or response structure. No key, credential, request URL containing a key, or raw error details are recorded.

## 4. Historical coverage available

### Verified local database coverage

The read-only `npm.cmd run db:report` command completed successfully on 2026-12-30. It reported:

| Measure | Observed value |
|---|---:|
| MarketPrice records | 13 |
| Commodity / state | Pomegranate / Maharashtra |
| Variety / grade | Other / Local |
| Earliest and latest report date | 2026-12-29 / 2026-12-29 |
| Distinct dates per exact market/commodity/variety/grade series | 1 for each of 13 markets |
| Series at default seven-observation minimum | 0 |
| Duplicates | 0 |

These data are one reporting day, not a 30-day history. The market names returned by the report were Apmc Rahata, Apmc Sangamner, Amrawati(frui & Veg. Market), Apmc Chattrapati Sambhajinagar, Apmc Jalgaon, Mumbai- Fruit Market, Apmc Nagpur, Apmc Nasik, Pune(moshi), Apmc Aatpadi, Sangli(phale, Bhajipala Market), Apmc Sangola and Apmc Solapur. They are database-normalized names, not a verified crosswalk to CEDA market identifiers.

### External historical coverage

The requested last-30-days Pomegranate/Maharashtra sample could not be verified for either API. CEDA’s portal exposes date controls, but no date coverage was observed for this commodity/state. The existing OGD client has no date-range query path, and its live request did not return a response. Accordingly, the number of distinct historical dates available from either source is **unknown**.

| Requested verification | AGMARKNET OGD | CEDA |
|---|---|---|
| Market names | Not verified; request did not return | Not verified |
| Report dates / multiple distinct historical dates | Not verified | Not verified |
| Min, max, modal price | Not verified | Not verified |
| Price unit | Existing adapter assumes INR/quintal; live value not verified | Not verified from API schema/response |
| Grade / variety | Client expects fields; live availability not verified | Not verified; no artificial mapping proposed |
| Freshness | Not verified | Not verified |
| Response structure | Defined only by existing adapter expectation, not observed live | Official Swagger schema unavailable here |

## 5. Authentication requirements

- **AGMARKNET OGD integration:** the existing implementation requires `AGMARKNET_API_KEY` and `AGMARKNET_RESOURCE_ID`. The request sends the API key as the `api-key` query parameter. The investigation used local configured access without exposing values. The failed network request did not validate the credentials.
- **CEDA:** the official landing page requires email/organisation registration, OTP verification, and API-key generation. The documentation did not reveal whether the key is passed as bearer auth or another header because its schema/security definition was not readable. Treat the key as required and obtain its exact transport from the live official OpenAPI definition before implementing.

## 6. Database compatibility

The [MarketPrice schema](src/models/MarketPrice.js) requires state, district, market, commodity, variety, grade, min/max/modal numeric prices, unit, arrival date, source and fetch timestamp. A unique daily key includes the normalized text fields and arrival date. Normalization in [marketRecord.js](src/services/marketRecord.js) expects `DD/MM/YYYY`, retains a named variety/grade (falling back to `Unknown` only when the source omits one), and stores the stated unit.

| Dimension | Current schema / integration | External compatibility status |
|---|---|---|
| Market names | Normalized free-text market plus district/state | OGD names not live-verified; CEDA is documented as geography/market selection but actual ids and names were not inspected. A verified ID-to-name crosswalk is needed. |
| Dates | UTC `Date`, source parser accepts `DD/MM/YYYY` | CEDA date format and date granularity unknown. The OGD client expects `arrival_date`, but actual date values were not observed. |
| Commodity | Normalized free-text | Exact CEDA commodity spelling/id resolution not verified. Do not equate by substring alone. |
| Price values and unit | Numeric min/max/modal; current adapter says INR/quintal | Neither source’s sample payload was observed. Confirm units before ingesting. |
| Grade and variety | Required strings and part of unique identity | OGD adapter expects these fields but their live values are unknown. CEDA availability was not verified. Never invent `Local`, `Other`, or another classification. |
| Geography | State, district, market as strings | CEDA documents geography lookup; exact codes and market association must be resolved and retained as provenance. |
| Arrival quantity | Not stored in MarketPrice | Not required for this investigation’s price history; do not silently add/merge it. |

Do not combine CEDA records with OGD records until exact commodity, geography/market, date semantics, units, and variety/grade meaning are verified. If CEDA aggregates across varieties or does not expose grade/variety, its records are not compatible with the current exact series key without a separately approved schema/product decision.

## 7. Recommended data source

**Investigate CEDA as the next candidate, pending an authorized key and a successful schema-guided sample.** The official portal is explicitly date-bounded, and the API documents a price operation plus commodity/geography/market discovery operations. This is stronger evidence of a historical query workflow than the current backend’s OGD client, which has no date arguments. It is not yet evidence that the API contains the required recent Pomegranate observations or preserves variety/grade at market/day granularity.

Keep the existing AGMARKNET OGD source as a possible secondary or current-data source until its resource metadata and live historical behavior are established. Do not select a production source solely from HTTP success or broad claims of historical coverage.

## 8. Proposed import architecture

1. Add a separate CEDA provider adapter, isolated from the existing OGD adapter, after official OpenAPI schemas and authorization scheme are captured.
2. Resolve commodity and geography identifiers using the documented reference endpoints; resolve market IDs with `POST /agmarknet/markets`. Persist the source IDs and mapping version in an import/audit layer rather than relying on fuzzy name matches.
3. Request a bounded 30-day Pomegranate/Maharashtra price sample with explicit dates and the smallest useful scope. Validate actual dates and response granularity before enabling larger pulls.
4. Preserve source payloads or immutable sanitized import evidence, source endpoint, source identifiers, retrieval time, date range, and unit. Do not invent missing grade or variety values.
5. Normalize to the existing model only when all required dimensions match. If source dimensions are absent or aggregation differs, store them in a distinct source-specific collection/model pending an explicit compatibility decision; never merge them into exact AGMARKNET series by guessed defaults.
6. Use sequential, bounded requests with provider-approved rate limits, retries only for transient failures, pagination as documented, and resumable checkpoints. Do not infer pagination behavior from OGD offset support.
7. Upsert with the existing daily identity only after canonical market and classification mappings are verified. Keep provider provenance and source-specific deduplication auditable.
8. Report actual count and distinct report dates per exact series; forecasting behavior remains unchanged and insufficient series remain insufficient.

## 9. Limitations

- Network access to the configured AGMARKNET API failed before an HTTP response. The key/resource were not validated.
- Official CEDA Swagger content did not render readable schema details in this environment. Auth header format, request body fields, date parameter names/formats, pagination, response structure, price unit, market identifier semantics, grade/variety coverage, rate limits, and current data freshness remain unverified.
- No CEDA key was available to this investigation, so no CEDA request was attempted.
- The CEDA portal’s date controls demonstrate UI capability only. They do not prove 30–90 days of Pomegranate data, daily reporting, or a successful API response.
- The database report is a snapshot as of the investigation date. Its 2026-12-29 records establish one report date only.
- Published CEDA terms retrieved here specify non-commercial use conditions and attribution. Confirm applicability to the intended product and any updated terms with CEDA.

## 10. Exact implementation steps

1. Obtain an authorized CEDA API key through the official registration flow and record its exact security scheme from the official OpenAPI document; keep it outside source control and logs.
2. Capture and review the full schemas for `GET /agmarknet/commodities`, `GET /agmarknet/geographies`, `POST /agmarknet/markets`, and `POST /agmarknet/prices`, including auth, request fields, response fields, date rules, pagination and usage limits.
3. Run a small, read-only 30-day Pomegranate/Maharashtra discovery and price sample using those documented contracts; sanitize the response and verify at least seven distinct dates within one exact market/classification series.
4. Compare each returned market, commodity, date, min/max/modal value, unit, grade, variety and geography ID against the current model and produce a signed-off mapping table. Keep incompatible rows separate.
5. Confirm CEDA license/attribution requirements for the intended product and configure visible attribution where required.
6. Only after the evidence above, define provider-specific adapters, source provenance, mapping storage, bounded scheduling, validation, and idempotent import operations. Importer work is outside this investigation phase.
7. Before any future write-enabled rollout, use a dry-run report that lists proposed inserts, existing-key matches, rejected rows and distinct date counts; do not relax the seven-observation forecast requirement.

## Evidence links

- [CEDA API documentation](https://api.ceda.ashoka.edu.in/documentation/)
- [CEDA API registration landing page](https://api.ceda.ashoka.edu.in/)
- [CEDA Agri Market Data portal](https://agmarknet.ceda.ashoka.edu.in/)
- [CEDA API terms and conditions](https://ceda.ifre.org.in/api-terms-conditions/)
