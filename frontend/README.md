# Krushi Sarthi frontend

React + Vite prototype for farmer input, market comparison, and market details.

## Run it

```powershell
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The checked-in `.env.example` documents the mode settings. The local `.env` defaults to demo mode.

## Demo and live modes

```env
VITE_APP_MODE=demo
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

Use `VITE_APP_MODE=demo` for the clearly labeled illustrative market dataset in `src/data/demoMarkets.js`. The calculation lives in `src/services/demoComparisonService.js`.

For backend calls, set `VITE_APP_MODE=live`. `src/services/comparisonService.js` posts to `${VITE_API_BASE_URL}/compare`, reads the Express `ApiResponse.data` envelope, and keeps forecast-supported, price-only, missing-cost and excluded markets separate. A failed live request is displayed as an error; it never switches to demo data. Restart Vite after changing environment variables.

## Main pieces

- `src/hooks/AppContext.jsx` holds farmer inputs, comparison results, language, sorting, and request state across routes.
- `src/pages/HomePage.jsx` validates the farmer form and starts a comparison.
- `src/pages/ComparisonPage.jsx` shows summary figures, separate charts/tables for forecast and price-only markets, and missing-cost states.
- `src/pages/MarketDetailsPage.jsx` edits expenses and applies a one-request user quotation.
- `src/components/` contains the reusable header, fields, badges, tables, and charts.
- `src/locales/translations.js` contains English and Marathi labels.
- `src/assets/` contains local crop illustrations.

The current backend compare response does not include historical price points, so the detail page only renders a trend chart when a future response supplies at least two relevant dated points. An observation count alone is not charted as a time series.
