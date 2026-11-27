import mongoose, { type ClientSession, type Types } from "mongoose";
import { Course } from "../courses/Course.js";
import {
    CourseOffering,
    // sessionsForTutorial,
    type CourseOfferingDocument,
    type ICourseOfferingSlot,
} from "../offerings/CourseOffering.js";
import { computeBlockingIssues } from "../schedules/scheduleAccess.js";
import {
    StudentSchedule,
    TIME_PATTERN,
    WEEK_DAYS,
    type IScheduleMeeting,
    type IStudentSchedule,
    type WeekDay,
} from "../schedules/StudentSchedule.js";
import { toSessionType } from "../swaps/swapEligibility.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import {
    SlotChangeRequest,
    type ISlotChangeRequest,
    type ISlotChangeSlot,
    type SlotChangeRequestDocument,
} from "./SlotChangeRequest.js";

/** Stops a decision with an HTTP status; thrown inside the approval transaction. */
export class SlotChangeRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "SlotChangeRefusal";
    }
}

export interface SlotClash {
    courseCode: string;
    sessionType: IScheduleMeeting["sessionType"];
    day: WeekDay;
    startTime: string;
    endTime: string;
}

export interface SlotOption {
    slotId: string;
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    maxCapacity: number;
    seatsRemaining: number;
    clashes: SlotClash[];
    /** A seat is left and nothing on the rest of the schedule overlaps it. */
    available: boolean;
}

type RequestSlotKey = Pick<ISlotChangeRequest, "courseCode" | "sessionType" | "currentSlot">;

function isWeekDay(day: string): day is WeekDay {
    return (WEEK_DAYS as readonly string[]).includes(day);
}

// Offerings name groups like "T2"; schedule meetings keep the trailing number.
function sectionNumber(groupNumber: string): number {
    const match = /(\d+)\s*$/.exec(groupNumber);
    const value = match ? Number(match[1]) : 1;
    return Number.isInteger(value) && value >= 1 ? value : 1;
}

function seatsRemaining(slot: ICourseOfferingSlot): number {
    return Math.max(slot.maxCapacity - slot.assignedCount, 0);
}

/** The schedule meeting the request is about, or -1 once it has moved. */
export function findRequestedMeetingIndex(
    meetings: readonly IScheduleMeeting[],
    request: RequestSlotKey,
): number {
    return meetings.findIndex(
        (meeting) =>
            meeting.courseCode === request.courseCode &&
            meeting.sessionType === request.sessionType &&
            meeting.day === request.currentSlot.day &&
            meeting.startTime === request.currentSlot.startTime &&
            meeting.endTime === request.currentSlot.endTime &&
            meeting.groupNumber === request.currentSlot.groupNumber &&
            meeting.location === request.currentSlot.location,
    );
}

/** The published offering for the request's course in the request's term. */
export async function findRequestOffering(
    request: Pick<ISlotChangeRequest, "courseCode" | "termId">,
    session?: ClientSession,
): Promise<CourseOfferingDocument | null> {
    const course = await Course.findOne({ courseCode: request.courseCode })
        .select("_id")
        .session(session ?? null);
    if (!course) return null;

    return CourseOffering.findOne({
        course: course._id,
        term: request.termId,
        isPublished: true,
    }).session(session ?? null);
}

/** Offering slots of the same component (lecture, tutorial or lab). */
function sameComponentSlots(
    offering: CourseOfferingDocument,
    request: RequestSlotKey,
): ICourseOfferingSlot[] {
    return offering.slots.filter((slot) => toSessionType(slot.type) === request.sessionType);
}

function isCurrentSlot(slot: ICourseOfferingSlot, current: ISlotChangeSlot): boolean {
    if (current.offeringSlotId) return slot.id.equals(current.offeringSlotId);
    return slot.day === current.day && slot.startTime === current.startTime &&
        slot.endTime === current.endTime && sectionNumber(slot.groupNumber) === current.groupNumber;
}

export function toMeeting(base: IScheduleMeeting, slot: ICourseOfferingSlot): IScheduleMeeting {
    return {
        courseCode: base.courseCode,
        courseName: base.courseName,
        sessionType: base.sessionType,
        ...(base.instructor ? { instructor: base.instructor } : {}),
        groupNumber: sectionNumber(slot.groupNumber),
        lectureGroupNumber: slot.lectureGroupNumber ?? sectionNumber(slot.groupNumber),
        ...(slot.tutorialNumber ? { tutorialNumber: slot.tutorialNumber } : {}),
        day: slot.day as WeekDay,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
    };
}

/** Every other meeting on the schedule that overlaps the candidate meeting. */
export function clashesWith(
    otherMeetings: readonly IScheduleMeeting[],
    candidate: IScheduleMeeting,
): SlotClash[] {
    return otherMeetings
        .filter(
            (meeting) =>
                computeBlockingIssues({ requiredSessions: [], meetings: [meeting, candidate] })
                    .length > 0,
        )
        .map((meeting) => ({
            courseCode: meeting.courseCode,
            sessionType: meeting.sessionType,
            day: meeting.day,
            startTime: meeting.startTime,
            endTime: meeting.endTime,
        }));
}

function describeSlot(
    slot: ICourseOfferingSlot,
    base: IScheduleMeeting,
    otherMeetings: readonly IScheduleMeeting[],
): SlotOption {
    const usable =
        isWeekDay(slot.day) && TIME_PATTERN.test(slot.startTime) && TIME_PATTERN.test(slot.endTime);
    const clashes = usable ? clashesWith(otherMeetings, toMeeting(base, slot)) : [];
    const seats = seatsRemaining(slot);

    return {
        slotId: slot.id.toString(),
        groupNumber: slot.groupNumber,
        lectureGroupNumber: slot.lectureGroupNumber,
        tutorialNumber: slot.tutorialNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        maxCapacity: slot.maxCapacity,
        seatsRemaining: seats,
        clashes,
        available: usable && seats > 0 && clashes.length === 0,
    };
}

export interface SlotComparison {
    current: ISlotChangeSlot & { slotId: string | null; seatsRemaining: number | null };
    alternatives: SlotOption[];
    /** Set when the comparison could not be built, e.g. the course has no published offering. */
    warning: string | null;
}

/**
 * Req 47: the student's current slot next to every other slot of the same
 * component in the offering, with seats left and clashes against the rest of
 * the student's schedule.
 */
export async function compareSlots(request: SlotChangeRequestDocument): Promise<SlotComparison> {
    const { groupNumber, day, startTime, endTime, location } = request.currentSlot;
    const current = {
        groupNumber,
        day,
        startTime,
        endTime,
        location,
        slotId: null,
        seatsRemaining: null,
    };
    const schedule = await StudentSchedule.findById(request.scheduleId);
    const offering = await findRequestOffering(request);

    if (!schedule) {
        return { current, alternatives: [], warning: "The student's schedule no longer exists" };
    }
    if (!offering) {
        return {
            current,
            alternatives: [],
            warning: `${request.courseCode} has no published offering this term`,
        };
    }

    const index = findRequestedMeetingIndex(schedule.meetings, request);
    const base = schedule.meetings[index];
    if (!base) {
        return {
            current,
            alternatives: [],
            warning: "The requested slot is no longer on the student's schedule",
        };
    }
    const otherMeetings = schedule.meetings.filter((_, position) => position !== index);

    const slots = sameComponentSlots(offering, request);
    const currentSlot = slots.find((slot) => isCurrentSlot(slot, request.currentSlot));

    return {
        current: {
            ...current,
            slotId: currentSlot?.id.toString() ?? null,
            seatsRemaining: currentSlot ? seatsRemaining(currentSlot) : null,
        },
        alternatives: slots
            .filter((slot) => slot !== currentSlot)
            .map((slot) => describeSlot(slot, base, otherMeetings)),
        warning: null,
    };
}

/**
 * Req 48: approve a pending request onto one exact replacement slot. Capacity
 * and clashes are checked again inside the transaction, and the seat is taken
 * only while one is still free, so the last seat cannot be given out twice.
 * The schedule meeting, both seat counts and the request change together.
 */
export async function approveSlotChange(input: {
    requestId: string;
    replacementSlotId: string;
    message?: string;
    respondedBy: Types.ObjectId;
}): Promise<SlotChangeRequestDocument> {
    if (!mongoose.isValidObjectId(input.replacementSlotId)) {
        throw new SlotChangeRefusal(400, "replacementSlotId is not valid");
    }
    const replacementId = new mongoose.Types.ObjectId(input.replacementSlotId);

    const session = await mongoose.startSession();
    let approved: SlotChangeRequestDocument | null = null;
    try {
        await session.withTransaction(async () => {
            const request = await SlotChangeRequest.findById(input.requestId).session(session);
            if (!request) throw new SlotChangeRefusal(404, "Slot-change request not found");
            if (request.status !== "pending") {
                throw new SlotChangeRefusal(409, `A ${request.status} request cannot be approved`);
            }

            const schedule = await StudentSchedule.findById(request.scheduleId).session(session);
            if (!schedule || schedule.status !== "ready_for_review") {
                throw new SlotChangeRefusal(
                    409,
                    "The student's schedule is no longer Ready for Student Review",
                );
            }

            const index = findRequestedMeetingIndex(schedule.meetings, request);
            const base = schedule.meetings[index];
            if (!base) {
                throw new SlotChangeRefusal(
                    409,
                    "The requested slot is no longer on the student's schedule",
                );
            }

            const offering = await findRequestOffering(request, session);
            if (!offering) {
                throw new SlotChangeRefusal(
                    409,
                    `${request.courseCode} has no published offering this term`,
                );
            }

            const slots = sameComponentSlots(offering, request);
            const replacement = slots.find((slot) => slot.id.equals(replacementId));
            if (!replacement) {
                throw new SlotChangeRefusal(
                    400,
                    `That slot is not a ${request.sessionType} of ${request.courseCode}`,
                );
            }
            if (isCurrentSlot(replacement, request.currentSlot)) {
                throw new SlotChangeRefusal(400, "Choose a slot other than the current one");
            }
            if (
                !isWeekDay(replacement.day) ||
                !TIME_PATTERN.test(replacement.startTime) ||
                !TIME_PATTERN.test(replacement.endTime)
            ) {
                throw new SlotChangeRefusal(409, "That slot has an invalid day or time");
            }

            const nextMeeting = toMeeting(base, replacement);
            const otherMeetings = schedule.meetings.filter((_, position) => position !== index);
            const clashes = clashesWith(otherMeetings, nextMeeting);
            if (clashes.length > 0) {
                const [first] = clashes;
                throw new SlotChangeRefusal(
                    409,
                    `That slot clashes with ${first!.courseCode} ${first!.sessionType} on ${first!.day} ${first!.startTime}`,
                );
            }

            // Only the requested lecture, tutorial or lab session moves.
            const freed = slots.find((slot) => isCurrentSlot(slot, request.currentSlot));
            if (!freed) {
                throw new SlotChangeRefusal(409, "The current slot is no longer in the published offering");
            }
            let meetings: IScheduleMeeting[];
            // const oldTutorialNumber = base.tutorialNumber ?? freed?.tutorialNumber;
            // if (replacement.tutorialNumber && oldTutorialNumber) {
            //     const oldPackage = sessionsForTutorial(offering, oldTutorialNumber);
            //     const newPackage = sessionsForTutorial(offering, replacement.tutorialNumber);
            //     const unrelated = schedule.meetings.filter(
            //         (meeting) => meeting.courseCode !== base.courseCode,
            //     );
            //     for (const slot of newPackage) {
            //         if (slot.assignedCount >= slot.maxCapacity) {
            //             throw new SlotChangeRefusal(409, `${slot.type} session has no seats left`);
            //         }
            //         const candidate = toMeeting(base, slot);
            //         if (clashesWith(unrelated, candidate).length > 0) {
            //             throw new SlotChangeRefusal(
            //                 409,
            //                 "The replacement tutorial package clashes with the schedule",
            //             );
            //         }
            //     }
            //     for (const slot of oldPackage) {
            //         if (slot.assignedCount <= 0) {
            //             throw new SlotChangeRefusal(
            //                 409,
            //                 "The current tutorial reservation is inconsistent",
            //             );
            //         }
            //         slot.assignedCount -= 1;
            //     }
            //     for (const slot of newPackage) slot.assignedCount += 1;
            //     // meetings = [...unrelated, ...newPackage.map((slot) => toMeeting(base, slot))];
            //     // Each session keeps its own type: the package also holds the shared lecture.
            //     meetings = [
            //         ...unrelated,
            //         ...newPackage.map((slot) => ({
            //             ...toMeeting(base, slot),
            //             sessionType: toSessionType(slot.type),
            //         })),
            //     ];
            // } else {
            // Only the requested session moves: a tutorial change swaps the tutorial, not its lecture.
            {
                if (replacement.assignedCount >= replacement.maxCapacity) {
                    throw new SlotChangeRefusal(409, "That slot has no seats left");
                }
                if (freed && freed.assignedCount <= 0) {
                    throw new SlotChangeRefusal(
                        409,
                        "The current slot reservation is inconsistent",
                    );
                }
                replacement.assignedCount += 1;
                if (freed) freed.assignedCount -= 1;
                meetings = schedule.meetings.map((meeting, position) =>
                    position === index ? nextMeeting : meeting,
                );
            }
            await offering.save({ session });

            schedule.meetings = meetings as IStudentSchedule["meetings"];
            schedule.blockingIssues = computeBlockingIssues(schedule);
            await schedule.save({ session });

            // Keep the advisor's draft in step: processing rebuilds the timetable from it.
            const draft = await AdvisingSchedule.findOne({
                studentId: schedule.studentId,
                termId: schedule.termId,
            }).session(session);
            if (draft) {
                // const isPackage = Boolean(replacement.tutorialNumber && oldTutorialNumber);
                // const leaving = isPackage
                //     ? sessionsForTutorial(offering, oldTutorialNumber!)
                //     : freed
                //       ? [freed]
                //       : [];
                // const joining = isPackage
                //     ? sessionsForTutorial(offering, replacement.tutorialNumber!)
                //     : [replacement];
                const leaving = freed ? [freed] : [];
                const joining = [replacement];
                const leavingIds = new Set(leaving.map((slot) => String(slot.id)));
                const course = draft.selectedSlots.find((entry) =>
                    entry.offering.equals(offering._id) && leavingIds.has(String(entry.slotId)),
                )?.course;
                if (!course) {
                    throw new SlotChangeRefusal(409, "The course-selection draft no longer contains the current slot. Reconcile the schedule before approval.");
                }
                if (course) {
                    draft.selectedSlots = [
                        ...draft.selectedSlots.filter(
                            (entry) => !leavingIds.has(String(entry.slotId)),
                        ),
                        ...joining.map((slot) => ({
                            course,
                            offering: offering._id,
                            slotId: slot.id,
                        })),
                    ] as typeof draft.selectedSlots;
                    await draft.save({ session });
                }
            }

            const now = new Date();
            approved = await SlotChangeRequest.findOneAndUpdate(
                { _id: request._id, status: "pending" },
                {
                    $set: {
                        status: "approved",
                        response: {
                            ...(input.message ? { message: input.message } : {}),
                            replacementSlot: {
                                offeringId: offering._id,
                                offeringSlotId: replacement.id,
                                groupNumber: nextMeeting.groupNumber,
                                lectureGroupNumber: nextMeeting.lectureGroupNumber,
                                tutorialNumber: nextMeeting.tutorialNumber,
                                day: nextMeeting.day,
                                startTime: nextMeeting.startTime,
                                endTime: nextMeeting.endTime,
                                location: nextMeeting.location,
                            },
                            respondedBy: input.respondedBy,
                            respondedAt: now,
                        },
                    },
                },
                { returnDocument: "after", session },
            );
            if (!approved) throw new SlotChangeRefusal(409, "This request is no longer pending");
        });
    } finally {
        await session.endSession();
    }

    return approved!;
}

/** Req 48: reject a pending request. The schedule and seats stay as they are. */
export async function rejectSlotChange(input: {
    requestId: string;
    message?: string;
    respondedBy: Types.ObjectId;
}): Promise<SlotChangeRequestDocument> {
    const rejected = await SlotChangeRequest.findOneAndUpdate(
        { _id: input.requestId, status: "pending" },
        {
            $set: {
                status: "rejected",
                response: {
                    ...(input.message ? { message: input.message } : {}),
                    respondedBy: input.respondedBy,
                    respondedAt: new Date(),
                },
            },
        },
        { returnDocument: "after" },
    );
    if (rejected) return rejected;

    const existing = await SlotChangeRequest.findById(input.requestId).select("status");
    if (!existing) throw new SlotChangeRefusal(404, "Slot-change request not found");
    throw new SlotChangeRefusal(409, `A ${existing.status} request cannot be rejected`);
}
