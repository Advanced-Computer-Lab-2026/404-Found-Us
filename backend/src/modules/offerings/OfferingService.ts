import { CourseOffering, CourseOfferingDocument } from "./CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { User } from "../users/User.js";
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
     * How many students are assigned to an offering, or to some of its slots (Req 26).
     *
     * A student counts as assigned when any of these is true:
     * - the slot's seat counter (assignedCount) includes them;
     * - their advising schedule selects the slot, in any status, drafts included (Req 76);
     * - their study group's standard schedule uses the slot (Reqs 28-30).
     *
     * The seat counter has no student ids, so the result is the larger of the
     * counter total and the number of distinct students found in schedules.
     */
    async countAssignedStudents(
        offering: CourseOfferingDocument,
        slotIds?: string[],
    ): Promise<number> {
        const wanted = slotIds ? new Set(slotIds) : null;
        const inScope = (slotId: unknown) => !wanted || wanted.has(String(slotId));

        // One student takes one seat of each kind (a lecture, a tutorial, a lab), so adding
        // every seat counted them once per kind. Within one kind each student has exactly
        // one seat, so the seats of a kind, added over all groups, are its students; the
        // largest of the three is the number of students.
        const seats = (slots: { id: unknown; assignedCount: number }[]) =>
            slots.filter((slot) => inScope(slot.id)).reduce((sum, slot) => sum + slot.assignedCount, 0);
        const groups = offering.groups ?? [];
        const seatTotal = Math.max(
            seats(groups.flatMap((group) => group.lectureSlots)),
            seats(groups.flatMap((group) => group.tutorials.flatMap((t) => t.tutorialSlots))),
            seats(groups.flatMap((group) => group.tutorials.flatMap((t) => t.labSlots))),
        );

        const students = new Set<string>();

        const advisingSchedules = await AdvisingSchedule.find(
            { "selectedSlots.offering": offering._id },
            { studentId: 1, selectedSlots: 1 },
        ).lean();
        for (const schedule of advisingSchedules) {
            const usesSlot = schedule.selectedSlots.some(
                (slot) => String(slot.offering) === String(offering._id) && inScope(slot.slotId),
            );
            if (usesSlot) students.add(String(schedule.studentId));
        }

        const templates = await StandardSchedule.find(
            { "allocatedSlots.offeringId": offering._id },
            { allocatedSlots: 1 },
        ).lean();
        for (const template of templates) {
            const usesSlot = template.allocatedSlots.some(
                (slot) => String(slot.offeringId) === String(offering._id) && inScope(slot.slotId),
            );
            if (!usesSlot) continue;
            // Count only students assigned to this exact template. Group names such as
            // "G1" repeat across majors and semesters, so matching by name over-counts.
            const members = await User.find(
                { "student.assignedScheduleId": template._id },
                { _id: 1 },
            ).lean();
            for (const member of members) students.add(String(member._id));
        }

        return Math.max(seatTotal, students.size);
    }

    /**
     * Checks whether an offering can be deleted (Req 26): never while students
     * are assigned to it, published or not.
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

        const assigned = await this.countAssignedStudents(offering);

        if (assigned > 0) {
            return {
                canDelete: false,
                reason: `${assigned} ${assigned === 1 ? "student is" : "students are"} assigned to this offering. Move or remove them from its slots first.`,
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
