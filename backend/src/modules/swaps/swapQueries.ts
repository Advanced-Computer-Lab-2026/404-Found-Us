import type { Types } from "mongoose";
import { CourseOffering, type ICourseOfferingSlot } from "../offerings/CourseOffering.js";
import "../courses/Course.js";
import type { CourseDocument } from "../courses/Course.js";
import "../users/User.js";
import type { UserDocument } from "../users/User.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { normaliseCourseCodes, resolveSession, type GroupSession } from "./swapEligibility.js";

/** A standard group with its allocated slots resolved into real sessions. */
export interface GroupCandidate {
    id: string;
    studyGroup: string;
    major: string;
    semester: number;
    courseCodes: string[];
    sessions: GroupSession[];
    /**
     * False when the group's timetable is not fully usable: an allocated slot no
     * longer exists, its offering is missing, or the offering is unpublished.
     * These are the "partial" groups the swap viewer must exclude.
     */
    isComplete: boolean;
}

interface ResolvedOffering {
    courseCode: string;
    courseName: string;
    instructors: string[];
    isPublished: boolean;
    belongsToTerm: boolean;
    slotsById: Map<string, ICourseOfferingSlot>;
}

/**
 * Standard schedule groups for one term, with allocated courses resolved
 * through their CourseOfferings and timetable sessions resolved independently.
 *
 * The join has to happen here rather than in a single MongoDB filter: a group's
 * course set lives in CourseOffering.course, one hop away from the group's own
 * allocatedSlots, so set equality cannot be expressed as a plain query
 * predicate. This runs as three queries regardless of how many groups exist.
 */
export async function loadStandardGroups(termId: Types.ObjectId): Promise<GroupCandidate[]> {
    // 1. Every published standard group in the student's exact term. Anything that is not a
    //    StandardSchedule document (custom or irregular timetables) is excluded
    //    by construction, because only standard groups are stored here.
    const groups = await StandardSchedule.find({ term: termId, isPublished: true }).sort({
        major: 1,
        semester: 1,
        studyGroup: 1,
    });

    const offeringIds = [
        ...new Set(
            groups.flatMap((group) =>
                group.allocatedSlots.map((slot) => slot.offeringId.toString()),
            ),
        ),
    ];

    if (offeringIds.length === 0) return [];

    // 2. Resolve the offerings in one round trip, with the course and assigned
    //    instructors populated so we can read courseCode, courseName, and fullName.
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
        .populate<{ course: CourseDocument | null }>("course")
        .populate<{ assignedInstructors: (UserDocument | string)[] }>({
            path: "assignedInstructors",
            select: "fullName",
        });

    // 3. Index offerings and their slots for O(1) lookup while walking the groups.
    const offeringsById = new Map<string, ResolvedOffering>();
    for (const offering of offerings) {
        if (!offering.course) continue;

        const instructors = (offering.assignedInstructors ?? [])
            .map((inst) =>
                typeof inst === "string"
                    ? inst
                    : inst && typeof inst === "object" && "fullName" in inst
                      ? inst.fullName
                      : String(inst),
            )
            .filter(Boolean);

        offeringsById.set(offering._id.toString(), {
            courseCode: offering.course.courseCode,
            courseName: offering.course.courseName,
            instructors,
            isPublished: offering.isPublished,
            belongsToTerm: offering.term.toString() === termId.toString(),
            slotsById: new Map(offering.slots.map((slot) => [slot.id.toString(), slot])),
        });
    }

    return groups.map((group) => {
        const sessions: GroupSession[] = [];
        const courseCodes: string[] = [];
        let isComplete = group.allocatedSlots.length > 0;

        for (const allocated of group.allocatedSlots) {
            const offering = offeringsById.get(allocated.offeringId.toString());
            if (offering) courseCodes.push(offering.courseCode);
            const slot = offering?.slotsById.get(allocated.slotId.toString());

            if (!offering || !slot || !offering.isPublished || !offering.belongsToTerm) {
                isComplete = false;
                continue;
            }

            sessions.push(
                resolveSession({
                    courseCode: offering.courseCode,
                    courseName: offering.courseName,
                    instructors: offering.instructors,
                    slot,
                }),
            );
        }

        return {
            id: group._id.toString(),
            studyGroup: group.studyGroup,
            major: group.major,
            semester: group.semester,
            courseCodes: normaliseCourseCodes(courseCodes),
            sessions,
            isComplete,
        };
    });
}
