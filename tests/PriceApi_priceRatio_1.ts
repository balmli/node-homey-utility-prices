import moment from 'moment-timezone';
import {expect} from 'chai';

import {PriceApi, NordpoolPrices} from "../lib";

const priceApi = new PriceApi();

const day = () => moment.tz('2026-12-07T00:00:00', 'Europe/Oslo');

const buildPrices = (values: number[], slotMinutes = 60): NordpoolPrices => {
    const base = day();
    return values.map((price, i) => {
        const startsAt = moment(base).add(i * slotMinutes, 'minutes');
        return {
            startsAt,
            endsAt: moment(startsAt).add(slotMinutes, 'minutes'),
            time: startsAt.unix(),
            durationMinutes: slotMinutes,
            price,
        };
    });
};

const at = (hour: number, minute = 10) => day().add(hour, 'hours').add(minute, 'minutes');

describe('PriceApi.priceRatio', function () {

    before(function () {
        moment.tz.setDefault('Europe/Oslo');
    });

    const ascending = Array.from({length: 24}, (_, i) => 1 + i * 0.1);

    it('returns 1 for the cheapest and 0 for the most expensive slot', function () {
        const prices = buildPrices(ascending);
        expect(priceApi.priceRatio(prices, at(0))).eq(1);
        expect(priceApi.priceRatio(prices, at(23))).eq(0);
    });

    it('scales linearly with the rank of the current price', function () {
        const prices = buildPrices(ascending);
        expect(priceApi.priceRatio(prices, at(1))).eq(Math.round((1 - 1 / 23) * 1000000) / 1000000);
        expect(priceApi.priceRatio(prices, at(12))).eq(Math.round((1 - 12 / 23) * 1000000) / 1000000);
    });

    it('ranks by price, not by time of day', function () {
        const descending = [...ascending].reverse();
        const prices = buildPrices(descending);
        expect(priceApi.priceRatio(prices, at(0))).eq(0);
        expect(priceApi.priceRatio(prices, at(23))).eq(1);
    });

    it('gives identical prices the same ratio', function () {
        const values = [...ascending];
        values[3] = 0.5;
        values[10] = 0.5;
        values[17] = 0.5;
        const prices = buildPrices(values);
        expect(priceApi.priceRatio(prices, at(3))).eq(1);
        expect(priceApi.priceRatio(prices, at(10))).eq(1);
        expect(priceApi.priceRatio(prices, at(17))).eq(1);
    });

    it('gives identical prices in the middle the ratio of the first matching rank', function () {
        const values = [...ascending];
        values[20] = values[5];
        values[21] = values[5];
        const prices = buildPrices(values);
        const sortedIndex = [...values].sort((a, b) => a - b).indexOf(values[5]);
        const expected = Math.round((1 - sortedIndex / 23) * 1000000) / 1000000;
        expect(priceApi.priceRatio(prices, at(5))).eq(expected);
        expect(priceApi.priceRatio(prices, at(20))).eq(expected);
        expect(priceApi.priceRatio(prices, at(21))).eq(expected);
    });

    it('works with quarter-hour prices', function () {
        const values = Array.from({length: 96}, (_, i) => 1 + i * 0.01);
        const prices = buildPrices(values, 15);
        expect(priceApi.priceRatio(prices, at(0, 5))).eq(1);
        expect(priceApi.priceRatio(prices, at(23, 50))).eq(0);
        expect(priceApi.priceRatio(prices, at(12, 0))).eq(Math.round((1 - 48 / 95) * 1000000) / 1000000);
    });

    it('returns 0 when there is no current price', function () {
        const prices = buildPrices(ascending);
        expect(priceApi.priceRatio(prices, moment(day()).add(2, 'days'))).eq(0);
    });

    it('returns 0 when there are fewer than two prices', function () {
        expect(priceApi.priceRatio([], at(0))).eq(0);
        expect(priceApi.priceRatio(buildPrices([1]), at(0))).eq(0);
    });

});
