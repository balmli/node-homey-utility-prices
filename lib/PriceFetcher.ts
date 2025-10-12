import EventEmitter from "events";
import moment from 'moment-timezone';

import {Device} from "homey";

import {UtilityBillApi} from "@balmli/homey-utility-prices-client";

import {NordpoolOptions, NordpoolPrices, PriceFetcherMethod, PriceFetcherOptions} from "./types";
import {PriceApi} from "./PriceApi";
import {PricesFetchClient} from "./PricesFetchClient";

export class PriceFetcher extends EventEmitter {

    private logger: any;
    private priceApi = new PriceApi()
    private pricesFetchClient: PricesFetchClient;
    private device: Device;
    private utilityBillApi?: UtilityBillApi;
    private priceFetcherOptions = new PriceFetcherOptions({});

    private forcePriceUpdate?: boolean;
    private fetchTimeout?: NodeJS.Timeout;
    private updatePriceTimeout?: NodeJS.Timeout;
    private deleted?: boolean;

    constructor({logger, pricesFetchClient, device, utilityBillApi}: {
        logger: any,
        pricesFetchClient: PricesFetchClient,
        device: Device,
        utilityBillApi?: UtilityBillApi,
    }) {
        super();
        this.logger = logger;
        this.pricesFetchClient = pricesFetchClient;
        this.device = device;
        this.utilityBillApi = utilityBillApi;
    }

    start() {
        this.forcePriceUpdate = true;
        this.scheduleFetchData(3);
    }

    stop() {
        this.clearFetchData();
        this.clearUpdatePrice();
    }

    destroy() {
        this.deleted = true;
        this.stop();
    }

    setNordpoolOptions(nordpoolOptions: NordpoolOptions) {
        this.priceFetcherOptions.nordpoolOptions = nordpoolOptions;
    }

    setFetchTime(fetchTime: number) {
        this.priceFetcherOptions.fetchTime = fetchTime;
    }

    setFetchMethod(fetchMethod: PriceFetcherMethod) {
        this.priceFetcherOptions.fetchMethod = fetchMethod;
    }

    setAdjustFinancialSupport(adjustFinancialSupport: boolean) {
        this.priceFetcherOptions.adjustFinancialSupport = adjustFinancialSupport;
    }

    setFetchMonthlyAverage(fetchMonthlyAverage: boolean) {
        this.priceFetcherOptions.fetchMonthlyAverage = fetchMonthlyAverage;
    }

    private clearFetchData() {
        if (this.fetchTimeout) {
            this.device.homey.clearTimeout(this.fetchTimeout);
            this.fetchTimeout = undefined;
        }
    }

    private scheduleFetchData(seconds?: number) {
        if (this.deleted) {
            return;
        }
        this.clearFetchData();
        if (seconds === undefined) {
            // Schedule at fetchTime seconds past the hour (with random offset)
            let syncTime = this.priceFetcherOptions.fetchTime !== undefined ? this.priceFetcherOptions.fetchTime : 3;
            const now = new Date();
            seconds = syncTime - (now.getMinutes() * 60 + now.getSeconds());
            seconds = seconds <= 0 ? seconds + 3600 : seconds; // Hourly interval
            this.logger.verbose(`Price Fetcher: fetch time: ${syncTime}`);
        }
        this.logger.debug(`Price Fetcher: fetch data in ${seconds} seconds`);
        this.fetchTimeout = this.device.homey.setTimeout(this.doFetchData.bind(this), seconds * 1000);
    }

    private async doFetchData() {
        if (this.deleted) {
            return;
        }
        try {
            this.clearFetchData();
            if (this.forcePriceUpdate) {
                this.clearUpdatePrice();
            }

            const {fromDate, toDate, options} = this.getFetchParameters();

            if (this.priceFetcherOptions.fetchMethod == PriceFetcherMethod.nordpool) {
                const prices = await this.pricesFetchClient.fetchSpotPricesInRange(this.device, fromDate, toDate, options, false);
                this.adjustFinancialSupport(prices);
                this.emit('prices', prices);
                this.logger.verbose(`Price Fetcher: fetched prices from Nordpool: ${prices.length}`)
            } else if (this.priceFetcherOptions.fetchMethod == PriceFetcherMethod.utilityPriceClient) {
                if (!!this.utilityBillApi) {
                    const pricesUtilityBill = await this.utilityBillApi.fetchPrices();
                    const prices = pricesUtilityBill ? pricesUtilityBill.map((p: any) => {
                        const startsAt = moment(p.time * 1000);
                        const durationMinutes = typeof p.durationMinutes === 'number' && p.durationMinutes > 0 ? p.durationMinutes : 60;
                        const endsAt = moment(startsAt).add(durationMinutes, 'minutes');
                        return {
                            startsAt,
                            endsAt,
                            time: startsAt.unix(),
                            durationMinutes,
                            price: p.price,
                        }
                    }) : undefined;
                    this.emit('prices', prices);
                    this.logger.verbose(`Price Fetcher: fetched prices from Utility Bill app: ${prices.length}`)
                } else {
                    this.logger.error(`Price Fetcher: utilityBillApi has not been initialized`);
                }
            }

            if (this.priceFetcherOptions.fetchMonthlyAverage) {
                const monthlyAverage = await this.pricesFetchClient.fetchMonthlyAverage(this.device, moment(), options);
                this.logger.verbose('monthlyAverage: ', monthlyAverage);
                this.emit('monthlyAverage', monthlyAverage);
            }
        } catch (err) {
            this.logger.error(err);
        } finally {
            this.scheduleFetchData();
            if (this.forcePriceUpdate) {
                this.forcePriceUpdate = false;
                this.scheduleUpdatePrice(1);
            }
        }
    }

    private clearUpdatePrice() {
        if (this.updatePriceTimeout) {
            this.device.homey.clearTimeout(this.updatePriceTimeout);
            this.updatePriceTimeout = undefined;
        }
    }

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

    private async doUpdatePrice() {
        if (this.deleted) {
            return;
        }
        try {
            this.clearUpdatePrice();
            if (this.priceFetcherOptions.fetchMethod == PriceFetcherMethod.nordpool) {
                const {fromDate, toDate, options} = this.getFetchParameters();
                const prices = this.pricesFetchClient.getPrices(this.device, fromDate, toDate, options);
                this.adjustFinancialSupport(prices);
                await this.onSpotPrices(prices);
            }
        } catch (err) {
            this.logger.error(err);
        } finally {
            this.scheduleUpdatePrice();
        }
    }

    private async onSpotPrices(prices: NordpoolPrices) {
        try {
            if (prices.length > 0) {
                const localTime = moment();
                const currentPrice = this.priceApi.currentPrice(prices, localTime);
                if (currentPrice) {
                    this.logger.verbose('Price Fetcher: current price:', currentPrice.price);
                    this.emit('priceChanged', currentPrice);
                }
            }
        } catch (err) {
            this.logger.error(err);
        }
    }

    private adjustFinancialSupport(prices: NordpoolPrices): void {
        if (this.priceFetcherOptions.adjustFinancialSupport) {
            for (const price of prices) {
                if (price.price > 0.73) {
                    price.price = Math.round((0.73 + (price.price - 0.73) * 0.1) * 10000000) / 10000000;
                }
            }
        }
    }

    private getFetchParameters() {
        const fromDate = moment().add(this.priceFetcherOptions.prevDays * -1, 'day');
        const toDate = moment().add(this.priceFetcherOptions.nextDays, 'day');
        const options = this.priceFetcherOptions.nordpoolOptions!;
        return {fromDate, toDate, options}
    }
}
