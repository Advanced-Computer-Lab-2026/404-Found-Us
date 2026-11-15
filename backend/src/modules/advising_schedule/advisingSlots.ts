import mongoose, { type ClientSession } from "mongoose";
import { type AdvisingScheduleDocument } from "./AdvisingSchedule.js";
import { Course } from "../courses/Course.js";
import { CourseOffering, type ICourseOfferingSlot } from "../offerings/CourseOffering.js";

export type SlotType = "Lecture" | "Tutorial" | "Lab";

export class AdvisingSlotError extends Error {
    constructor(message: string, readonly status = 409) {
        super(message);
    }
}

export function requiredSlotTypes(course: { lectureHours: number; tutorialHours: number; labHours: number }): SlotType[] {
    return Object.entries(requiredSlotCounts(course)).filter(([, count]) => count > 0).map(([type]) => type as SlotType);
}

/** Curriculum hours are expressed in two-hour weekly sessions in the existing
 * schedule seed and StudentSchedule rules. */
export function requiredSlotCounts(course: { lectureHours: number; tutorialHours: number; labHours: number }): Record<SlotType, number> {
    return ([
        ["Lecture", Math.ceil(course.lectureHours / 2)],
        ["Tutorial", Math.ceil(course.tutorialHours / 2)],
        ["Lab", Math.ceil(course.labHours / 2)],
    ] as const).reduce((counts, [type, count]) => ({ ...counts, [type]: count }), {} as Record<SlotType, number>);
}

export function slotsOverlap(left: Pick<ICourseOfferingSlot, "day" | "startTime" | "endTime">, right: Pick<ICourseOfferingSlot, "day" | "startTime" | "endTime">): boolean {
    return left.day === right.day && left.startTime < right.endTime && right.startTime < left.endTime;
}

/** Atomically reserve one seat. The $expr keeps the capacity comparison on the
 * same embedded slot; a read-then-increment would oversell the final seat. */
export async function reserveSlot(offeringId: mongoose.Types.ObjectId, slotId: mongoose.Types.ObjectId, session: ClientSession): Promise<void> {
    const reserved = await CourseOffering.updateOne(
        {
            _id: offeringId,
            $expr: {
                $gt: [{ $size: { $filter: { input: "$slots", as: "s", cond: { $and: [
                    { $eq: ["$$s.id", slotId] },
                    { $lt: ["$$s.assignedCount", "$$s.maxCapacity"] },
                ] } } } }, 0],
            },
        },
        { $inc: { "slots.$[slot].assignedCount": 1 } },
        { arrayFilters: [{ "slot.id": slotId }], session },
    );
    if (reserved.modifiedCount !== 1) throw new AdvisingSlotError("This slot is full or no longer available.");
}

export async function releaseSlot(offeringId: mongoose.Types.ObjectId, slotId: mongoose.Types.ObjectId, session: ClientSession): Promise<void> {
    const released = await CourseOffering.updateOne(
        { _id: offeringId, slots: { $elemMatch: { id: slotId, assignedCount: { $gt: 0 } } } },
        { $inc: { "slots.$[slot].assignedCount": -1 } },
        { arrayFilters: [{ "slot.id": slotId, "slot.assignedCount": { $gt: 0 } }], session },
    );
    if (released.modifiedCount !== 1) throw new AdvisingSlotError("The slot reservation is inconsistent and could not be released.");
}

export async function selectedOfferingSlots(
    schedule: AdvisingScheduleDocument,
    session?: ClientSession,
) {
    const offeringIds = [...new Set(schedule.selectedSlots.map((slot) => String(slot.offering)))].map((id) => new mongoose.Types.ObjectId(id));
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } }).session(session ?? null).lean();
    return schedule.selectedSlots.flatMap((selected) => {
        const offering = offerings.find((entry) => entry._id.equals(selected.offering));
        const slot = offering?.slots.find((entry) => entry.id.equals(selected.slotId));
        return offering && slot ? [{ selected, offering, slot }] : [];
    });
}

export async function assertNoClash(schedule: AdvisingScheduleDocument, candidate: ICourseOfferingSlot, ignored?: { offering: mongoose.Types.ObjectId; slotId: mongoose.Types.ObjectId }, session?: ClientSession): Promise<void> {
    const selected = await selectedOfferingSlots(schedule, session);
    if (selected.some(({ selected: entry, slot }) => !(ignored && entry.offering.equals(ignored.offering) && entry.slotId.equals(ignored.slotId)) && slotsOverlap(slot, candidate))) {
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
    return courses.flatMap((course) => Object.entries(requiredSlotCounts(course)).flatMap(([type, required]) => {
        const assigned = schedule.selectedSlots.filter((entry) => entry.course.equals(course._id) && offerings.find((offering) => offering._id.equals(entry.offering))?.slots.find((slot) => slot.id.equals(entry.slotId))?.type === type).length;
        return Array.from({ length: Math.max(0, required - assigned) }, () => ({ course, type: type as SlotType }));
    }));
}
