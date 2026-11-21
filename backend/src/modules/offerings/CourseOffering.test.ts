import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import {
    CourseOffering,
    groupsFromLegacySlots,
    type ICourseOfferingSlot,
} from "./CourseOffering.js";

function tutorialSlot(tutorialNumber: number): ICourseOfferingSlot {
    return {
        id: new mongoose.Types.ObjectId(),
        type: "Tutorial",
        groupNumber: String(tutorialNumber),
        day: "Monday",
        startTime: "08:15",
        endTime: "09:45",
        room: `T${tutorialNumber}`,
        maxCapacity: 30,
        assignedCount: 0,
    };
}

describe("offering tutorial grouping", () => {
    it("partitions 25 tutorials into groups of 8, 8, 8, and 1", () => {
        const groups = groupsFromLegacySlots(
            Array.from({ length: 25 }, (_, index) => tutorialSlot(index + 1)),
        );

        expect(groups.map((group) => group.tutorials.length)).toEqual([8, 8, 8, 1]);
        expect(groups[3]?.tutorials[0]?.tutorialNumber).toBe(25);
    });

    it("preserves existing session ids", () => {
        const slot = tutorialSlot(1);
        const groups = groupsFromLegacySlots([slot]);
        expect(groups[0]?.tutorials[0]?.tutorialSlots[0]?.id).toEqual(slot.id);
    });

    it("accepts legacy slots through the compatibility virtual", () => {
        const slot = tutorialSlot(9);
        const offering = new CourseOffering({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            slots: [slot],
        });

        expect(offering.groups[0]?.groupNumber).toBe(2);
        expect(offering.slots[0]?.id).toEqual(slot.id);
    });
});
