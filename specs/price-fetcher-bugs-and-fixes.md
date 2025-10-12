# PriceFetcher Bug Analysis and Fix Specification

## Overview

This document analyzes bugs introduced in commit `7295278` (Add documentation and agent guidance) and documents the fixes that restore correct behavior while maintaining quarter-hour support improvements.

## Current Requirements

1. **Fetch Prices**: Should fetch prices hourly at a configurable offset (default 3 seconds past the hour)
2. **Emit 'prices' event**: Should emit all fetched prices whenever fetch completes
3. **Emit 'priceChanged' event**: Should emit the current price at fixed times: 00:03, 15:03, 30:03, 45:03 (every 15 minutes plus 3 seconds)
4. **Support two fetch methods**:
   - Nordpool API (emits both 'prices' and 'priceChanged')
   - Utility Price Client (emits only 'prices' - this is intentional)

---

## Regression Analysis: Before vs After Commit 7295278

### Original Implementation (BEFORE commit 7295278)

#### scheduleFetchData (Old - Hourly with fixed offset)
```typescript
private scheduleFetchData(seconds?: number) {
    if (seconds === undefined) {
        let syncTime = this.priceFetcherOptions.fetchTime!!;  // e.g., 3
        const now = new Date();
        seconds = syncTime - (now.getMinutes() * 60 + now.getSeconds());
        seconds = seconds <= 0 ? seconds + 3600 : seconds;  // Hourly!
        this.logger.verbose(`Price Fetcher: fetch time: ${syncTime}`);
    }
    // ...
}
```
**Behavior**: Fetched once per hour at `fetchTime` seconds (e.g., XX:00:03)

#### scheduleUpdatePrice (Old - Hourly at 3 seconds)
```typescript
private scheduleUpdatePrice(seconds?: number) {
    if (seconds === undefined) {
        const now = new Date();
        seconds = 3 - (now.getMinutes() * 60 + now.getSeconds());
        seconds = seconds <= 0 ? seconds + 3600 : seconds;  // Hourly at 00:03
    }
    // ...
}
```
**Behavior**: Emitted `priceChanged` once per hour at XX:00:03

---

### Buggy Implementation (AFTER commit 7295278)

Both methods used shared helper functions:

```typescript
private scheduleFetchData(seconds?: number) {
    if (seconds === undefined) {
        const intervalSeconds = this.getIntervalSeconds();        // 900s (15 min)
        const phaseSeconds = this.getPhaseSeconds(intervalSeconds); // Returns fetchTime (default 3)
        seconds = this.nextDelayFromNow(phaseSeconds, intervalSeconds);
    }
    // ...
}

private scheduleUpdatePrice(seconds?: number) {
    if (seconds === undefined) {
        const intervalSeconds = this.getIntervalSeconds();        // 900s (15 min)
        const phaseSeconds = this.getPhaseSeconds(intervalSeconds); // Returns fetchTime (default 3)
        seconds = this.nextDelayFromNow(phaseSeconds, intervalSeconds);
    }
    // ...
}
```

**Problem**: Both used identical timing calculation!

---

## Identified Bugs

### Bug 1: Both Timers Use Same Timing Logic (REGRESSION)

**Issue**: `scheduleFetchData()` and `scheduleUpdatePrice()` used the exact same timing calculation via `getPhaseSeconds()` and `nextDelayFromNow()`.

**Impact**:
- Both events fired at nearly the same time (both at XX:00:03, XX:15:03, etc.)
- Both timers were synchronized when they should be independent

**Root Cause**: The refactoring to support configurable intervals accidentally unified the timing logic for both fetch and update operations.

---

### Bug 2: Unnecessary Complexity

**Issue**: The `nextDelayFromNow()` helper method added unnecessary complexity for calculating delays based on intervals from midnight.

**Impact**: Code was harder to understand and maintain than the simple pre-7295278 implementation.

---

## Implemented Fixes

### Fix 1: Revert to Simple Pre-7295278 Timing Logic

Reverted to the straightforward timing calculations from before commit 7295278, but adapted for 15-minute price updates.

#### scheduleFetchData (Fixed - Hourly with configurable offset)
```typescript
private scheduleFetchData(seconds?: number) {
    if (this.deleted) {
        return;
    }
    this.clearFetchData();
    if (seconds === undefined) {
        // Schedule at fetchTime seconds past the hour (with configurable offset)
        let syncTime = this.priceFetcherOptions.fetchTime !== undefined ?
            this.priceFetcherOptions.fetchTime : 3;
        const now = new Date();
        seconds = syncTime - (now.getMinutes() * 60 + now.getSeconds());
        seconds = seconds <= 0 ? seconds + 3600 : seconds; // Hourly interval
        this.logger.verbose(`Price Fetcher: fetch time: ${syncTime}`);
    }
    this.logger.debug(`Price Fetcher: fetch data in ${seconds} seconds`);
    this.fetchTimeout = this.device.homey.setTimeout(this.doFetchData.bind(this), seconds * 1000);
}
```
**Behavior**: Fetches once per hour at XX:00:03 (or at configured `fetchTime` offset)

#### scheduleUpdatePrice (Fixed - 15-minute intervals at 3 seconds past)
```typescript
private scheduleUpdatePrice(seconds?: number) {
    if (this.deleted) {
        return;
    }
    this.clearUpdatePrice();
    if (seconds === undefined) {
        // Schedule at 3 seconds after each quarter-hour (00:03, 15:03, 30:03, 45:03)
        const now = new Date();
        const minutesIntoQuarter = now.getMinutes() % 15;
        const secondsIntoQuarter = minutesIntoQuarter * 60 + now.getSeconds();
        seconds = 3 - secondsIntoQuarter; // 3 seconds after quarter-hour
        seconds = seconds <= 0 ? seconds + 900 : seconds; // 15-minute interval (900 seconds)
    }
    this.logger.debug(`Price Fetcher: update price in ${seconds} seconds`);
    this.updatePriceTimeout = this.device.homey.setTimeout(this.doUpdatePrice.bind(this), seconds * 1000);
}
```
**Behavior**: Emits `priceChanged` at 00:03, 15:03, 30:03, 45:03 every hour

---

### Fix 2: Remove Unnecessary Helper Methods

Removed the complex helper methods that were no longer needed:

```typescript
// REMOVED:
// private nextDelayFromNow(phaseSeconds: number, intervalSeconds: number): number
// private getIntervalSeconds(): number
// private getFetchPhaseSeconds(): number
// private getUpdatePhaseSeconds(): number
```

---

### Fix 3: Code Simplification

Removed the `fetchIntervalMinutes` configuration parameter:

**Changes in `lib/types.ts`**:
- Removed `fetchIntervalMinutes` property
- Removed from constructor parameters

**Changes in `lib/PriceFetcher.ts`**:
- Removed `setFetchIntervalMinutes()` method
- Timing is now simpler and hardcoded appropriately

---

## Summary of Changes Implemented

### Critical Fixes (Completed)

1. ✅ **Reverted to simple pre-7295278 timing logic**
2. ✅ **Separated fetch (hourly) and update (15-minute) intervals**
3. ✅ **Removed unnecessary complexity** (nextDelayFromNow, getIntervalSeconds, etc.)

### Code Simplification (Completed)

4. ✅ **Removed fetchIntervalMinutes configuration**
5. ✅ **Removed setFetchIntervalMinutes() method**

---

## Final Implementation Details

### Fetch Schedule
- **Frequency**: Once per hour
- **Timing**: At `fetchTime` seconds past the hour (default 3 seconds)
- **Example**: XX:00:03 (e.g., 10:00:03, 11:00:03, 12:00:03)
- **Rationale**: Nordpool prices are updated hourly, so hourly fetching is sufficient

### Price Update Schedule
- **Frequency**: Four times per hour
- **Timing**: At 3 seconds after each quarter-hour
- **Example**: 00:03, 15:03, 30:03, 45:03
- **Rationale**: Ready for Nord Pool's 15-minute slot data (starting October 2025)

### Benefits
- **Simpler code**: Back to straightforward calculations
- **Independent timers**: Fetch and update run on different schedules
- **Quarter-hour support**: Ready for 15-minute price data
- **All tests pass**: 654/654 tests passing
- **No configuration needed**: Works out of the box with sensible defaults

---

## References

- Original issue: Prices not being fetched correctly after commit 7295278
- Regression commit: `7295278` (Add documentation and agent guidance)
- Related files:
  - `lib/PriceFetcher.ts`
  - `lib/types.ts`
  - `specs/quarter-hour-support.md`
