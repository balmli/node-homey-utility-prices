import moment from 'moment-timezone';
import {expect} from 'chai';

import {Currency, NordpoolApi, PriceApi, PriceComparer, NordpoolPrices} from "../lib";

const buildQuarterHourPrices = (): NordpoolPrices => {
    const base = moment.tz('2025-10-01T00:00:00', 'Europe/Oslo');
    const prices: NordpoolPrices = [];
    for (let i = 0; i < 96; i++) {
        const startsAt = moment(base).add(i * 15, 'minutes');
        const durationMinutes = 15;
        const endsAt = moment(startsAt).add(durationMinutes, 'minutes');
        prices.push({
            startsAt,
            endsAt,
            time: startsAt.unix(),
            durationMinutes,
            price: 0.10 + i * 0.001,
        });
    }
    return prices;
};

describe('Quarter hour support', function () {

    before(function () {
        moment.tz.setDefault('Europe/Oslo');
    });

    it('parses mixed slot durations', function () {
        const api = new NordpoolApi({logger: {warn: () => undefined}});
        const parseSpot = (api as any).parseSpotResult.bind(api);
        const data = {
            currency: Currency.NOK,
            multiAreaEntries: [
                {
                    deliveryStart: '2025-10-01T00:00:00Z',
                    deliveryEnd: '2025-10-01T00:15:00Z',
                    entryPerArea: {
                        'NO5': 1030
                    }
                },
                {
                    deliveryStart: '2025-10-01T00:15:00Z',
                    deliveryEnd: '2025-10-01T01:15:00Z',
                    entryPerArea: {
                        'NO5': 2060
                    }
                }
            ]
        };
        const prices = parseSpot(data, {currency: Currency.NOK, priceArea: 'Bergen'});
        expect(prices).to.have.length(2);
        expect(prices[0].durationMinutes).to.equal(15);
        expect(prices[1].durationMinutes).to.equal(60);
        expect(prices[0].endsAt.diff(prices[0].startsAt, 'minutes')).to.equal(15);
        expect(prices[1].endsAt.diff(prices[1].startsAt, 'minutes')).to.equal(60);
    });

    it('resolves current price and next hours for quarter-hour data', function () {
        const priceApi = new PriceApi();
        const prices = buildQuarterHourPrices();
        const probe = moment.tz('2025-10-01T05:07:00', 'Europe/Oslo');

        const current = priceApi.currentPrice(prices, probe);
        expect(current).to.not.be.undefined;
        expect(current!.durationMinutes).to.equal(15);
        expect(current!.startsAt.toISOString()).to.equal(moment.tz('2025-10-01T05:00:00', 'Europe/Oslo').toISOString());

        const next = priceApi.priceNextHours(prices, probe, 2);
        expect(next.length).to.equal(8);
        expect(next[0].startsAt.toISOString()).to.equal(moment.tz('2025-10-01T05:15:00', 'Europe/Oslo').toISOString());
        expect(next[next.length - 1].endsAt.toISOString()).to.equal(moment.tz('2025-10-01T07:15:00', 'Europe/Oslo').toISOString());
    });

    it('evaluates comparer logic on quarter-hour data', function () {
        const priceApi = new PriceApi();
        const comparer = new PriceComparer(priceApi);
        const prices = buildQuarterHourPrices();
        comparer.updatePrices(prices);

        const earlyState = comparer.lowHoursComparer({low_hours: 1}, {low_price: true}, moment.tz('2025-10-01T00:05:00', 'Europe/Oslo'));
        expect(earlyState).to.equal(true);

        const laterState = comparer.lowHoursComparer({low_hours: 1}, {low_price: true}, moment.tz('2025-10-01T03:05:00', 'Europe/Oslo'));
        expect(laterState).to.equal(false);
    });
});
