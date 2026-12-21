import moment from 'moment-timezone';
import {
    FINANCIAL_SUPPORT_CONFIG,
    financialSupportPerKwh,
    getFinancialSupportConfig,
    priceAfterFinancialSupport,
    PriceFetcher,
} from "../lib";

const expect = require("chai").expect;

describe("Financial support (strømstøtte)", function () {

    it("has the thresholds and coverage per year", function () {
        expect(FINANCIAL_SUPPORT_CONFIG[2024]).to.deep.equal({thresholdExcl: 0.73, coverage: 0.9});
        expect(FINANCIAL_SUPPORT_CONFIG[2025]).to.deep.equal({thresholdExcl: 0.75, coverage: 0.9});
        expect(FINANCIAL_SUPPORT_CONFIG[2026]).to.deep.equal({thresholdExcl: 0.77, coverage: 0.9});
        expect(FINANCIAL_SUPPORT_CONFIG[2027]).to.deep.equal({thresholdExcl: 0.79, coverage: 0.9});
    });

    it("uses the first year before it and the last year after it", function () {
        expect(getFinancialSupportConfig(2023).thresholdExcl).to.equal(0.73);
        expect(getFinancialSupportConfig(2030).thresholdExcl).to.equal(0.79);
    });

    it("gives no support at or below the threshold", function () {
        expect(financialSupportPerKwh(0.5, 2026)).to.equal(0);
        expect(financialSupportPerKwh(0.77, 2026)).to.equal(0);
        expect(priceAfterFinancialSupport(0.7712345678, 2027)).to.equal(0.7712345678);
    });

    it("covers 90 % above the threshold of the year", function () {
        expect(financialSupportPerKwh(1.73, 2024)).to.be.closeTo(0.9, 1e-9);
        expect(financialSupportPerKwh(1.0, 2025)).to.be.closeTo(0.225, 1e-9);
        expect(financialSupportPerKwh(1.77, 2026)).to.be.closeTo(0.9, 1e-9);
        expect(financialSupportPerKwh(1.79, 2027)).to.be.closeTo(0.9, 1e-9);
        expect(priceAfterFinancialSupport(1.73, 2024)).to.equal(0.83);
        expect(priceAfterFinancialSupport(1.77, 2026)).to.equal(0.87);
        expect(priceAfterFinancialSupport(1.79, 2027)).to.equal(0.89);
    });

    it("PriceFetcher adjusts each slot by the year it starts in", function () {
        const fetcher: any = new PriceFetcher({logger: console} as any);
        fetcher.setAdjustFinancialSupport(true);
        const prices = [
            {startsAt: moment.tz('2026-12-31T23:00:00', 'Europe/Oslo'), price: 1.77},
            {startsAt: moment.tz('2027-01-01T00:00:00', 'Europe/Oslo'), price: 1.79},
            {startsAt: moment.tz('2027-01-01T01:00:00', 'Europe/Oslo'), price: 0.5},
        ];
        fetcher.adjustFinancialSupport(prices);
        expect(prices.map(p => p.price)).to.deep.equal([0.87, 0.89, 0.5]);
    });

});
