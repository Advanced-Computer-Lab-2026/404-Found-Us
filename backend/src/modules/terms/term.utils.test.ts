import { afterEach, describe, expect, it, vi } from "vitest";
import { endOfDeadlineDay, isBeforeDeadline } from "./term.utils.js";

describe("Deadline day in university time (Africa/Cairo)", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("ends at 23:59 Cairo time during summer time (UTC+3)", () => {
        // 7 October picked in the term form = midnight Cairo time
        const deadline = new Date("2026-10-06T21:00:00.000Z");
        expect(endOfDeadlineDay(deadline).toISOString()).toBe("2026-10-07T20:59:59.999Z");
    });

    it("ends at 23:59 Cairo time during winter time (UTC+2)", () => {
        const deadline = new Date("2026-12-14T22:00:00.000Z");
        expect(endOfDeadlineDay(deadline).toISOString()).toBe("2026-12-15T21:59:59.999Z");
    });

    it("uses the Cairo calendar day even when it differs from the UTC day", () => {
        // 7 Oct 22:33 UTC is already 8 Oct in Cairo
        const deadline = new Date("2026-10-07T22:33:13.471Z");
        expect(endOfDeadlineDay(deadline).toISOString()).toBe("2026-10-08T20:59:59.999Z");
    });

    it("is open until the end of the deadline day and closed after", () => {
        const deadline = new Date("2026-10-06T21:00:00.000Z");

        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-10-07T20:59:59.000Z"));
        expect(isBeforeDeadline(deadline)).toBe(true);

        vi.setSystemTime(new Date("2026-10-07T21:00:00.000Z"));
        expect(isBeforeDeadline(deadline)).toBe(false);
    });

    it("treats a missing deadline as closed", () => {
        expect(isBeforeDeadline(undefined)).toBe(false);
        expect(isBeforeDeadline(null)).toBe(false);
    });
});
