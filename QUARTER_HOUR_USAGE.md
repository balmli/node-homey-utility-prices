# Using @balmli/homey-utility-prices with 15-Minute Nord Pool Slots

This guide summarises the practical steps for Homey apps and scripts upgrading to the quarter-hour capable release described in `specs/quarter-hour-support.md`.

## What Changed
- Every spot price item now carries slot metadata: `startsAt`, `endsAt`, `durationMinutes`, `price`.
- All core helpers (`NordpoolApi`, `PricesFetchClient`, `PriceApi`, `PriceComparer`, `PriceFetcher`) respect variable slot durations.
- **Price fetching runs hourly** to get Nord Pool data (since prices are updated hourly).
- **Price update events fire every 15 minutes** (00:03, 15:03, 30:03, 45:03) to support quarter-hour slots.

## Adopting the New Version
1. **Install the update**
   ```bash
   npm install @balmli/homey-utility-prices@latest
   ```

2. **Adjust your price consumers**
   - Treat `NordpoolPrice.time` as the slot start (Unix seconds), but prefer `startsAt`/`endsAt` for comparisons.
   - Persist the full object if you store prices yourself; downstream logic may need `durationMinutes`.

3. **Configure fetch timing (optional)**
   ```ts
   priceFetcher.setFetchTime(30); // seconds past the hour to fetch (default: 3)
   ```
   - Fetching happens **once per hour** at the configured offset (e.g., XX:00:30 if set to 30)
   - Price update events (`priceChanged`) fire **automatically every 15 minutes** at 00:03, 15:03, 30:03, 45:03
   - No need to configure `fetchIntervalMinutes` - it has been removed for simplicity

4. **Handle new comparer behaviour**
   - Helpers like `lowHoursComparer` still accept hours, but internally translate to slot counts. Ensure requested hours are multiples of the slot duration (e.g., `0.5` for 30 minutes is invalid).
   - Guard any custom code against `hoursToSlotCount` throwing when misaligned.

5. **Caching / storage**
   - `PricesFetchClient` now writes and reads the additional fields. No action needed unless you manipulate Homey store values directly; in that case, include `endsAt` and `durationMinutes`.

## Compatibility Notes
- Legacy hourly data still works; missing `durationMinutes` defaults to 60.
- `priceFetcherOptions.fetchTime` is "seconds past the hour" (not "seconds into interval").
- Error handling: requesting time windows not aligned with slot duration throws. Catch and adjust user input accordingly.

## Fetch Schedule Details

### Price Fetching (from Nord Pool API)
- **Frequency**: Once per hour
- **Timing**: At `fetchTime` seconds past the hour (default: 3 seconds)
- **Example**: 10:00:03, 11:00:03, 12:00:03, etc.
- **Event**: Emits `prices` event with all fetched prices

### Price Updates (priceChanged event)
- **Frequency**: Four times per hour
- **Timing**: At 3 seconds after each quarter-hour
- **Example**: 10:00:03, 10:15:03, 10:30:03, 10:45:03
- **Event**: Emits `priceChanged` event with current price (Nordpool only)

## Suggested Validation
- Run `npm test` (or targeted suites) after integrating to confirm automation flows still pass.
- In production, monitor the `priceChanged` event to ensure it fires four times per hour once Nord Pool migrates.
- Verify fetch timing by checking logs for "Price Fetcher: fetch time" messages.

Questions? Check the detailed design in `specs/quarter-hour-support.md` or the bug fix documentation in `specs/price-fetcher-bugs-and-fixes.md`, or open an issue on the repo.
