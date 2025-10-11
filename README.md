# @balmli/homey-utility-prices

Utility helpers for Homey apps that need Nordic electricity spot prices and related analytics. It wraps Nord Pool's Data Portal API, handles caching on Homey devices, and exposes tooling for comparing prices, heating schedules, and aggregations.

- Fetch day-ahead spot prices (yesterday/today/tomorrow) and daily averages from Nord Pool.
- Normalise data into `NordpoolPrice` records with timestamps, price levels, and optional financial support adjustments.
- Cache prices in Homey device store via `PricesFetchClient` and orchestrate fetch/update intervals with `PriceFetcher`.
- Analyse prices with `PriceApi` / `PriceComparer` helpers (e.g., find lowest hours, compute averages, decide heating strategy).
- Provide heating schedule calculations with public-holiday awareness.

## Installation

```bash
npm install @balmli/homey-utility-prices
```

The package is published as CommonJS with bundled type declarations in `dist/`.

## Usage

### Fetch day-ahead spot prices

```ts
import moment from 'moment-timezone';
import {NordpoolApi, Currency} from '@balmli/homey-utility-prices';

const api = new NordpoolApi({logger: console});
const today = moment().tz('Europe/Oslo').startOf('day');

const prices = await api.fetchPrices(today, {
  priceArea: 'Bergen',
  currency: Currency.NOK,
});

console.log(prices[0].startsAt.format(), prices[0].price);
```

### Cache prices on a Homey device

```ts
import moment from 'moment-timezone';
import {PriceFetcher, PricesFetchClient, PriceFetcherMethod} from '@balmli/homey-utility-prices';

const priceFetcher = new PriceFetcher({
  logger: console,
  pricesFetchClient: new PricesFetchClient({logger: console}),
  device: homeyDevice,
});

priceFetcher.setNordpoolOptions({priceArea: 'Oslo', currency: 'NOK'});
priceFetcher.setFetchMethod(PriceFetcherMethod.nordpool);
priceFetcher.setFetchTime(30); // seconds into each hour to refresh
priceFetcher.start();

priceFetcher.on('prices', prices => {
  console.log(`Received ${prices.length} price periods`);
});
```

### Price comparisons

`PriceApi` and `PriceComparer` expose helpers to identify lowest/highest periods, compare against averages, and feed Homey automation flows. See the tests in `tests/` for worked examples.

## Development

- Build: `npm run build`
- Test: `npm test`
- TypeScript sources live in `lib/`; compiled artifacts are written to `dist/`.

## Upcoming API change

Nord Pool announced that from **1 October 2025**, the Day Ahead API will report prices in 15-minute intervals instead of hourly slots. A review of this package shows several hourly assumptions (e.g., slicing 24 hourly entries, hour-based comparisons, cached range expectations) that must be updated to support quarter-hour granularity. See the analysis notes and specification in `specs/` for details.
