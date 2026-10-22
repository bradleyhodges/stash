import type { Dayjs, PluginFunc } from "dayjs";

/** A weekday as returned by Day.js's `day()` method (Sunday through Saturday). */
export type BusinessWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Configuration accepted when installing the business-days plugin. */
export interface BusinessDaysPluginOptions {
    /** Dates that should be treated as non-working days. */
    holidays?: readonly string[];
    /** Day.js format used to compare dates with `holidays`. */
    holidayFormat?: string;
    /** Dates that should be treated as working days, including weekends. */
    additionalWorkingDays?: readonly string[];
    /** Day.js format used to compare dates with `additionalWorkingDays`. */
    additionalWorkingDayFormat?: string;
    /** Working weekdays. Defaults to Monday through Friday. */
    workingWeekdays?: readonly BusinessWeekday[];
}

/** Methods added to every Day.js instance by the business-days plugin. */
export interface BusinessDaysPluginInstance {
    /** Whether this date is configured as a holiday. */
    isHoliday(): boolean;
    /** Whether this date is configured as an additional working day. */
    isAdditionalWorkingDay(): boolean;
    /** Whether this date is a working weekday or an additional working day. */
    isBusinessDay(): boolean;
    /** Return a new instance moved by the requested number of business days. */
    businessDaysAdd(days: number): Dayjs;
    /** Return a new instance moved back by the requested number of business days. */
    businessDaysSubtract(days: number): Dayjs;
    /** Return the signed number of business days between this date and `date`. */
    businessDiff(date: Dayjs): number;
    /** Return the next business day. */
    nextBusinessDay(): Dayjs;
    /** Return the previous business day. */
    prevBusinessDay(): Dayjs;
    /** Return all business days in this instance's month. */
    businessDaysInMonth(): Dayjs[];
    /** Return the last business day in this instance's month, if one exists. */
    lastBusinessDayOfMonth(): Dayjs | undefined;
    /** Return the month's business days grouped into calendar weeks ending Friday. */
    businessWeeksInMonth(): Dayjs[][];
}

/** Static configuration methods added to the Day.js factory. */
export interface BusinessDaysPluginStatic {
    getWorkingWeekdays(): readonly BusinessWeekday[];
    setWorkingWeekdays(workingWeekdays: readonly BusinessWeekday[]): void;
    getHolidays(): readonly string[];
    setHolidays(holidays: readonly string[]): void;
    getHolidayFormat(): string | undefined;
    setHolidayFormat(holidayFormat: string): void;
    getAdditionalWorkingDays(): readonly string[];
    setAdditionalWorkingDays(additionalWorkingDays: readonly string[]): void;
    getAdditionalWorkingDayFormat(): string | undefined;
    setAdditionalWorkingDayFormat(format: string): void;
}

declare module "dayjs" {
    interface Dayjs extends BusinessDaysPluginInstance {}

    export function getWorkingWeekdays(): ReturnType<
        BusinessDaysPluginStatic["getWorkingWeekdays"]
    >;
    export function setWorkingWeekdays(
        ...args: Parameters<BusinessDaysPluginStatic["setWorkingWeekdays"]>
    ): void;
    export function getHolidays(): ReturnType<
        BusinessDaysPluginStatic["getHolidays"]
    >;
    export function setHolidays(
        ...args: Parameters<BusinessDaysPluginStatic["setHolidays"]>
    ): void;
    export function getHolidayFormat(): ReturnType<
        BusinessDaysPluginStatic["getHolidayFormat"]
    >;
    export function setHolidayFormat(
        ...args: Parameters<BusinessDaysPluginStatic["setHolidayFormat"]>
    ): void;
    export function getAdditionalWorkingDays(): ReturnType<
        BusinessDaysPluginStatic["getAdditionalWorkingDays"]
    >;
    export function setAdditionalWorkingDays(
        ...args: Parameters<
            BusinessDaysPluginStatic["setAdditionalWorkingDays"]
        >
    ): void;
    export function getAdditionalWorkingDayFormat(): ReturnType<
        BusinessDaysPluginStatic["getAdditionalWorkingDayFormat"]
    >;
    export function setAdditionalWorkingDayFormat(
        ...args: Parameters<
            BusinessDaysPluginStatic["setAdditionalWorkingDayFormat"]
        >
    ): void;
}

/**
 * A plugin for dayjs that adds business days functionality.
 *
 * @param options - The options for the business days plugin.
 * @param dayjsClass - The dayjs instance to extend.
 * @param dayjsFactory - The dayjs instance factory used to extend the dayjs instance.
 *
 * @link https://github.com/calcom/cal.diy/blob/main/packages/dayjs/plugins/business-days-plugin.ts
 */
const BusinessDaysPlugin: PluginFunc<BusinessDaysPluginOptions> = (
    options = {},
    dayjsClass,
    dayjsFactory,
) => {
    const defaultWorkingWeekdays: readonly BusinessWeekday[] = [1, 2, 3, 4, 5];

    dayjsFactory.getWorkingWeekdays = (): readonly BusinessWeekday[] =>
        options.workingWeekdays || defaultWorkingWeekdays;

    dayjsFactory.setWorkingWeekdays = (
        workingWeekdays: readonly BusinessWeekday[],
    ): void => {
        options.workingWeekdays = workingWeekdays;
    };

    dayjsFactory.getHolidays = (): readonly string[] => options.holidays || [];

    dayjsFactory.setHolidays = (holidays: readonly string[]): void => {
        options.holidays = holidays;
    };

    dayjsFactory.getHolidayFormat = (): string | undefined =>
        options.holidayFormat;

    dayjsFactory.setHolidayFormat = (holidayFormat: string): void => {
        options.holidayFormat = holidayFormat;
    };

    dayjsFactory.getAdditionalWorkingDays = (): readonly string[] =>
        options.additionalWorkingDays || [];

    dayjsFactory.setAdditionalWorkingDays = (
        additionalWorkingDays: readonly string[],
    ): void => {
        options.additionalWorkingDays = additionalWorkingDays;
    };

    dayjsFactory.getAdditionalWorkingDayFormat = (): string | undefined =>
        options.additionalWorkingDayFormat;

    dayjsFactory.setAdditionalWorkingDayFormat = (
        additionalWorkingDayFormat: string,
    ): void => {
        options.additionalWorkingDayFormat = additionalWorkingDayFormat;
    };

    dayjsClass.prototype.isHoliday = function (this: Dayjs): boolean {
        if (!options.holidays) {
            return false;
        }
        if (options.holidays.includes(this.format(options.holidayFormat))) {
            return true;
        }

        return false;
    };

    dayjsClass.prototype.isBusinessDay = function (this: Dayjs): boolean {
        const workingWeekdays =
            options.workingWeekdays || defaultWorkingWeekdays;

        if (this.isHoliday()) {
            return false;
        }
        if (this.isAdditionalWorkingDay()) {
            return true;
        }
        if (workingWeekdays.includes(this.day() as BusinessWeekday)) {
            return true;
        }

        return false;
    };

    dayjsClass.prototype.isAdditionalWorkingDay = function (
        this: Dayjs,
    ): boolean {
        if (!options.additionalWorkingDays) {
            return false;
        }
        if (
            options.additionalWorkingDays.includes(
                this.format(options.additionalWorkingDayFormat),
            )
        ) {
            return true;
        }

        return false;
    };

    dayjsClass.prototype.businessDaysAdd = function (
        this: Dayjs,
        days: number,
    ): Dayjs {
        const numericDirection = days < 0 ? -1 : 1;
        let currentDay = this.clone();
        let daysRemaining = Math.abs(days);

        while (daysRemaining > 0) {
            currentDay = currentDay.add(numericDirection, `d`);

            if (currentDay.isBusinessDay()) {
                daysRemaining -= 1;
            }
        }

        return currentDay;
    };

    dayjsClass.prototype.businessDaysSubtract = function (
        this: Dayjs,
        days: number,
    ): Dayjs {
        let currentDay = this.clone();

        currentDay = currentDay.businessDaysAdd(days * -1);

        return currentDay;
    };

    dayjsClass.prototype.businessDiff = function (
        this: Dayjs,
        date: Dayjs,
    ): number {
        const day1 = this.clone();
        const day2 = date.clone();

        const isPositiveDiff = day1 >= day2;
        let start = isPositiveDiff ? day2 : day1;
        const end = isPositiveDiff ? day1 : day2;

        let daysBetween = 0;

        if (start.isSame(end)) {
            return daysBetween;
        }

        while (start < end) {
            if (start.isBusinessDay()) {
                daysBetween += 1;
            }

            start = start.add(1, `d`);
        }

        return isPositiveDiff ? daysBetween : -daysBetween;
    };

    dayjsClass.prototype.nextBusinessDay = function (this: Dayjs): Dayjs {
        const searchLimit = 7;
        let currentDay = this.clone();

        let loopIndex = 1;
        while (loopIndex < searchLimit) {
            currentDay = currentDay.add(1, `day`);

            if (currentDay.isBusinessDay()) {
                break;
            }
            loopIndex += 1;
        }

        return currentDay;
    };

    dayjsClass.prototype.prevBusinessDay = function (this: Dayjs): Dayjs {
        const searchLimit = 7;
        let currentDay = this.clone();

        let loopIndex = 1;
        while (loopIndex < searchLimit) {
            currentDay = currentDay.subtract(1, `day`);

            if (currentDay.isBusinessDay()) {
                break;
            }
            loopIndex += 1;
        }

        return currentDay;
    };

    dayjsClass.prototype.businessDaysInMonth = function (this: Dayjs): Dayjs[] {
        if (!this.isValid()) {
            return [];
        }

        let currentDay = this.clone().startOf(`month`);
        const monthEnd = this.clone().endOf(`month`);
        const businessDays: Dayjs[] = [];
        let monthComplete = false;

        while (!monthComplete) {
            if (currentDay.isBusinessDay()) {
                businessDays.push(currentDay.clone());
            }

            currentDay = currentDay.add(1, `day`);

            if (currentDay.isAfter(monthEnd)) {
                monthComplete = true;
            }
        }

        return businessDays;
    };

    dayjsClass.prototype.lastBusinessDayOfMonth = function (
        this: Dayjs,
    ): Dayjs | undefined {
        const businessDays = this.businessDaysInMonth();
        const lastBusinessDay = businessDays[businessDays.length - 1];
        return lastBusinessDay;
    };

    dayjsClass.prototype.businessWeeksInMonth = function (
        this: Dayjs,
    ): Dayjs[][] {
        if (!this.isValid()) {
            return [];
        }

        let currentDay = this.clone().startOf(`month`);
        const monthEnd = this.clone().endOf(`month`);
        const businessWeeks: Dayjs[][] = [];
        let businessDays: Dayjs[] = [];
        let monthComplete = false;

        while (!monthComplete) {
            if (currentDay.isBusinessDay()) {
                businessDays.push(currentDay.clone());
            }

            if (currentDay.day() === 5 || currentDay.isSame(monthEnd, `day`)) {
                businessWeeks.push(businessDays);
                businessDays = [];
            }

            currentDay = currentDay.add(1, `day`);

            if (currentDay.isAfter(monthEnd)) {
                monthComplete = true;
            }
        }

        return businessWeeks;
    };
};

export default BusinessDaysPlugin;
