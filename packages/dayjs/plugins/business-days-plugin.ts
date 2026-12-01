import type { Dayjs, PluginFunc } from "dayjs";

/**
 * A weekday as returned by Day.js's {@link Dayjs.day | `day()`} method.
 *
 * `0` is Sunday and `6` is Saturday.
 */
export type BusinessWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Configuration accepted when installing the business-days plugin with
 * `dayjs.extend()`.
 *
 * Holiday and additional-working-day values are compared with formatted dates,
 * so each value must match its corresponding format exactly. Holidays take
 * precedence when a date is present in both date lists.
 */
export interface BusinessDaysPluginOptions {
    /**
     * Formatted dates that should be treated as non-working days.
     *
     * @defaultValue `[]`
     */
    holidays?: readonly string[];

    /**
     * Day.js format string used to compare dates with {@link holidays}.
     *
     * When omitted, Day.js's default `format()` output is used.
     */
    holidayFormat?: string;

    /**
     * Formatted dates that should be treated as working days even when their
     * weekday is not included in {@link workingWeekdays}.
     *
     * @defaultValue `[]`
     */
    additionalWorkingDays?: readonly string[];

    /**
     * Day.js format string used to compare dates with
     * {@link additionalWorkingDays}.
     *
     * When omitted, Day.js's default `format()` output is used.
     */
    additionalWorkingDayFormat?: string;

    /**
     * Weekdays that are normally considered business days.
     *
     * @defaultValue `[1, 2, 3, 4, 5]` (Monday through Friday)
     */
    workingWeekdays?: readonly BusinessWeekday[];
}

/**
 * Methods added to every Day.js instance by the business-days plugin.
 *
 * Methods that produce dates return new Day.js instances and do not mutate the
 * instance on which they are called.
 */
export interface BusinessDaysPluginInstance {
    /**
     * Determine whether this date appears in the configured holiday list.
     *
     * @returns `true` when the formatted date matches a configured holiday.
     */
    isHoliday(): boolean;

    /**
     * Determine whether this date appears in the additional-working-day list.
     *
     * @returns `true` when the formatted date matches an additional working day.
     */
    isAdditionalWorkingDay(): boolean;

    /**
     * Determine whether this date is a business day.
     *
     * Holidays take precedence over both regular weekdays and additional
     * working days.
     *
     * @returns `true` when this date is eligible as a business day.
     */
    isBusinessDay(): boolean;

    /**
     * Add a signed number of business days.
     *
     * @param days - Number of business days to add. A negative value moves
     * backward.
     * @returns A new Day.js instance at the resulting date.
     * @throws {RangeError} If the inputs are invalid or the result lies beyond
     * the supported search of 36,600 calendar days.
     */
    businessDaysAdd(days: number): Dayjs;

    /**
     * Subtract a signed number of business days.
     *
     * @param days - Number of business days to subtract. A negative value moves
     * forward.
     * @returns A new Day.js instance at the resulting date.
     * @throws {RangeError} If the corresponding addition cannot be performed.
     */
    businessDaysSubtract(days: number): Dayjs;

    /**
     * Calculate the signed number of business days between two dates.
     *
     * The earlier boundary is included and the later boundary is excluded.
     *
     * @param date - Day.js instance to compare with this instance.
     * @returns A positive value when this instance is later, a negative value
     * when it is earlier, or `0` when both dates are equal.
     * @throws {RangeError} If a date is invalid or the range exceeds 36,600
     * calendar days.
     */
    businessDiff(date: Dayjs): number;

    /**
     * Find the first business day after this date.
     *
     * @returns A new Day.js instance after this date.
     * @throws {RangeError} If no business day is found within the search limit.
     */
    nextBusinessDay(): Dayjs;

    /**
     * Find the first business day before this date.
     *
     * @returns A new Day.js instance before this date.
     * @throws {RangeError} If no business day is found within the search limit.
     */
    prevBusinessDay(): Dayjs;

    /**
     * Collect all business days in this instance's calendar month.
     *
     * @returns Chronologically ordered Day.js instances, or an empty array when
     * this instance is invalid or the month contains no configured business
     * days.
     */
    businessDaysInMonth(): Dayjs[];

    /**
     * Find the last business day in this instance's calendar month.
     *
     * @returns The final business day, or `undefined` when this instance is
     * invalid or the month contains no configured business days.
     */
    lastBusinessDayOfMonth(): Dayjs | undefined;

    /**
     * Group the month's business days into calendar weeks ending on Friday.
     *
     * The first and last groups may represent partial weeks.
     *
     * @returns Chronologically ordered groups of Day.js instances, or an empty
     * array when this instance is invalid.
     */
    businessWeeksInMonth(): Dayjs[][];
}

/**
 * Global configuration methods added to the Day.js factory.
 *
 * Setters update the shared configuration captured when this plugin is
 * installed. The updated configuration applies to all subsequent business-day
 * operations that use that Day.js factory.
 */
export interface BusinessDaysPluginStatic {
    /** @returns The weekdays currently treated as regular business days. */
    getWorkingWeekdays(): readonly BusinessWeekday[];

    /**
     * Replace the weekdays treated as regular business days.
     *
     * @param workingWeekdays - Weekday numbers where Sunday is `0` and Saturday
     * is `6`.
     */
    setWorkingWeekdays(workingWeekdays: readonly BusinessWeekday[]): void;

    /** @returns The currently configured formatted holiday dates. */
    getHolidays(): readonly string[];

    /**
     * Replace the formatted dates treated as holidays.
     *
     * @param holidays - Date strings matching the current holiday format.
     */
    setHolidays(holidays: readonly string[]): void;

    /** @returns The holiday format, or `undefined` when none was configured. */
    getHolidayFormat(): string | undefined;

    /**
     * Replace the Day.js format used for holiday comparisons.
     *
     * @param holidayFormat - A Day.js-compatible format string.
     */
    setHolidayFormat(holidayFormat: string): void;

    /** @returns The currently configured additional working dates. */
    getAdditionalWorkingDays(): readonly string[];

    /**
     * Replace the formatted dates treated as additional working days.
     *
     * @param additionalWorkingDays - Date strings matching the current
     * additional-working-day format.
     */
    setAdditionalWorkingDays(additionalWorkingDays: readonly string[]): void;

    /**
     * @returns The additional-working-day format, or `undefined` when none was
     * configured.
     */
    getAdditionalWorkingDayFormat(): string | undefined;

    /**
     * Replace the Day.js format used for additional-working-day comparisons.
     *
     * @param format - A Day.js-compatible format string.
     */
    setAdditionalWorkingDayFormat(format: string): void;
}

declare module "dayjs" {
    /** Business-day methods installed on each Day.js instance. */
    interface Dayjs extends BusinessDaysPluginInstance {}

    /** @returns The weekdays currently treated as regular business days. */
    export function getWorkingWeekdays(): readonly BusinessWeekday[];

    /**
     * Replace the weekdays treated as regular business days.
     *
     * @param workingWeekdays - Weekday numbers where Sunday is `0` and Saturday
     * is `6`.
     */
    export function setWorkingWeekdays(
        workingWeekdays: readonly BusinessWeekday[],
    ): void;

    /** @returns The currently configured formatted holiday dates. */
    export function getHolidays(): readonly string[];

    /**
     * Replace the formatted dates treated as holidays.
     *
     * @param holidays - Date strings matching the current holiday format.
     */
    export function setHolidays(holidays: readonly string[]): void;

    /** @returns The holiday format, or `undefined` when none was configured. */
    export function getHolidayFormat(): string | undefined;

    /**
     * Replace the Day.js format used for holiday comparisons.
     *
     * @param holidayFormat - A Day.js-compatible format string.
     */
    export function setHolidayFormat(holidayFormat: string): void;

    /** @returns The currently configured additional working dates. */
    export function getAdditionalWorkingDays(): readonly string[];

    /**
     * Replace the formatted dates treated as additional working days.
     *
     * @param additionalWorkingDays - Date strings matching the current
     * additional-working-day format.
     */
    export function setAdditionalWorkingDays(
        additionalWorkingDays: readonly string[],
    ): void;

    /**
     * @returns The additional-working-day format, or `undefined` when none was
     * configured.
     */
    export function getAdditionalWorkingDayFormat(): string | undefined;

    /**
     * Replace the Day.js format used for additional-working-day comparisons.
     *
     * @param format - A Day.js-compatible format string.
     */
    export function setAdditionalWorkingDayFormat(format: string): void;
}

const MAX_CALENDAR_DAYS = 36_600;

/** Validate weekday lists received from JavaScript callers or plugin configuration. */
const validateWorkingWeekdays = (
    weekdays: readonly BusinessWeekday[],
): void => {
    if (weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
        throw new RangeError("Working weekdays must be integers from 0 to 6");
};

/**
 * Add configurable business-day calculations to Day.js.
 *
 * Install the plugin once with `dayjs.extend()`. Configuration is shared by
 * every Day.js instance created by that factory and can be updated later with
 * the static setter methods.
 *
 * @param options - Initial business-day configuration.
 * @param dayjsClass - Day.js class whose prototype receives instance methods.
 * @param dayjsFactory - Day.js factory that receives static configuration
 * methods.
 *
 * @link Original source: https://github.com/calcom/cal.diy/blob/main/packages/dayjs/plugins/business-days-plugin.ts
 * @author cal.com team, Bradley Hodges <https://github.com/bradleyhodges>
 */
const BusinessDaysPlugin: PluginFunc<BusinessDaysPluginOptions> = (
    options = {},
    dayjsClass,
    dayjsFactory,
) => {
    const defaultWorkingWeekdays: readonly BusinessWeekday[] = [1, 2, 3, 4, 5];

    if (options.workingWeekdays)
        validateWorkingWeekdays(options.workingWeekdays);

    dayjsFactory.getWorkingWeekdays = (): readonly BusinessWeekday[] =>
        options.workingWeekdays || defaultWorkingWeekdays;

    dayjsFactory.setWorkingWeekdays = (
        workingWeekdays: readonly BusinessWeekday[],
    ): void => {
        validateWorkingWeekdays(workingWeekdays);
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
        if (!this.isValid()) return false;

        const workingWeekdays =
            options.workingWeekdays || defaultWorkingWeekdays;

        if (this.isHoliday()) {
            return false;
        }
        if (this.isAdditionalWorkingDay()) {
            return true;
        }
        if (workingWeekdays.includes(this.day())) {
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

    /** Traverse eligible dates while bounding searches through sparse calendars. */
    const moveBusinessDays = (date: Dayjs, days: number): Dayjs => {
        if (!date.isValid() || !Number.isSafeInteger(days))
            throw new RangeError(
                "A valid date and whole business days are required",
            );
        if (days === 0) return date.clone();

        if (
            Math.abs(days) > MAX_CALENDAR_DAYS ||
            (!dayjsFactory.getWorkingWeekdays().length &&
                !dayjsFactory.getAdditionalWorkingDays().length)
        )
            throw new RangeError(
                "Business day is outside the supported search",
            );

        const direction = days < 0 ? -1 : 1;
        let currentDay = date;
        let daysRemaining = Math.abs(days);

        // A finite calendar may run out even when it has explicit working dates.
        for (let elapsed = 0; elapsed < MAX_CALENDAR_DAYS; elapsed++) {
            currentDay = currentDay.add(direction, "day");
            if (!currentDay.isValid()) break;
            if (!currentDay.isBusinessDay()) continue;

            daysRemaining -= 1;
            if (daysRemaining === 0) return currentDay;
        }

        throw new RangeError("Business day is outside the supported search");
    };

    dayjsClass.prototype.businessDaysAdd = function (
        this: Dayjs,
        days: number,
    ): Dayjs {
        return moveBusinessDays(this, days);
    };

    dayjsClass.prototype.businessDaysSubtract = function (
        this: Dayjs,
        days: number,
    ): Dayjs {
        return moveBusinessDays(this, -days);
    };

    dayjsClass.prototype.businessDiff = function (
        this: Dayjs,
        date: Dayjs,
    ): number {
        const day1 = this.clone();
        const day2 = date.clone();

        if (!day1.isValid() || !day2.isValid())
            throw new RangeError("Valid dates are required");

        const isPositiveDiff = day1 >= day2;
        let start = isPositiveDiff ? day2 : day1;
        const end = isPositiveDiff ? day1 : day2;

        let daysBetween = 0;

        if (start.isSame(end)) {
            return daysBetween;
        }

        for (let elapsed = 0; start < end; elapsed++) {
            if (elapsed >= MAX_CALENDAR_DAYS)
                throw new RangeError(
                    "Dates exceed the supported business-day range",
                );
            if (start.isBusinessDay()) {
                daysBetween += 1;
            }

            start = start.add(1, `d`);
        }

        return isPositiveDiff ? daysBetween : -daysBetween;
    };

    dayjsClass.prototype.nextBusinessDay = function (this: Dayjs): Dayjs {
        return moveBusinessDays(this, 1);
    };

    dayjsClass.prototype.prevBusinessDay = function (this: Dayjs): Dayjs {
        return moveBusinessDays(this, -1);
    };

    dayjsClass.prototype.businessDaysInMonth = function (this: Dayjs): Dayjs[] {
        if (!this.isValid()) {
            return [];
        }

        let currentDay = this.clone().startOf(`month`);
        const month = this.month();
        const monthLength = this.daysInMonth();
        const businessDays: Dayjs[] = [];

        for (
            let day = 0;
            day < monthLength && currentDay.month() === month;
            day++
        ) {
            if (currentDay.isBusinessDay()) {
                businessDays.push(currentDay.clone());
            }

            currentDay = currentDay.add(1, `day`);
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
        const month = this.month();
        const monthLength = this.daysInMonth();
        const businessWeeks: Dayjs[][] = [];
        let businessDays: Dayjs[] = [];

        for (
            let day = 0;
            day < monthLength && currentDay.month() === month;
            day++
        ) {
            if (currentDay.isBusinessDay()) {
                businessDays.push(currentDay.clone());
            }

            if (currentDay.day() === 5 || currentDay.date() === monthLength) {
                businessWeeks.push(businessDays);
                businessDays = [];
            }

            currentDay = currentDay.add(1, `day`);
        }

        return businessWeeks;
    };
};

export default BusinessDaysPlugin;
