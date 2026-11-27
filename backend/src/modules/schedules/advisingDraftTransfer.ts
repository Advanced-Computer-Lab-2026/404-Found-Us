import mongoose from "mongoose";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { getAdditionalCourseOptions } from "../advising_schedule/advisingSchedule.route.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { settledExtraHours } from "../payments/settledAllowance.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";
import { calculate } from "../advisors/Calculations.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import type { UserDocument } from "../users/User.js";
import { isDummyBachelorProject } from "../advising_schedule/bachelorRules.js";
import {
    StudentSchedule,
    type IRequiredSession,
    type StudentScheduleDocument,
} from "./StudentSchedule.js";
import {
    placementForCourse,
    type RecommendationCourse,
    type RecommendationOffering,
} from "./recommendAdvisingSchedule.js";

export class DraftTransferError extends Error {}

export async function validateSelectedDraft(
    student: UserDocument,
    term: { _id: mongoose.Types.ObjectId; season?: string | null },
    weekly?: StudentScheduleDocument,
    { allowIncompleteMandatorySelection = false } = {},
){
    const draft = await AdvisingSchedule.findOne({ studentId: student._id, termId: term._id });
    if (!draft) throw new DraftTransferError("Create a course-selection draft first");
    const unresolved = await ExtraHoursRequest.exists({
        student: student._id,
        term: term._id,
        status: { $in: ["Pending", "Approved"] },
        $or: [
            { status: "Pending" },
            { activatedAt: null },
            { settlementStatus: { $nin: ["Paid", "Deferred to Next Installment"] } },
        ],
    });
    if (unresolved)
        throw new DraftTransferError(
            "Resolve the extra-hours request before continuing to slots: payment or confirmed deferral must activate the courses, or the request must be rejected or cancelled.",
        );
    const profile = student.student!;
    const selected = [
        ...draft.mandatoryCourses,
        ...draft.additionalCourses,
        ...(draft.bachelorProject ? [draft.bachelorProject] : []),
    ];
    if (!selected.length) throw new DraftTransferError("Select courses before continuing to slots");
    const allowance = calculateCreditAllowance(profile.currentSemester, profile.gpa ?? NaN);
    allowance.allowedHours = Math.min(
        34,
        allowance.allowedHours + (await settledExtraHours(student._id, term._id)),
    );
    if (selected.reduce((sum, c) => sum + c.creditHours, 0) > allowance.allowedHours)
        throw new DraftTransferError("Selected courses exceed the active credit allowance");
   if (!allowIncompleteMandatorySelection) {
    const options = await getAdditionalCourseOptions(
        student._id,
        profile,
        term._id,
        term.season!,
        selected,
    );

    if (options.unselectedMandatoryCourseIds.length) {
        throw new DraftTransferError("Handle all mandatory courses before continuing");
    }
}
    const offerings = await CourseOffering.find({
        term: term._id,
        course: { $in: selected.map((c) => c.course) },
        isPublished: true,
    });
    const courses = await Course.find({ _id: { $in: selected.map((c) => c.course) } });
    if (draft.bachelorProject) {
        const eligibility = await calculate(student._id, profile);
        if (!eligibility.bachelorProjectEligibility.eligible)
            throw new DraftTransferError(eligibility.bachelorProjectEligibility.reason);
        if (draft.bachelorProject.season !== term.season)
            throw new DraftTransferError(
                "The bachelor-project season must match the academic term",
            );
        const accompanying = courses.filter(
            (c) => String(c._id) !== String(draft.bachelorProject!.course),
        );
        try {
            validateBachelorCourses(accompanying, draft.bachelorProject.creditHours);
        } catch (error) {
            throw new DraftTransferError((error as Error).message);
        }
        const settled = await ExtraHoursRequest.find({
            student: student._id,
            term: term._id,
            status: "Approved",
            purpose: "Bachelor Accompanying Courses",
            activatedAt: { $exists: true },
            settlementStatus: { $in: ["Paid", "Deferred to Next Installment"] },
        });
        const paidIds = new Set(settled.flatMap((r) => r.courses.map((c) => String(c.course))));
        if (accompanying.some((c) => !paidIds.has(String(c._id))))
            throw new DraftTransferError(
                "Every accompanying course requires approved and settled extra hours",
            );
    }
    const passedRecords = await AcademicRecord.find({ student: student._id, status: "completed" });
    const passedCourses = await Course.find({
        _id: { $in: passedRecords.map((r) => r.course) },
    }).select("courseCode");
    const completedCodes = new Set(passedCourses.map((c) => c.courseCode));
    for (const entry of selected) {
        // The dummy bachelor project has no course, offering or slots (Req 60).
        if (isDummyBachelorProject(entry.course)) continue;
        const course = courses.find((c) => String(c._id) === String(entry.course));
        if (
            course &&
            String(course._id) !== String(draft.bachelorProject?.course) &&
            !course.prerequisites.every((code) => completedCodes.has(code))
        )
            throw new DraftTransferError(`${entry.courseCode}: prerequisites are not complete`);
      const offering = offerings.find(
    (o) => String(o.course) === String(entry.course),
);

      if (!course)
    throw new DraftTransferError(`${entry.courseCode}: course record not found`);

if (!offering)
    throw new DraftTransferError(`${entry.courseCode}: no published offering in the active term`);

if (course.offeringSeason !== term.season)
    throw new DraftTransferError(
        `${entry.courseCode}: course season is ${course.offeringSeason}, active term is ${term.season}`,
    );
    }
    if (weekly) {
        const codes = new Set(selected.map((c) => c.courseCode));
        if (
            weekly.registeredCourses.length !== codes.size ||
            weekly.registeredCourses.some((c) => !codes.has(c.courseCode))
        )
            throw new DraftTransferError(
                "Course selection changed. Return to courses and continue to slots again",
            );
        for (const meeting of weekly.meetings) {
            const course = courses.find((c) => c.courseCode === meeting.courseCode);
            const offering = offerings.find((o) => String(o.course) === String(course?._id));
            const slot = offering?.slots.find((s) => {
                const section = Number(/(\d+)\s*$/.exec(s.groupNumber)?.[1] ?? 1);
                return (
                    s.type.toLowerCase() === meeting.sessionType &&
                    s.day === meeting.day &&
                    s.startTime === meeting.startTime &&
                    s.endTime === meeting.endTime &&
                    s.room === meeting.location &&
                    section === meeting.groupNumber
                );
            });
            if (!slot)
                throw new DraftTransferError(
                    `${meeting.courseCode}: choose a slot from its published offering`,
                );
            const reservedHere = draft.selectedSlots.some((entry) =>
                String(entry.offering) === String(offering?._id) && String(entry.slotId) === String(slot.id));
            if (reservedHere ? slot.assignedCount > slot.maxCapacity : slot.assignedCount >= slot.maxCapacity)
                throw new DraftTransferError(`${meeting.courseCode}: the selected slot is full`);
        }
    }
    return { draft, selected, courses, offerings };
}

export async function transferCourseDraft(
    student: UserDocument,
    term: InstanceType<typeof AcademicTerm>,
) {
   const { draft, selected, courses, offerings } = await validateSelectedDraft(
    student,
    term,
    undefined,
    { allowIncompleteMandatorySelection: true },
);
    if (draft.status !== "draft")
        throw new DraftTransferError("Only an editable course draft can continue to slots");
    let weekly = await StudentSchedule.findOne({ studentId: student._id, termId: term._id });
    if (weekly?.status === "processed")
        throw new DraftTransferError("A processed schedule cannot be overwritten");
    const slices = selected.map((entry) => {
        if (isDummyBachelorProject(entry.course)) {
            return {
                registeredCourses: [
                    {
                        courseCode: entry.courseCode,
                        courseName: entry.courseName,
                        creditHours: entry.creditHours,
                    },
                ],
                requiredSessions: [],
                meetings: [],
            };
        }
        const course = courses.find((c) => String(c._id) === String(entry.course))!;
        const offering = offerings.find((o) => String(o.course) === String(entry.course))!;
        const courseData: RecommendationCourse = { ...course.toObject(), id: String(course._id) };
        const offeringData: RecommendationOffering = {
            courseId: String(course._id),
            isPublished: true,
            slots: offering.toObject().slots.map((slot) => ({ ...slot })),
        };
        const slice = placementForCourse(courseData, offeringData);
        // Weekly teaching hours define the required number of sessions, even if
        // a published offering omits a required session type.
        const requiredSessions: IRequiredSession[] = (
            [
                ["lecture", course.lectureHours],
                ["tutorial", course.tutorialHours],
                ["lab", course.labHours],
            ] as const
        )
            .filter(([, hours]) => hours > 0)
            .map(([sessionType, hours]) => ({
                courseCode: course.courseCode,
                courseName: course.courseName,
                sessionType,
                slotCount: Math.ceil(hours / 2),
            }));
        return { ...slice, requiredSessions };
    });
    const existingMeetings = weekly?.meetings ?? [];
    const data = {
        status: "draft",
        kind: "advising",
        meetingsSourcedFromOfferings: true,
        registeredCourses: slices.flatMap((s) => s.registeredCourses),
        requiredSessions: slices.flatMap((s) => s.requiredSessions),
        meetings: slices.flatMap((slice) => {
            const code = slice.registeredCourses[0]!.courseCode;
            const saved = existingMeetings.filter((m) => m.courseCode === code);
            return saved.length ? saved : slice.meetings;
        }),
    };
    if (!weekly) weekly = new StudentSchedule({ studentId: student._id, termId: term._id });
    weekly.set(data);
    await weekly.save();
    return weekly;
}
