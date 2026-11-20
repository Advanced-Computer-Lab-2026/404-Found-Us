import mongoose, { type ClientSession } from "mongoose";
import { type AdvisingScheduleDocument } from "./AdvisingSchedule.js";
import { Course } from "../courses/Course.js";
import {
    CourseOffering,
    findOfferingSession,
    getAllOfferingSessions,
    type ICourseOfferingSlot,
} from "../offerings/CourseOffering.js";

export type SlotType = "Lecture" | "Tutorial" | "Lab";

export class AdvisingSlotError extends Error {
    constructor(
        message: string,
        readonly status = 409,
    ) {
        super(message);
    }
}

export function requiredSlotTypes(course: {
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
}): SlotType[] {
    return Object.entries(requiredSlotCounts(course))
        .filter(([, count]) => count > 0)
        .map(([type]) => type as SlotType);
}

/** Curriculum hours are expressed in two-hour weekly sessions in the existing
 * schedule seed and StudentSchedule rules. */
export function requiredSlotCounts(course: {
    lectureHours: number;
    tutorialHours: number;
    labHours: number;
}): Record<SlotType, number> {
    return (
        [
            ["Lecture", Math.ceil(course.lectureHours / 2)],
            ["Tutorial", Math.ceil(course.tutorialHours / 2)],
            ["Lab", Math.ceil(course.labHours / 2)],
        ] as const
    ).reduce(
        (counts, [type, count]) => ({ ...counts, [type]: count }),
        {} as Record<SlotType, number>,
    );
}

export function slotsOverlap(
    left: Pick<ICourseOfferingSlot, "day" | "startTime" | "endTime">,
    right: Pick<ICourseOfferingSlot, "day" | "startTime" | "endTime">,
): boolean {
    return (
        left.day === right.day && left.startTime < right.endTime && right.startTime < left.endTime
    );
}

/** Atomically reserve one seat. The $expr keeps the capacity comparison on the
 * same embedded slot; a read-then-increment would oversell the final seat. */
export async function reserveSlot(
    offeringId: mongoose.Types.ObjectId,
    slotId: mongoose.Types.ObjectId,
    session: ClientSession,
): Promise<void> {
    const offering = await CourseOffering.findById(offeringId).session(session);
    const slot = offering ? findOfferingSession(offering, slotId) : undefined;
    if (!offering || !slot || slot.assignedCount >= slot.maxCapacity) {
        throw new AdvisingSlotError("This slot is full or no longer available.");
    }
    slot.assignedCount += 1;
    await offering.save({ session });
}

export async function releaseSlot(
    offeringId: mongoose.Types.ObjectId,
    slotId: mongoose.Types.ObjectId,
    session: ClientSession,
): Promise<void> {
    const offering = await CourseOffering.findById(offeringId).session(session);
    const slot = offering ? findOfferingSession(offering, slotId) : undefined;
    if (!offering || !slot || slot.assignedCount <= 0) {
        throw new AdvisingSlotError(
            "The slot reservation is inconsistent and could not be released.",
        );
    }
    slot.assignedCount -= 1;
    await offering.save({ session });
}

export async function selectedOfferingSlots(
    schedule: AdvisingScheduleDocument,
    session?: ClientSession,
) {
    const offeringIds = [
        ...new Set(schedule.selectedSlots.map((slot) => String(slot.offering))),
    ].map((id) => new mongoose.Types.ObjectId(id));
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
        .session(session ?? null)
        .lean();
    return schedule.selectedSlots.flatMap((selected) => {
        const offering = offerings.find((entry) => entry._id.equals(selected.offering));
        const slot = offering ? findOfferingSession(offering, selected.slotId) : undefined;
        return offering && slot ? [{ selected, offering, slot }] : [];
    });
}

export async function assertNoClash(
    schedule: AdvisingScheduleDocument,
    candidate: ICourseOfferingSlot,
    ignored?: { offering: mongoose.Types.ObjectId; slotId: mongoose.Types.ObjectId },
    session?: ClientSession,
): Promise<void> {
    const selected = await selectedOfferingSlots(schedule, session);
    if (
        selected.some(
            ({ selected: entry, slot }) =>
                !(
                    ignored &&
                    entry.offering.equals(ignored.offering) &&
                    entry.slotId.equals(ignored.slotId)
                ) && slotsOverlap(slot, candidate),
        )
    ) {
        throw new AdvisingSlotError("The selected slot overlaps another assigned slot.");
    }
}

export async function scheduleSlotCompleteness(
    schedule: AdvisingScheduleDocument,
    session?: ClientSession,
) {
    const courses = await Course.find({
        _id: {
            $in: [...schedule.mandatoryCourses, ...schedule.additionalCourses].map(
                (entry) => entry.course,
            ),
        },
    })
        .session(session ?? null)
        .lean();
    const offerings = await CourseOffering.find({
        _id: { $in: schedule.selectedSlots.map((entry) => entry.offering) },
    })
        .session(session ?? null)
        .lean();
    return courses.flatMap((course) =>
        Object.entries(requiredSlotCounts(course)).flatMap(([type, required]) => {
            const assigned = schedule.selectedSlots.filter((entry) => {
                const offering = offerings.find((candidate) =>
                    candidate._id.equals(entry.offering),
                );
                return (
                    entry.course.equals(course._id) &&
                    Boolean(
                        offering &&
                        getAllOfferingSessions(offering).find((slot) =>
                            slot.id.equals(entry.slotId),
                        )?.type === type,
                    )
                );
            }).length;
            return Array.from({ length: Math.max(0, required - assigned) }, () => ({
                course,
                type: type as SlotType,
            }));
        }),
    );
}
