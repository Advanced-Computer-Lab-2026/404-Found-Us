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
    return ([
        ["Lecture", course.lectureHours],
        ["Tutorial", course.tutorialHours],
        ["Lab", course.labHours],
    ] as const).filter(([, hours]) => hours > 0).map(([type]) => type);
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

export async function selectedOfferingSlots(schedule: AdvisingScheduleDocument, session?: ClientSession) {
    const offeringIds = [...new Set(schedule.selectedSlots.map((slot) => String(slot.offering)))].map((id) => new mongoose.Types.ObjectId(id));
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } }).session(session ?? null).lean();
    return schedule.selectedSlots.flatMap((selected) => {
        const offering = offerings.find((entry) => entry._id.equals(selected.offering));
        const slot = offering?.slots.find((entry) => entry.id.equals(selected.slotId));
        return slot ? [{ selected, slot }] : [];
    });
}

export async function assertNoClash(schedule: AdvisingScheduleDocument, candidate: ICourseOfferingSlot, ignored?: { offering: mongoose.Types.ObjectId; slotId: mongoose.Types.ObjectId }, session?: ClientSession): Promise<void> {
    const selected = await selectedOfferingSlots(schedule, session);
    if (selected.some(({ selected: entry, slot }) => !(ignored && entry.offering.equals(ignored.offering) && entry.slotId.equals(ignored.slotId)) && slotsOverlap(slot, candidate))) {
        throw new AdvisingSlotError("The selected slot overlaps another assigned slot.");
    }
}

export async function scheduleSlotCompleteness(schedule: AdvisingScheduleDocument) {
    const courses = await Course.find({ _id: { $in: [...schedule.mandatoryCourses, ...schedule.additionalCourses].map((entry) => entry.course) } }).lean();
    const offerings = await CourseOffering.find({ _id: { $in: schedule.selectedSlots.map((entry) => entry.offering) } }).lean();
    return courses.flatMap((course) => requiredSlotTypes(course).filter((type) => !schedule.selectedSlots.some((entry) => entry.course.equals(course._id) && offerings.find((offering) => offering._id.equals(entry.offering))?.slots.find((slot) => slot.id.equals(entry.slotId))?.type === type)).map((type) => ({ course, type })));
}
