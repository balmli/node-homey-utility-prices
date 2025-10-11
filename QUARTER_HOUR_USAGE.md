# Using @balmli/homey-utility-prices with 15-Minute Nord Pool Slots

This guide summarises the practical steps for Homey apps and scripts upgrading to the quarter-hour capable release described in `specs/quarter-hour-support.md`.

## What Changed
- Every spot price item now carries slot metadata: `startsAt`, `endsAt`, `durationMinutes`, `price`.
- All core helpers (`NordpoolApi`, `PricesFetchClient`, `PriceApi`, `PriceComparer`, `PriceFetcher`) respect variable slot durations.
- Fetch scheduling can run every 15 minutes (or another interval) via `PriceFetcherOptions.fetchIntervalMinutes`.

## Adopting the New Version
1. **Install the update**
   ```bash
   npm install @balmli/homey-utility-prices@latest
   ```

2. **Adjust your price consumers**
   - Treat `NordpoolPrice.time` as the slot start (Unix seconds), but prefer `startsAt`/`endsAt` for comparisons.
   - Persist the full object if you store prices yourself; downstream logic may need `durationMinutes`.

3. **Update polling cadence (Homey devices)**
   ```ts
   priceFetcher.setFetchIntervalMinutes(15); // or another value supported by Nord Pool
   priceFetcher.setFetchTime(30); // seconds into the interval to trigger
   ```
   If `setFetchIntervalMinutes` is omitted, the default is 15 minutes.

4. **Handle new comparer behaviour**
   - Helpers like `lowHoursComparer` still accept hours, but internally translate to slot counts. Ensure requested hours are multiples of the slot duration (e.g., `0.5` for 30 minutes is invalid).
   - Guard any custom code against `hoursToSlotCount` throwing when misaligned.

5. **Caching / storage**
   - `PricesFetchClient` now writes and reads the additional fields. No action needed unless you manipulate Homey store values directly; in that case, include `endsAt` and `durationMinutes`.

## Compatibility Notes
- Legacy hourly data still works; missing `durationMinutes` defaults to 60.
- If you consumed `priceFetcherOptions.fetchTime` as “seconds past the hour”, interpret it as “seconds into each fetch interval”.
- Error handling: requesting time windows not aligned with slot duration throws. Catch and adjust user input accordingly.

## Suggested Validation
- Run `npm test` (or targeted suites) after integrating to confirm automation flows still pass.
- In production, monitor the `priceChanged` event to ensure it fires four times per hour once Nord Pool migrates.

Questions? Check the detailed design in `specs/quarter-hour-support.md` or open an issue on the repo.*** End Patch
