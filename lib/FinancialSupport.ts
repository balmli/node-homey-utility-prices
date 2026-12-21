/**
 * Strømstøtte (financial support for households) rules per calendar year.
 *
 * Add a new entry here when the rules for a new year are decided; nothing else needs changing.
 * Source: https://www.fortum.com/no/strom/blogg/endringer-for-stromkunder-i-2027
 */
export interface FinancialSupportYearConfig {
    /** Threshold in NOK/kWh excl. VAT. Support is given for the part of the spot price above it. */
    thresholdExcl: number;
    /** Share of the spot price above the threshold that is covered, 0-1 (0.9 = 90 %). */
    coverage: number;
}

export const FINANCIAL_SUPPORT_CONFIG: Record<number, FinancialSupportYearConfig> = {
    2024: {thresholdExcl: 0.73, coverage: 0.9},
    2025: {thresholdExcl: 0.75, coverage: 0.9},
    2026: {thresholdExcl: 0.77, coverage: 0.9},
    2027: {thresholdExcl: 0.79, coverage: 0.9},
};

/**
 * Config for a year. Years before the first configured year use the first; years after the last use the last
 * (the rules are set one year at a time, so keep using the latest known rules until a new year is added).
 */
export const getFinancialSupportConfig = (year: number): FinancialSupportYearConfig => {
    const years = Object.keys(FINANCIAL_SUPPORT_CONFIG).map(Number).sort((a, b) => a - b);
    const match = [...years].reverse().find(y => y <= year) ?? years[0];
    return FINANCIAL_SUPPORT_CONFIG[match];
};

/** Support in NOK/kWh excl. VAT for a spot price (NOK/kWh excl. VAT) in the given year. */
export const financialSupportPerKwh = (priceExcl: number, year: number): number => {
    const {thresholdExcl, coverage} = getFinancialSupportConfig(year);
    return Math.max(coverage * (priceExcl - thresholdExcl), 0);
};

/**
 * Spot price (NOK/kWh excl. VAT) after support in the given year, rounded to 7 decimals.
 * Prices at or below the threshold are returned unchanged.
 */
export const priceAfterFinancialSupport = (priceExcl: number, year: number): number => {
    const support = financialSupportPerKwh(priceExcl, year);
    return support > 0 ? Math.round((priceExcl - support) * 10000000) / 10000000 : priceExcl;
};
