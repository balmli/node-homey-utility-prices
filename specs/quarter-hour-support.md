# Support 15-Minute Nord Pool Slots

## Background
Nord Pool will change the Day Ahead Data Portal API so that from **1 October 2025** the spot price granularity moves from 60-minute blocks to 15-minute blocks. `@balmli/homey-utility-prices` currently assumes 24 hourly records per day across fetching, caching, and analytics routines. Without updates, most comparisons, Homey triggers, and cache logic will either miss prices or return inconsistent results once 96 quarter-hour records are delivered.

## Goals
- Accept and normalise Nord Pool day-ahead data regardless of slot duration (60 min legacy or 15 min new policy).
- Preserve the external API shape for downstream Homey apps, while making slot duration available when needed.
- Ensure price comparisons, heating helpers, and automation conditions continue to work for quarter-hour data.
- Keep backwards compatibility for tests and archived data that still use hourly slots.

## Non-Goals
- Rewriting Homey apps that consume this package (we only adapt exported behaviour/typing).
- Changing monthly aggregate handling (`fetchDailyPrices`) – the API still delivers daily averages.

## Functional Requirements
1. `NordpoolApi` must parse price entries with arbitrary slot lengths and expose both start time and duration.
2. Aggregated helpers (`PriceApi`, `PriceComparer`) must reason in slot counts-duration pairs instead of fixed hours:
   - `currentPrice` should match the slot covering the provided timestamp.
   - Range functions such as `pricesStarting`, `priceNextHours`, and `checkSumPrices` must work with arbitrary slot lengths and variable totals (e.g., 96 per day).
3. Scheduler logic (`PriceFetcher`) must refresh prices and emit `priceChanged` events aligned with the new 15-minute boundary.
4. Existing options (e.g., `num_hours`, `high_hours`, `hours` arguments) must stay usable:
   - Interpret them as "hours" where appropriate, but internally translate to slot counts based on duration.
   - Reject requests that are not multiples of the slot size with a clear error/log.
5. Caching must store and retrieve all slots for a day without truncation, and `PricesFetchClient.getPrices` must maintain chronological ordering.
6. Update TypeScript types and JSDoc so downstream apps can detect the slot duration (`durationMinutes`, `endsAt`, etc.).
7. Update/expand automated tests and fixtures to cover both 60-minute and 15-minute datasets.

## Data Model & API Changes
- Extend `NordpoolPrice` with `durationMinutes: number` (default 60 for historic data) and `endsAt: Moment` (derived).
- Ensure serialized cache entries include the new fields (`startsAt`, `time`, `durationMinutes`, `price`).
- Consider exporting a `PRICE_SLOT_MINUTES` helper in `PriceApi` for consumers needing the duration.

## Implementation Outline
1. **NordpoolApi (`lib/NordpoolApi.ts`)**
   - Rename `getHourlyPrices` → `getSpotPricesForDay`.
   - Parse each `multiAreaEntries` record to determine slot duration via `deliveryEnd - deliveryStart`.
   - Populate `durationMinutes` and compute `time` using `startsAt.unix()` (still seconds).
   - Guard against missing area data; log/skip entries where `entryPerArea[...]` is undefined.
2. **PricesFetchClient (`lib/PricesFetchClient.ts`)**
   - When writing to Homey store, persist `durationMinutes`.
   - While reading, default to 60 if data predates change.
   - Confirm sorting still works when there are 96 items per day; adjust `getDateRange` comment/docs.
3. **PriceApi (`lib/PriceApi.ts`)**
   - Replace hour-specific helpers with slot-aware variants:
     - Introduce `toSlotKey(moment, durationMinutes)` to compare slot starts.
     - Accept optional `slotMinutes` argument or derive from first record each time.
   - Update averages, range slicing, and comparison utilities to use slot counts calculated from requested hours (`requestedHours * 60 / slotMinutes`).
   - Fix interval checks (`moment(p.startsAt).add(1, 'hour')`) to use `durationMinutes`.
4. **PriceComparer (`lib/PriceComparer.ts`)**
   - Convert all `24` upper-bound checks to use `24 * 60 / slotMinutes`.
   - Map user-specified hour counts to slot counts and ensure validations/logging reflect hours vs slots.
   - Update any debug output to include slot duration.
5. **PriceFetcher (`lib/PriceFetcher.ts`)**
   - Allow `setFetchTime` to accept absolute seconds in a cycle and also add `setFetchIntervalMinutes` (default 15 after migration).
   - Adjust `scheduleFetchData`/`scheduleUpdatePrice` to compute next trigger relative to slot duration (legacy 60 vs new 15).
   - Ensure `onSpotPrices` recalculates the current slot using `durationMinutes`.
6. **Heating helpers (`lib/Heating.ts`)**
   - Verify assumptions hold; if any logic depends on full hours, document and adjust (e.g., consider using slot-aware checks).
7. **Tests**
   - Create new fixtures with 15-minute data and update assertions (e.g., `tests/price_data.ts` should expect 96 entries/day).
   - Add integration tests covering:
     - `NordpoolApi.parseHourlyResult` with mixed slot durations.
     - `PriceApi.currentPrice` across quarter-hour boundaries.
     - `PriceComparer` scenarios for lowest/highest comparisons with quarter-hour data.
   - Retain a legacy hourly dataset test to ensure backwards compatibility.
8. **Documentation**
   - Update README usage notes to mention slot duration handling (already flagged).
   - Document migration guidance for Homey apps (e.g., new setter for fetch interval).

## Testing Strategy
- Unit tests for each updated helper translating hours to slots.
- Regression tests ensuring cached data round-trips with `durationMinutes`.
- End-to-end test (mock `PricesFetchClient`) verifying `PriceFetcher` emits `priceChanged` four times per hour.

## Rollout Plan
1. Release as a semver-minor update while Nord Pool still returns hourly data, guarded behind configuration/feature flag if necessary.
2. Communicate the new `durationMinutes` field and scheduling behaviour to downstream Homey apps.
3. Once Nord Pool flips to 15-minute slots, remove the legacy guard if any and bump minor/major version accordingly.

## Open Questions
- Should `PriceComparer` expose new arguments that operate directly on slot counts for advanced users?
- Do any downstream consumers persist cached Hour arrays externally (requiring migration tooling)?
- Confirm whether Nord Pool ever mixes slot durations within the same day (e.g., DST transitions) and ensure parsing copes.
