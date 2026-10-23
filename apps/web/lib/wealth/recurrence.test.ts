import { budgetEditorItemSchema } from "@repo/database/budget/editor-schemas";
import {
    nextRecurrence,
    recurrenceBetween,
    recurrenceLines,
    recurrenceSet,
} from "@repo/database/budget/recurrence";
import { recurringSchedule } from "@repo/database/budget/schedule";
import { describe, expect, it } from "vitest";

describe("date-only recurrence", () => {
    const monthly = recurringSchedule("2028-01-31", "month");
    it("fast-forwards old anchors while preserving interval phase", () => {
        expect(
            recurrenceBetween(
                recurringSchedule("1970-01-31", "month"),
                "2028-02-01",
                "2028-03-31",
            ),
        ).toEqual(["2028-02-29", "2028-03-31"]);
        expect(
            recurrenceBetween(
                recurringSchedule("1970-01-01", "fortnight"),
                "2028-02-01",
                "2028-02-29",
            ),
        ).toEqual(["2028-02-10", "2028-02-24"]);
    });
    it("clamps leap days without losing the original monthly anchor", () => {
        expect(recurrenceBetween(monthly, "2028-01-01", "2028-04-30")).toEqual([
            "2028-01-31",
            "2028-02-29",
            "2028-03-31",
            "2028-04-30",
        ]);
    });
    it("unions additions, deduplicates dates and gives exclusions precedence", () => {
        expect(
            recurrenceBetween(monthly, "2028-01-01", "2028-03-31", {
                additionalDates: ["2028-01-15", "2028-01-31", "2028-02-12"],
                excludedDates: ["2028-01-31", "2028-02-12"],
            }),
        ).toEqual(["2028-01-15", "2028-02-29", "2028-03-31"]);
    });
    it("exports RFC recurrence lines including exceptions", () => {
        const lines = recurrenceLines(monthly, {
            additionalDates: ["2028-01-15"],
            excludedDates: ["2028-01-31"],
        }).join("\n");
        expect(lines).toContain("RRULE:FREQ=MONTHLY");
        expect(lines).toContain("RDATE:20280115T000000Z");
        expect(lines).toContain("EXDATE:20280131T000000Z");
    });
    it("uses embedded exceptions in stored schedules across every helper", () => {
        const stored = {
            ...monthly,
            additionalDates: ["2028-02-15"],
            excludedDates: ["2028-01-31", "2028-02-29"],
        };
        const lines = recurrenceLines(stored).join("\n");
        expect(lines).toContain("RDATE:20280215T000000Z");
        expect(lines).toContain("EXDATE:20280131T000000Z,20280229T000000Z");
        expect(recurrenceSet(stored).valueOf()).toEqual(
            recurrenceLines(stored),
        );
        expect(recurrenceBetween(stored, "2028-01-01", "2028-03-31")).toEqual([
            "2028-02-15",
            "2028-03-31",
        ]);
        expect(nextRecurrence(stored, "2028-01-31")).toBe("2028-02-15");
        expect(nextRecurrence(stored, "2028-02-16")).toBe("2028-03-31");
        expect(nextRecurrence(stored, "2028-01-31", {})).toBe("2028-01-31");
    });
    it("bounds range and next queries and rejects invalid dates", () => {
        expect(() =>
            recurrenceBetween(monthly, "2028-01-01", "2030-01-01"),
        ).toThrow(RangeError);
        expect(() =>
            recurrenceBetween(monthly, "2028-02-30", "2028-03-31"),
        ).toThrow(RangeError);
        expect(
            nextRecurrence(monthly, "2028-02-01", {
                excludedDates: ["2028-02-29"],
            }),
        ).toBe("2028-03-31");
        expect(nextRecurrence(monthly, "2027-01-01")).toBeNull();
    });
    it("rejects invalid or oversized exception lists at the editor boundary", () => {
        const budget = budgetEditorItemSchema.shape.budget.unwrap();
        const value = {
            id: "a",
            name: "Bill",
            direction: "expense",
            amount: 10,
            currency: "AUD",
            frequency: "month",
            nextDue: "2028-01-31",
        };
        expect(
            budget.safeParse({ ...value, additionalDates: ["2028-02-30"] })
                .success,
        ).toBe(false);
        expect(
            budget.safeParse({
                ...value,
                excludedDates: Array(101).fill("2028-02-29"),
            }).success,
        ).toBe(false);
        expect(
            budget.safeParse({
                ...value,
                additionalDates: ["2028-02-29"],
                excludedDates: ["2028-02-29"],
            }).success,
        ).toBe(true);
    });
});
