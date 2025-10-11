import moment, {MomentInput} from 'moment-timezone';

import {NordpoolPrice, NordpoolPrices} from "./types";
import {calcHeating} from "./Heating";

export class PriceApi {

    private getSlotMinutes(prices: NordpoolPrices): number {
        const withDuration = prices.find(p => typeof p.durationMinutes === 'number' && p.durationMinutes > 0);
        return withDuration ? withDuration.durationMinutes : 60;
    }

    private hoursToSlotCount(hours: number, slotMinutes: number): number {
        if (hours <= 0) {
            return 0;
        }
        const totalMinutes = Math.round(hours * 60);
        if (totalMinutes % slotMinutes !== 0) {
            throw new Error(`Requested hours (${hours}) is not aligned with slot duration ${slotMinutes}`);
        }
        return totalMinutes / slotMinutes;
    }

    private alignToSlotStart(aDate: MomentInput, slotMinutes: number): moment.Moment {
        const ts = moment(aDate).startOf('minute');
        const dayStart = moment(ts).startOf('day');
        const minutes = ts.diff(dayStart, 'minutes');
        const remainder = minutes % slotMinutes;
        if (remainder === 0) {
            return ts;
        }
        return moment(ts).add(-remainder, 'minutes');
    }

    private resolveEndsAt(price: NordpoolPrice): moment.Moment {
        if (price.endsAt) {
            return moment(price.endsAt);
        }
        const duration = price.durationMinutes || 60;
        return moment(price.startsAt).add(duration, 'minutes');
    }

    private isInSlot(price: NordpoolPrice, aDate: MomentInput): boolean {
        const ts = moment(aDate);
        const endsAt = this.resolveEndsAt(price);
        return !ts.isBefore(price.startsAt) && ts.isBefore(endsAt);
    }

    toHour = (aDate: MomentInput): string => {
        return moment(aDate).startOf('hour').toISOString();
    }

    currentPrice = (prices: NordpoolPrices, aDate: MomentInput): NordpoolPrice | undefined => {
        const ts = moment(aDate);
        return prices.find(p => this.isInSlot(p, ts));
    };

    pricesStarting = (prices: NordpoolPrices, aDate: MomentInput, startHour: number, num_hours: number) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(num_hours, slotMinutes);
        const dayStart = moment(aDate).startOf('day');
        const startingAt = this.alignToSlotStart(moment(dayStart).add(startHour, 'hours'), slotMinutes);
        return prices
            .filter(p => p.startsAt.isSameOrAfter(startingAt))
            .slice(0, slotCount);
    };

    pricesSorted = (prices: NordpoolPrices, aDate: MomentInput) => {
        return this.pricesStarting(prices, aDate, 0, 24)
            .concat()
            .sort((a, b) => a.price - b.price);
    };

    priceRatio = (prices: NordpoolPrices, aDate: MomentInput) => {
        const slotsToday = this.pricesStarting(prices, aDate, 0, 24)
            .concat()
            .sort((a, b) => a.price - b.price);
        if (slotsToday.length <= 1) {
            return 0;
        }
        const current = this.currentPrice(prices, aDate);
        if (!current) {
            return 0;
        }
        const withIndex = slotsToday.findIndex(p => p.startsAt.isSame(current.startsAt));
        if (withIndex === -1) {
            return 0;
        }
        return Math.round((1 - withIndex / (slotsToday.length - 1)) * 1000000) / 1000000
    };

    priceLevels = [
        {
            code: 'VERY_CHEAP',
            eval: 'X <= 0.60',
            description: 'The price is smaller or equal to 60 % compared to average price.'
        },
        {
            code: 'CHEAP',
            eval: 'X > 0.60 && X <= 0.90',
            description: 'The price is greater than 60 % and smaller or equal to 90 % compared to average price.'
        },
        {
            code: 'NORMAL',
            eval: 'X > 0.90 && X < 1.15',
            description: 'The price is greater than 90 % and smaller than 115 % compared to average price.'
        },
        {
            code: 'EXPENSIVE',
            eval: 'X >= 1.15 && X < 1.40',
            description: 'The price is greater or equal to 115 % and smaller than 140 % compared to average price.'
        },
        {
            code: 'VERY_EXPENSIVE',
            eval: 'X >= 1.40',
            description: 'The price is greater or equal to 140 % compared to average price.'
        },
    ];

    priceLevel = (prices: NordpoolPrices, aDate: MomentInput) => {
        const price = this.currentPrice(prices, aDate);
        const averagePrice = this.averagePricesStarting(prices, aDate, 0, 24);
        if (price && averagePrice !== 0) {
            try {
                const share = price.price / averagePrice;
                for (const pl of this.priceLevels) {
                    if (eval(pl.eval.split("X").join(String(share)))) {
                        return pl;
                    }
                }
            } catch (err) {
            }
        }
    };

    priceHighLow = (prices: NordpoolPrices, aDate: MomentInput) => {
        const sorted = this.pricesSorted(prices, aDate);
        const high = sorted.length > 0 ? sorted[sorted.length - 1] : undefined;
        const low = sorted.length > 0 ? sorted[0] : undefined;
        const diffPercentage = high && low && low.price !== 0 ? (high.price - low.price) / low.price * 100 : 0;
        const diffAmount = high && low ? high.price - low.price : 0;
        return {
            high, low, diffPercentage, diffAmount
        };
    };

    priceNextHours = (prices: NordpoolPrices, aDate: MomentInput, num_hours: number) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(num_hours, slotMinutes);
        const nextSlotStart = this.alignToSlotStart(moment(aDate).add(slotMinutes, 'minutes'), slotMinutes);
        return prices
            .concat()
            .filter(p => p.startsAt.isSameOrAfter(nextSlotStart))
            .slice(0, slotCount);
    };

    // TODO: return undefined for missing average?
    averagePricesStarting = (prices: NordpoolPrices, aDate: MomentInput, startHour: number, num_hours: number): number => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(num_hours, slotMinutes);
        const dayStart = moment(aDate).startOf('day');
        const startingAt = this.alignToSlotStart(moment(dayStart).add(startHour, 'hours'), slotMinutes);
        const arr = prices
            .filter(p => p.startsAt.isSameOrAfter(startingAt))
            .slice(0, slotCount)
            .map(p => p.price);
        if (arr.length === 0) {
            return 0;
        }
        return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10000000) / 10000000;
    };

    checkAveragePrice = (price: number, averagePrice: number, below: boolean, percentage: number) => {
        return (price - averagePrice) / averagePrice * 100 * (below ? -1 : 1) > percentage;
    };

    checkLowPrice = (prices: NordpoolPrices, low_hours: number, aDate: MomentInput) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(low_hours, slotMinutes);
        return prices
            .concat()
            .sort((a, b) => a.price - b.price)
            .slice(0, slotCount)
            .filter(p => this.isInSlot(p, aDate));
    };

    checkHighPrice = (prices: NordpoolPrices, high_hours: number, aDate: MomentInput) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(high_hours, slotMinutes);
        return prices
            .concat()
            .sort((a, b) => b.price - a.price)
            .slice(0, slotCount)
            .filter(p => this.isInSlot(p, aDate));
    };

    checkHighPrice2 = (prices: NordpoolPrices, high_hours: number, aDate: MomentInput, state: any, filter = true) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(high_hours, slotMinutes);
        const slotsPerHour = Math.max(1, Math.round(60 / slotMinutes));
        const downSample = slotMinutes >= 60 ? Math.max(2, slotsPerHour) : slotsPerHour;
        return prices
            .map(p => {
                const heating = calcHeating(p.startsAt, state.atHome, state.homeOverride, state.heatingOptions);
                return {...p, heating};
            })
            .filter((p: any) => p.heating && p.heating.heating === false)
            .filter((_p: any, idx: number) => idx % downSample === 0)
            .sort((a: any, b: any) => b.price - a.price)
            .slice(0, slotCount)
            .filter(p => !filter || filter && this.isInSlot(p, aDate));
    };

    minOfHighestPrices = (prices: NordpoolPrices, num_hours: number) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(num_hours, slotMinutes);
        const arr = prices
            .concat()
            .sort((a, b) => b.price - a.price)
            .slice(0, slotCount);
        if (arr.length > 0) {
            return arr[arr.length - 1];
        }
    };

    maxOfLowestPrices = (prices: NordpoolPrices, num_hours: number) => {
        const slotMinutes = this.getSlotMinutes(prices);
        const slotCount = this.hoursToSlotCount(num_hours, slotMinutes);
        const arr = prices
            .concat()
            .sort((a, b) => a.price - b.price)
            .slice(0, slotCount);
        if (arr.length > 0) {
            return arr[arr.length - 1];
        }
    };

    pricesAmongLowest = (prices: NordpoolPrices, aDate: MomentInput, startHour: number, numHours: number, numLowestHours: number) => {
        // Finds prices starting at 00:00 today
        const pricesToday = this.pricesStarting(prices, aDate, 0, 24);
        if (pricesToday.length === 0) {
            return false;
        }

        // Maximum price of lowest hours today
        const maxOfPeriodToday = this.maxOfLowestPrices(pricesToday, numLowestHours);

        // X following prices
        const pricesFollowing = this.pricesStarting(prices, aDate, startHour, numHours);
        if (pricesFollowing.length === 0) {
            return false;
        }

        // Maximum price of X following prices
        const maxOfFollowing = this.maxOfLowestPrices(pricesFollowing, numHours);

        return !!maxOfPeriodToday && !!maxOfFollowing && maxOfFollowing.price <= maxOfPeriodToday.price;
    }

    pricesAmongHighest = (prices: NordpoolPrices, aDate: MomentInput, startHour: number, numHours: number, numHighestHours: number) => {
        // Finds prices starting at 00:00 today
        const pricesToday = this.pricesStarting(prices, aDate, 0, 24);
        if (pricesToday.length === 0) {
            return false;
        }

        // Minimum price of highest hours today
        const minOfPeriodToday = this.minOfHighestPrices(pricesToday, numHighestHours);

        // X following prices
        const pricesFollowing = this.pricesStarting(prices, aDate, startHour, numHours);
        if (pricesFollowing.length === 0) {
            return false;
        }

        // Minimum price of X following prices
        const minOfFollowing = this.minOfHighestPrices(pricesFollowing, numHours);

        return !!minOfPeriodToday && !!minOfFollowing && minOfFollowing.price >= minOfPeriodToday.price;
    }

    daysPeriod = (aDate: MomentInput, start: number | string, end: number | string) => {
        let startHour;
        let endHour;
        if (typeof start === 'string') {
            const
                starts = start.split(':');
            startHour = parseInt(starts[0]) + parseInt(starts[1]) / 60;
        } else {
            startHour = start;
        }
        if (typeof end === 'string') {
            const ends = end.split(':');
            endHour = parseInt(ends[0]) + parseInt(ends[1]) / 60;
        } else {
            endHour = end;
        }
        if (startHour === endHour) {
            endHour += 24;
        }

        let startTs = moment(aDate).startOf('day').add(startHour, 'hour').startOf('minute');
        let endTs = moment(aDate).startOf('day').add(endHour, 'hour').startOf('minute');

        if (startHour >= endHour) {
            if (moment(aDate).isSameOrBefore(endTs)) {
                startTs.add(-1, 'day');
            } else {
                endTs.add(1, 'day');
            }
        }

        return {startTs, endTs};
    }

    pricesLowestInPeriod = (prices: NordpoolPrices, aDate: MomentInput, startingAt: MomentInput, endingAt: MomentInput, numLowestHours: number) => {
        if (!this.inPeriod(aDate, startingAt, endingAt)) {
            return false;
        }

        // Finds prices in period
        const pricesInPeriod = prices
            .concat()
            .filter(p => p.startsAt.isSameOrAfter(startingAt)
                && p.startsAt.isBefore(endingAt));
        if (pricesInPeriod.length === 0) {
            // No prices
            return false;
        }

        // Maximum price of the lowest
        const maxOfPeriod = this.maxOfLowestPrices(pricesInPeriod, numLowestHours);

        const current = this.currentPrice(prices, aDate);

        return !!maxOfPeriod && !!current && current.price <= maxOfPeriod.price;
    }

    inPeriod = (aDate: MomentInput, startingAt: MomentInput, endingAt: MomentInput): boolean => {
        return !moment(aDate).isBefore(startingAt) && !moment(aDate).isAfter(endingAt);
    }

    pricesHighestInPeriod = (prices: NordpoolPrices, aDate: MomentInput, startingAt: MomentInput, endingAt: MomentInput, numHighestHours: number) => {
        if (!this.inPeriod(aDate, startingAt, endingAt)) {
            return false;
        }

        // Finds prices in period
        const pricesInPeriod = prices
            .concat()
            .filter(p => p.startsAt.isSameOrAfter(startingAt)
                && p.startsAt.isBefore(endingAt));
        if (pricesInPeriod.length === 0) {
            // No prices
            return false;
        }

        // Minimum price of the highest
        const minOfPeriod = this.minOfHighestPrices(pricesInPeriod, numHighestHours);

        const current = this.currentPrice(prices, aDate);

        return !!minOfPeriod && !!current && current.price >= minOfPeriod.price;
    }

    checkSumPrices = (prices: NordpoolPrices, aDate: MomentInput, startingAt: MomentInput, endingAt: MomentInput, hours: number, low = true) => {
        if (!this.inPeriod(aDate, startingAt, endingAt)) {
            return false;
        }

        const pricesInPeriod = prices
            .filter(p => p.startsAt.isSameOrAfter(startingAt)
                && p.startsAt.isBefore(endingAt));
        if (pricesInPeriod.length === 0) {
            // No prices
            return false;
        }

        const slotMinutes = this.getSlotMinutes(pricesInPeriod);
        const slotCount = this.hoursToSlotCount(hours, slotMinutes);
        if (slotCount === 0 || pricesInPeriod.length < slotCount) {
            return false;
        }

        const sumPrices = [];
        for (let a = 0; a <= pricesInPeriod.length - slotCount; a++) {
            const val = {
                startsAt: moment(pricesInPeriod[a].startsAt),
                endsAt: moment(pricesInPeriod[a].startsAt).add(slotCount * slotMinutes, 'minutes'),
                price: 0
            }
            for (let b = 0; b < slotCount; b++) {
                val.price += pricesInPeriod[a + b].price;
            }
            sumPrices.push(val);
        }

        const arr = low ?
            sumPrices
                .sort((a, b) => a.price - b.price) :
            sumPrices
                .sort((a, b) => b.price - a.price);

        if (arr.length > 0
            && moment(aDate).isSameOrAfter(arr[0].startsAt)
            && moment(aDate).isBefore(arr[0].endsAt)
        ) {
            return arr[0];
        }
    }

    currentPriceLowerThanNext = (prices: NordpoolPrices, aDate: MomentInput, numHours: number) => {
        const pricesFollowing = this.priceNextHours(prices, aDate, numHours);
        if (pricesFollowing.length === 0) {
            return false;
        }

        const minOfPeriod = this.minOfHighestPrices(pricesFollowing, numHours);

        const current = this.currentPrice(prices, aDate);

        return !!minOfPeriod && !!current && current.price <= minOfPeriod.price;
    }

    currentPriceHigherThanNext = (prices: NordpoolPrices, aDate: MomentInput, numHours: number) => {
        const pricesFollowing = this.priceNextHours(prices, aDate, numHours);
        if (pricesFollowing.length === 0) {
            return false;
        }

        const maxOfPeriod = this.maxOfLowestPrices(pricesFollowing, numHours);

        const current = this.currentPrice(prices, aDate);

        return !!maxOfPeriod && !!current && current.price >= maxOfPeriod.price;
    }

}
