import { describe, expect, it } from "vitest";

import { calendarWeek } from "./calendar";

describe("calendar preference convention", () => {
    it("treats zero as Monday, not Sunday", () => {
        expect(calendarWeek(0, 1)).toEqual({
            labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
            leadingDays: 0,
        });
        expect(calendarWeek(0, 0).leadingDays).toBe(6);
    });
    it("rotates both headings and date positions", () => {
        expect(calendarWeek(6, 0).labels[0]).toBe("Sun");
        expect(calendarWeek(6, 0).leadingDays).toBe(0);
        expect(calendarWeek(2, 1).leadingDays).toBe(5);
    });
    it("rejects out of range and fractional settings", () => {
        expect(() => calendarWeek(7, 1)).toThrow();
        expect(() => calendarWeek(0.5, 1)).toThrow();
    });
});
