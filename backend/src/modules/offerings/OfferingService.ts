import { CourseOffering, CourseOfferingDocument } from "./CourseOffering.js";
import mongoose from "mongoose";

export class OfferingService {
    /**
     * Checks if a proposed slot creates a conflict with any other offering in the same term.
     * A conflict occurs if the same room is used on the same day at an overlapping time.
     */
    async checkTimetableConflict(
    termId: string,
    room: string,
    day: string,
    startTime: string,
    endTime: string,
    excludeOfferingId?: string,
    excludeSlotId?: string
): Promise<{ hasConflict: boolean; conflictingOfferingId?: string }> {
    const offerings = await CourseOffering.find({
        term: new mongoose.Types.ObjectId(termId),
        "slots.room": room,
        "slots.day": day as any,
    });

    const startMin = this.timeToMinutes(startTime);
    const endMin = this.timeToMinutes(endTime);

    for (const offering of offerings as CourseOfferingDocument[]) {
        for (const slot of offering.slots) {

            // Skip ONLY the exact slot being updated.
            if (
                excludeOfferingId &&
                excludeSlotId &&
                offering._id.toString() === excludeOfferingId &&
                slot.id.toString() === excludeSlotId
            ) {
                continue;
            }

            // Only compare slots with the same room and day.
            if (slot.room !== room || slot.day !== day) {
                continue;
            }

            const slotStart = this.timeToMinutes(slot.startTime);
            const slotEnd = this.timeToMinutes(slot.endTime);

            // Slots overlap if:
            // newStart < existingEnd
            // AND
            // newEnd > existingStart
            if (startMin < slotEnd && endMin > slotStart) {
                return {
                    hasConflict: true,
                    conflictingOfferingId: offering._id.toString(),
                };
            }
        }
    }

    return {
        hasConflict: false,
    };
}

    /**
     * Validates that updating maxCapacity does not reduce it below the current assigned count.
     */
    validateCapacity(assignedCount: number, newMaxCapacity: number): void {
        if (newMaxCapacity < assignedCount) {
            throw new Error(`Cannot reduce capacity to ${newMaxCapacity} when ${assignedCount} students are already assigned.`);
        }
    }

    /**
     * Checks if an offering or slot can be deleted.
     * Blocked if any students are assigned.
     */
    async canDelete(offeringId: string): Promise<{ canDelete: boolean; reason?: string }> {
        const offering = await CourseOffering.findById(offeringId) as CourseOfferingDocument | null;
        if (!offering) throw new Error("Offering not found");

        const totalAssigned = offering.slots.reduce((sum, slot) => sum + slot.assignedCount, 0);
        if (totalAssigned > 0) {
            return { canDelete: false, reason: `Offering has ${totalAssigned} assigned students.` };
        }

        return { canDelete: true };
    }

    /**
     * Checks if an offering can be unpublished.
     * Blocked if it would invalidate active schedules.
     * Note: Currently assumes a check against students with assigned slots in this offering.
     */
    async canUnpublish(offeringId: string): Promise<{ canUnpublish: boolean; reason?: string }> {
        const offering = await CourseOffering.findById(offeringId) as CourseOfferingDocument | null;
        if (!offering) throw new Error("Offering not found");

        const totalAssigned = offering.slots.reduce((sum, slot) => sum + slot.assignedCount, 0);
        if (totalAssigned > 0) {
            return { canUnpublish: false, reason: "Cannot unpublish offering with active student assignments." };
        }

        return { canUnpublish: true };
    }

    private timeToMinutes(time: string): number {
        const parts = time.split(":");
        const hours = parseInt(parts[0] || "0", 10);
        const minutes = parseInt(parts[1] || "0", 10);
        return hours * 60 + minutes;
    }
}

export const offeringService = new OfferingService();


