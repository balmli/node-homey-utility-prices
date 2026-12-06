# AI Agent Guide

Welcome! This document captures the minimum context an AI coding agent needs before touching `@balmli/homey-utility-prices`.

## Project Snapshot
- TypeScript sources live under `lib/`; compiled CJS + typings are emitted to `dist/`.
- Tests run with `mocha` + `tsx` (config in `.mocharc.json`). Primary entry points are `lib/NordpoolApi.ts`, `lib/PriceApi.ts`, and `lib/PriceComparer.ts`.
- The package fetches day-ahead electricity prices from Nord Pool’s Data Portal, caches data in Homey device storage, and exposes helpers for price analytics and heating automation.

## Task Workflow
1. **Inspect Before Editing**
   - Skim `lib/` and current tests to confirm assumptions.
   - Check `README.md` and `specs/quarter-hour-support.md` for background on the upcoming 15-minute slot change.
   - Avoid modifying `dist/` directly; rebuild via `npm run build` if Delivery requires it.
2. **Coding Guidelines**
   - TypeScript target: `tsconfig.json` defaults (ES2019). Stick to CommonJS module semantics.
   - Preserve existing moment-timezone usage; new dependencies require explicit justification.
   - Keep comments succinct; favour self-explanatory code.
   - Update or add tests whenever behaviour changes. Use fixtures under `tests/` or create new ones mirroring existing structure.
3. **Testing**
   - Run `npm test` before concluding major edits.
   - For targeted suites use scripts in `package.json` (e.g., `npm run test2` for `tests2/`).
4. **Hourly → 15-Minute Migration**
   - Many helpers assume exactly 24 hourly entries. When touching these areas, ensure compatibility with quarter-hour slots per the spec in `specs/quarter-hour-support.md`.
   - When adding new fields (e.g., `durationMinutes`), remember to update cache serialization and typings.
5. **Common Pitfalls**
   - `PriceFetcher.scheduleFetchData` currently requires guarding against `fetchTime` being `undefined`.
   - `PriceApi.priceRatio` should handle missing current slots gracefully (Index of `-1`).
   - Tests under `tests/` rely on deterministic moment inputs; ensure new tests use fixed timestamps.

## Done Checklist
- [ ] TypeScript compilation succeeds: `npm run build`.
- [ ] All relevant test suites pass.
- [ ] README/spec docs updated if API or observable behaviour changes.
- [ ] No unintended edits in `dist/` or unrelated files.

Happy shipping!***
