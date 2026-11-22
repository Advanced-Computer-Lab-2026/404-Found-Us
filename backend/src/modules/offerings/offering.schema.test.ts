import { describe, expect, it } from "vitest";
import {
    CourseOfferingSlotSchema,
    OfferingGroupSchema,
    OFFERING_TIME_RANGES,
} from "./offering.schema.js";

const validSlot = {
    type: "Lecture" as const,
    groupNumber: "1",
    day: "Monday" as const,
    startTime: "08:15",
    endTime: "09:45",
    room: "Room 101",
    maxCapacity: 30,
};

describe("CourseOfferingSlotSchema", () => {
    it.each(OFFERING_TIME_RANGES)(
        "accepts the %s-%s offering time range",
        ({ startTime, endTime }) => {
            expect(
                CourseOfferingSlotSchema.safeParse({
                    ...validSlot,
                    startTime,
                    endTime,
                }).success,
            ).toBe(true);
        },
    );

    it("rejects a time range outside the approved offering periods", () => {
        const result = CourseOfferingSlotSchema.safeParse({
            ...validSlot,
            startTime: "09:00",
            endTime: "10:30",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.message).toContain("Slot time must be one of");
        }
    });

    it("rejects start and end times mixed from different approved periods", () => {
        expect(
            CourseOfferingSlotSchema.safeParse({
                ...validSlot,
                startTime: "08:15",
                endTime: "11:30",
            }).success,
        ).toBe(false);
    });
});

describe("OfferingGroupSchema", () => {
    const tutorial = (tutorialNumber: number) => ({
        tutorialNumber,
        tutorialSlots: [],
        labSlots: [],
    });

    it("accepts a lecture group with eight tutorials", () => {
        expect(
            OfferingGroupSchema.safeParse({
                groupNumber: 1,
                lectureSlots: [],
                tutorials: Array.from({ length: 8 }, (_, index) => tutorial(index + 1)),
            }).success,
        ).toBe(true);
    });

    it("rejects a ninth tutorial in one lecture group", () => {
        expect(
            OfferingGroupSchema.safeParse({
                groupNumber: 1,
                lectureSlots: [],
                tutorials: Array.from({ length: 9 }, (_, index) => tutorial(index + 1)),
            }).success,
        ).toBe(false);
    });
});
