
import { CourseOffering, CourseOfferingDocument } from "./CourseOffering.js";
import mongoose from "mongoose";

type ProposedSlot = {
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    day: string;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    id?: string;
};

type ConflictResult = {
    hasConflict: boolean;
    conflictingOfferingId?: string;
    reason?: "timetable" | "capacity" | "capacity-mismatch";
};

export class OfferingService {
    /**
     * Checks for room/time conflicts and allows different groups
     * to share an identical session when combined capacity is sufficient.
     */
    async checkTimetableConflict(
        termId: string,
        room: string,
        day: string,
        startTime: string,
        endTime: string,
        excludeOfferingId?: string,
        courseId?: string,
        proposedSlot?: ProposedSlot,
        additionalSlots: ProposedSlot[] = [],
    ): Promise<ConflictResult> {
        const offerings = await CourseOffering.find({
            term: new mongoose.Types.ObjectId(termId),
        }).exec();

        const startMin = this.timeToMinutes(startTime);
        const endMin = this.timeToMinutes(endTime);

        const matchingSharedSlots: ProposedSlot[] = [];

        for (const offering of offerings as CourseOfferingDocument[]) {
            // During an update, the proposed slots of this offering
            // are checked separately through additionalSlots.
            if (
                excludeOfferingId &&
                offering._id.toString() === excludeOfferingId
            ) {
                continue;
            }

            for (const slot of offering.slots) {
                if (slot.room !== room || slot.day !== day) {
                    continue;
                }

                const slotStart = this.timeToMinutes(slot.startTime);
                const slotEnd = this.timeToMinutes(slot.endTime);

                const overlaps =
                    startMin < slotEnd && endMin > slotStart;

                if (!overlaps) {
                    continue;
                }

                const isSameSession =
                    courseId !== undefined &&
                    offering.course.toString() === courseId &&
                    proposedSlot !== undefined &&
                    slot.type === proposedSlot.type &&
                    slot.room === proposedSlot.room &&
                    slot.day === proposedSlot.day &&
                    slot.startTime === proposedSlot.startTime &&
                    slot.endTime === proposedSlot.endTime &&
                    slot.groupNumber !== proposedSlot.groupNumber;

                if (!isSameSession) {
                    return {
                        hasConflict: true,
                        conflictingOfferingId: offering._id.toString(),
                        reason: "timetable",
                    };
                }

                matchingSharedSlots.push({
                    type: slot.type,
                    groupNumber: slot.groupNumber,
                    day: slot.day,
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                    room: slot.room,
                    maxCapacity: slot.maxCapacity,
                    assignedCount: slot.assignedCount,
                    id: slot.id.toString(),
                });
            }
        }

        // Check the other slots included in the same request.
        for (const otherSlot of additionalSlots) {
            if (otherSlot.room !== room || otherSlot.day !== day) {
                continue;
            }

            const otherStart = this.timeToMinutes(otherSlot.startTime);
            const otherEnd = this.timeToMinutes(otherSlot.endTime);

            const overlaps =
                startMin < otherEnd && endMin > otherStart;

            if (!overlaps) {
                continue;
            }

            const isSameSession =
                proposedSlot !== undefined &&
                otherSlot.type === proposedSlot.type &&
                otherSlot.room === proposedSlot.room &&
                otherSlot.day === proposedSlot.day &&
                otherSlot.startTime === proposedSlot.startTime &&
                otherSlot.endTime === proposedSlot.endTime &&
                otherSlot.groupNumber !== proposedSlot.groupNumber;

            if (!isSameSession) {
                return {
                    hasConflict: true,
                    reason: "timetable",
                };
            }

            matchingSharedSlots.push(otherSlot);
        }

        // Check the combined capacity for all groups sharing a session.
        if (proposedSlot && matchingSharedSlots.length > 0) {
            const capacity = proposedSlot.maxCapacity;

            const capacitiesMatch = matchingSharedSlots.every(
                (slot) => slot.maxCapacity === capacity,
            );

            if (!capacitiesMatch) {
                return {
                    hasConflict: true,
                    reason: "capacity-mismatch",
                };
            }

            const combinedAssignedCount =
                proposedSlot.assignedCount +
                matchingSharedSlots.reduce(
                    (sum, slot) => sum + slot.assignedCount,
                    0,
                );

            if (combinedAssignedCount > capacity) {
                return {
                    hasConflict: true,
                    reason: "capacity",
                };
            }
        }

        return { hasConflict: false };
    }

    /**
     * Prevents capacity from being reduced below the assigned count.
     */
    validateCapacity(
        assignedCount: number,
        newMaxCapacity: number,
    ): void {
        if (newMaxCapacity < assignedCount) {
            throw new Error(
                `Cannot reduce capacity to ${newMaxCapacity} when ${assignedCount} students are already assigned.`,
            );
        }
    }

    /**
     * Checks whether an offering can be deleted.
     */
    async canDelete(
        offeringId: string,
    ): Promise<{ canDelete: boolean; reason?: string }> {
        const offering = await CourseOffering.findById(
            offeringId,
        ) as CourseOfferingDocument | null;

        if (!offering) {
            throw new Error("Offering not found");
        }

        const totalAssigned = offering.slots.reduce(
            (sum, slot) => sum + slot.assignedCount,
            0,
        );

        if (totalAssigned > 0) {
            return {
                canDelete: false,
                reason: `Offering has ${totalAssigned} assigned students.`,
            };
        }

        return { canDelete: true };
    }

    /**
     * Checks whether an offering can be unpublished.
     */
    async canUnpublish(
        offeringId: string,
    ): Promise<{ canUnpublish: boolean; reason?: string }> {
        const offering = await CourseOffering.findById(
            offeringId,
        ) as CourseOfferingDocument | null;

        if (!offering) {
            throw new Error("Offering not found");
        }

        const totalAssigned = offering.slots.reduce(
            (sum, slot) => sum + slot.assignedCount,
            0,
        );

        if (totalAssigned > 0) {
            return {
                canUnpublish: false,
                reason:
                    "Cannot unpublish offering with active student assignments.",
            };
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
