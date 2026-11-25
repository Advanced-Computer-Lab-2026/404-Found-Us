import type {
    AllocatedSlot,
    CreditRequirements,
    ScheduleTemplate,
} from "../../api/scheduleTemplates.ts";
import type { CourseOfferingSlot, CourseOfferingWithCourse } from "../../api/offerings.ts";
import type { SessionType } from "../../api/schedules.ts";
import { isOfferingEligible, majorLabel } from "../../utils/majors.ts";
import type { ScheduleCalendarMeeting } from "../WeeklySchedule.tsx";

export type OfferingsById = ReadonlyMap<string, CourseOfferingWithCourse>;

export interface TemplateMeeting extends ScheduleCalendarMeeting {
    slotId: string;
}

/** One course of a template with the sessions its group attends. */
export interface TemplateCourse {
    offeringId: string;
    offering?: CourseOfferingWithCourse;
    slots: CourseOfferingSlot[];
    /** Why the course cannot be scheduled any more, if it cannot. */
    problem: string | null;
}

export interface TemplateDetails {
    courses: TemplateCourse[];
    meetings: TemplateMeeting[];
    creditHours: number;
    isBachelor: boolean;
    /** Sessions that overlap another one on the same day. */
    conflictSlotIds: ReadonlySet<string>;
    /** Places left in the fullest session; null when there are no sessions. */
    seatsLeft: number | null;
    problemCount: number;
}

export function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function groupLabel(studyGroup: string): string {
    return /^\d/.test(studyGroup) ? `Group ${studyGroup}` : studyGroup;
}

export function templateName(template: Pick<ScheduleTemplate, "major" | "studyGroup">): string {
    return `${majorLabel(template.major)} · ${groupLabel(template.studyGroup)}`;
}

export function courseLabel(offering: CourseOfferingWithCourse): string {
    return `${offering.course?.courseCode ?? "Unknown course"} – ${offering.course?.courseName ?? ""}`;
}

/** A session as "Lecture Sat 08:15". */
export function slotText(slot: CourseOfferingSlot): string {
    return `${slot.type} ${slot.day.slice(0, 3)} ${slot.startTime}`;
}

function minutes(time: string): number {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins;
}

export function overlaps(a: CourseOfferingSlot, b: CourseOfferingSlot): boolean {
    return (
        a.day === b.day &&
        minutes(a.startTime) < minutes(b.endTime) &&
        minutes(a.endTime) > minutes(b.startTime)
    );
}

function findConflicts(slots: readonly CourseOfferingSlot[]): Set<string> {
    const found = new Set<string>();
    slots.forEach((a, index) =>
        slots.slice(index + 1).forEach((b) => {
            if (overlaps(a, b)) {
                found.add(a.id);
                found.add(b.id);
            }
        }),
    );
    return found;
}

function toMeeting(offering: CourseOfferingWithCourse, slot: CourseOfferingSlot): TemplateMeeting {
    return {
        slotId: slot.id,
        courseCode: offering.course?.courseCode ?? "",
        courseName: offering.course?.courseName ?? "",
        sessionType: slot.type.toLowerCase() as SessionType,
        groupNumber:
            slot.type !== "Lecture" && slot.tutorialNumber
                ? `T${slot.tutorialNumber}`
                : (slot.lectureGroupNumber ?? slot.groupNumber),
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        instructor: offering.instructorName,
    };
}

/** Everything the screens show about a template, resolved from the offerings it points at. */
export function describeTemplate(
    allocatedSlots: readonly AllocatedSlot[],
    identity: { major: string; semester: number | null },
    offeringById: OfferingsById,
): TemplateDetails {
    const slotIdsByOffering = new Map<string, string[]>();
    for (const { offeringId, slotId } of allocatedSlots) {
        slotIdsByOffering.set(offeringId, [...(slotIdsByOffering.get(offeringId) ?? []), slotId]);
    }

    const courses = [...slotIdsByOffering].map(([offeringId, slotIds]): TemplateCourse => {
        const offering = offeringById.get(offeringId);
        if (!offering) return { offeringId, slots: [], problem: "No longer exists" };

        const slots = offering.slots.filter((slot) => slotIds.includes(slot.id));
        let problem: string | null = null;
        if (!offering.isPublished) problem = "Not published";
        else if (
            identity.semester !== null &&
            !isOfferingEligible(offering.eligibleGroups, identity.major, identity.semester)
        ) {
            problem = "Not eligible";
        } else if (slots.length < slotIds.length) problem = "A slot was removed";
        return { offeringId, offering, slots, problem };
    });

    const slots = courses.flatMap((course) => course.slots);
    return {
        courses,
        meetings: courses.flatMap(({ offering, slots: own }) =>
            offering ? own.map((slot) => toMeeting(offering, slot)) : [],
        ),
        creditHours: courses.reduce(
            (total, { offering }) => total + (offering?.course?.creditHours ?? 0),
            0,
        ),
        isBachelor: courses.some(
            ({ offering }) =>
                offering?.course?.courseType === "project" &&
                /bachelor/i.test(offering.course.courseName),
        ),
        conflictSlotIds: findConflicts(slots),
        seatsLeft:
            slots.length > 0
                ? Math.max(0, Math.min(...slots.map((s) => s.maxCapacity - s.assignedCount)))
                : null,
        problemCount: courses.filter((course) => course.problem).length,
    };
}

/**
 * The credit hours a template needs before it can be published. A bachelor
 * template follows the project's own limits instead, so it has no minimum here.
 */
export function requiredCreditHours(
    details: Pick<TemplateDetails, "isBachelor">,
    semester: number | null,
    requirements: CreditRequirements,
): number | null {
    if (details.isBachelor || semester === null) return null;
    return requirements[semester] ?? null;
}
