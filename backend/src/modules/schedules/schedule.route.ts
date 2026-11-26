import { Router } from "express";
import mongoose from "mongoose";
import { DraftTransferError, transferCourseDraft, validateSelectedDraft } from "./advisingDraftTransfer.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import { CourseOffering, getAllOfferingSessions } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { getActiveTerm, isBeforeDeadline } from "../terms/term.utils.js";
import { isStudentRole, User, type UserDocument, type UserRole } from "../users/User.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { SlotChangeRequest } from "../slotChanges/SlotChangeRequest.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { AdvisingSlotError } from "../advising_schedule/advisingSlots.js";
import { findUnresolvedApprovalOrPaymentBlocker } from "../advising_schedule/processingBlockers.js";
import {
    listAdvisingCourseOptions,
    meetingsForOffering,
    placementForCourse,
    prerequisiteWarnings,
    courseMatchesStudentFaculty,
    slotsForOneSection,
    type RecommendationCourse,
    type RecommendationOffering,
    type RecommendationRecord,
    type RecommendationSlot,
} from "./recommendAdvisingSchedule.js";
import {
    buildScheduleWeek,
    computeBlockingIssues,
    hiddenScheduleMessage,
    isCompletedDraft,
    missingRequiredSessions,
    scheduleStatusLabel,
    staffCanEditDraft,
    staffCanViewSchedule,
    studentCanViewSchedule,
} from "./scheduleAccess.js";
import {
    addMeetingBodySchema,
    changeRequestBodySchema,
    meetingParamsSchema,
    preferencesBodySchema,
    studentIdParamsSchema,
    updateMeetingBodySchema,
    type PreferencesBody,
} from "./schedule.schema.js";
import {
    SchedulingPreference,
    type SchedulingPreferenceDocument,
} from "../preferences/SchedulingPreference.js";
import {
    StudentSchedule,
    type IScheduleMeeting,
    type StudentScheduleDocument,
} from "./StudentSchedule.js";
import { releaseAdvisingScheduleForReview } from "../advising_schedule/advisingSchedule.route.js";
import { DUMMY_BACHELOR_PROJECT } from "../advising_schedule/bachelorRules.js";

export const scheduleRouter = Router();

class ScheduleTransitionRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function presentSchedule(
    schedule: StudentScheduleDocument,
    student: UserDocument,
    term: {
        _id: unknown;
        name: string;
        academicYear: string;
        season: string;
        advisingDeadline?: Date | null;
    },
    viewerRole: UserRole,
) {
    // const projects = await Course.find({courseCode:{$in:schedule.registeredCourses.map(c=>c.courseCode)},courseType:"project",courseName:/bachelor/i}).select("courseCode courseName creditHours");
    const projects = [
        ...(await Course.find({courseCode:{$in:schedule.registeredCourses.map(c=>c.courseCode)},courseType:"project",courseName:/bachelor/i}).select("courseCode courseName creditHours")),
        // The dummy bachelor project (Req 60) has no Course document.
        ...schedule.registeredCourses
            .filter((c) => c.courseCode === DUMMY_BACHELOR_PROJECT.courseCode)
            .map((c) => ({ _id: DUMMY_BACHELOR_PROJECT.course, courseCode: c.courseCode, courseName: c.courseName, creditHours: c.creditHours })),
    ];
    const projectCodes=new Set(projects.map(c=>c.courseCode));
    const projectOfferings=projects.length?await CourseOffering.find({term:String(term._id),course:{$in:projects.map(c=>c._id)}}).populate<{assignedInstructors:{fullName:string;email:string}[]}>("assignedInstructors","fullName email"):[];
    const taughtMeetings=schedule.toObject().meetings.map((meeting,sourceIndex)=>({...meeting,sourceIndex})).filter(meeting=>!projectCodes.has(meeting.courseCode));
    const projectOnly=projects.length>0 && schedule.registeredCourses.every(c=>projectCodes.has(c.courseCode));
    const week = projectOnly ? [] : buildScheduleWeek(taughtMeetings);
    const isStaff =
        viewerRole === "Advisor" || viewerRole === "Coordinator" || viewerRole === "Administrator";
    const blockingIssues = computeBlockingIssues(schedule);
    const missingSessions = missingRequiredSessions(schedule);
    const canReview = viewerRole === "Advisor" || viewerRole === "Coordinator";
    const canEdit = staffCanEditDraft(viewerRole, student.role, schedule);

    return {
        student: {
            studentId: student.student?.studentId,
            fullName: student.fullName,
            email: student.email,
            role: student.role,
            major: student.student?.major,
            currentSemester: student.student?.currentSemester,
        },
        term: {
            id: term._id,
            name: term.name,
            academicYear: term.academicYear,
            season: term.season,
        },
        kind: schedule.kind,
        status: schedule.status,
        statusLabel: scheduleStatusLabel(schedule.status, schedule.revisionComments?.length ?? 0),
        readOnly:
            viewerRole === "Administrator" ||
            viewerRole === "Advising Student" ||
            viewerRole === "Normal Student",
        canEdit,
        // Req 40: slot-change requests close at the advising deadline.
        canRespond:
            viewerRole === "Advising Student" &&
            isCompletedDraft(schedule) &&
            isBeforeDeadline(term.advisingDeadline),
        revisionComments: (schedule.revisionComments ?? []).map((comment) => ({
            body: comment.body,
            createdAt: comment.createdAt.toISOString(),
        })),
        week,
        bachelorProjects:projects.map(project=>{
            const offering=projectOfferings.find(o=>String(o.course)===String(project._id));
            const instructors=(offering?.assignedInstructors??[]) as unknown as {fullName:string;email:string}[];
            return {courseCode:project.courseCode,courseName:project.courseName,creditHours:project.creditHours,season:term.season,instructors:instructors.map(i=>({fullName:i.fullName,email:i.email})),arrangement:"Arrange project meetings directly with your instructor. Weekly class slots and days off do not describe project work."};
        }),
        projectOnly,
        daysOff: week.filter((day) => day.isDayOff).map((day) => day.day),
        meetings: taughtMeetings.map((meeting) => ({
            ...(projectCodes.size ? {sourceIndex:meeting.sourceIndex} : {}),
            courseCode: meeting.courseCode,
            courseName: meeting.courseName,
            sessionType: meeting.sessionType,
            groupNumber: meeting.groupNumber,
            day: meeting.day,
            startTime: meeting.startTime,
            endTime: meeting.endTime,
            location: meeting.location,
            instructor: meeting.instructor ?? null,
        })),
        ...(isStaff
            ? {
                  blockingIssues,
                  missingSessions,
                  requiredSessions: schedule.requiredSessions.map((session) => ({
                      courseCode: session.courseCode,
                      courseName: session.courseName,
                      sessionType: session.sessionType,
                      slotCount: session.slotCount,
                  })),
                  offeringDataWarnings: schedule.offeringDataWarnings ?? [],
                  canMarkReadyForReview:
                      canReview &&
                      schedule.kind === "advising" &&
                      schedule.status === "draft" &&
                      blockingIssues.length === 0 &&
                      missingSessions.length === 0,
              }
            : {}),
    };
}

async function loadStaffStudentSchedule(
    viewer: UserDocument,
    studentId: string,
): Promise<
    | {
          ok: true;
          student: UserDocument;
          term: InstanceType<typeof AcademicTerm>;
          schedule: StudentScheduleDocument;
      }
    | { ok: false; status: number; error: string }
> {
    if (
        viewer.role !== "Advisor" &&
        viewer.role !== "Coordinator" &&
        viewer.role !== "Administrator"
    ) {
        return { ok: false, status: 403, error: "Forbidden" };
    }

    const student = await User.findOne({
        "student.studentId": studentId,
        isActive: true,
    });

    if (!student || !isStudentRole(student.role)) {
        return { ok: false, status: 404, error: "Student not found" };
    }

    // Advisors only see advising students; Coordinators may also see a normal
    // student's processed schedule (agreed with the TA, beyond Req 31).
    if (viewer.role === "Advisor" && student.role !== "Advising Student") {
        return { ok: false, status: 403, error: "You can only view advising student schedules" };
    }

    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) {
        return { ok: false, status: 404, error: "No current academic term is configured" };
    }

    const schedule = await StudentSchedule.findOne({
        studentId: student._id,
        termId: term._id,
    });

    if (!schedule || !staffCanViewSchedule(viewer.role, student.role, schedule)) {
        const message =
            student.role === "Normal Student"
                ? "No processed schedule is available for this student"
                : "No schedule is available for this student";
        return { ok: false, status: 404, error: message };
    }

    if (
        student.role === "Advising Student" &&
        schedule.kind === "advising" &&
        !schedule.meetingsSourcedFromOfferings
    ) {
        await syncAdvisingScheduleFromOfferings(schedule, term._id);
    }

    return { ok: true, student, term, schedule };
}

function persistValidation(schedule: StudentScheduleDocument): string[] {
    schedule.blockingIssues = computeBlockingIssues(schedule);
    return schedule.blockingIssues;
}

// A template that no longer matches its offerings is a data conflict (409), not a server
// bug, so errorHandler passes the message through and the page can show it.
function templateConflict(message: string): Error & { status: number } {
    return Object.assign(new Error(message), { status: 409 });
}

async function applyAssignedStandardSchedule(
    schedule: StudentScheduleDocument,
    student: UserDocument,
    term: InstanceType<typeof AcademicTerm>,
): Promise<void> {
    if (
        student.role !== "Normal Student" ||
        schedule.kind !== "standard" ||
        !student.student?.assignedScheduleId
    ) {
        // For Normal Students with a standard schedule, we must ensure stale
        // meetings from the DB are not shown if the template cannot be applied.
        if (student.role === "Normal Student" && schedule.kind === "standard") {
            schedule.set("meetings", []);
        }
        return;
    }

    const template = await StandardSchedule.findOne({
        _id: student.student.assignedScheduleId,
        term: term._id,
        major: student.student.major,
        semester: student.student.currentSemester,
        isPublished: true,
    }).populate({
        path: "allocatedSlots.offeringId",
        populate: [
            { path: "course", select: "courseCode courseName creditHours" },
            { path: "assignedInstructors", select: "fullName" },
        ],
    });

    if (!template) {
        throw templateConflict(
            "No published standard schedule matches the student's assignment and active term",
        );
    }

    const meetings: IScheduleMeeting[] = [];
    const courses = new Map<
        string,
        { courseCode: string; courseName: string; creditHours: number }
    >();

    for (const allocation of template.allocatedSlots) {
        // The populate operation replaces offeringId with its document.
        const offering = allocation.offeringId as unknown as {
            _id: unknown;
            course: {
                courseCode: string;
                courseName: string;
                creditHours: number;
            } | null;
            assignedInstructors: { fullName: string }[];
            slots: {
                id: unknown;
                type: "Lecture" | "Tutorial" | "Lab";
                groupNumber: string;
                day: IScheduleMeeting["day"];
                startTime: string;
                endTime: string;
                room: string;
            }[];
        } | null;

        if (!offering?.course) {
            throw templateConflict("An allocated slot references a missing course offering");
        }

        const slot = offering.slots.find(
            (candidate) => String(candidate.id) === String(allocation.slotId),
        );

        if (!slot) {
            throw templateConflict(
                `An allocated slot for ${offering.course.courseCode} no longer exists in its course offering`,
            );
        }

        const course = offering.course;
        courses.set(course.courseCode, {
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        });

        const groupNumber = Number(slot.groupNumber);
        if (!Number.isFinite(groupNumber) || groupNumber < 1) {
            throw templateConflict(`Invalid group number for ${course.courseCode}`);
        }

        meetings.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: slot.type.toLowerCase() as IScheduleMeeting["sessionType"],
            groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
            instructor: offering.assignedInstructors[0]?.fullName,
        });
    }

    // Update only this in-memory document for the response. Do not save it:
    // StudentSchedule remains the workflow/status record.
    schedule.set("meetings", meetings);
    schedule.set("registeredCourses", [...courses.values()]);
}

async function getAssignedStandardMeetings(
    student: UserDocument,
    termId: InstanceType<typeof AcademicTerm>["_id"],
): Promise<IScheduleMeeting[] | null> {
    const assignedScheduleId = student.student?.assignedScheduleId;

    if (!assignedScheduleId || student.role !== "Normal Student") {
        return null;
    }

    const template = await StandardSchedule.findOne({
        _id: assignedScheduleId,
        term: termId,
        major: student.student!.major,
        semester: student.student!.currentSemester,
        isPublished: true,
    }).populate({
        path: "allocatedSlots.offeringId",
        populate: [
            { path: "course", select: "courseCode courseName" },
            { path: "assignedInstructors", select: "fullName" },
        ],
    });

    if (!template) {
        throw templateConflict(
            "The student's assigned standard schedule is missing, unpublished, or belongs to another term.",
        );
    }

    type PopulatedOffering = {
        course: { courseCode: string; courseName: string } | null;
        assignedInstructors: { fullName: string }[];
        slots: {
            id: unknown;
            type: "Lecture" | "Tutorial" | "Lab";
            groupNumber: string;
            day: IScheduleMeeting["day"];
            startTime: string;
            endTime: string;
            room: string;
        }[];
    };

    const meetings: IScheduleMeeting[] = [];

    for (const allocation of template.allocatedSlots) {
        const offering = allocation.offeringId as unknown as PopulatedOffering;

        if (!offering?.course) {
            throw templateConflict("An allocated standard-schedule slot has no valid course offering.");
        }

        const slot = offering.slots.find(
            (candidate) => String(candidate.id) === String(allocation.slotId),
        );

        if (!slot) {
            throw templateConflict(
                `An allocated slot for ${offering.course.courseCode} no longer exists.`,
            );
        }

        const groupNumber = Number(slot.groupNumber);

        if (!Number.isInteger(groupNumber) || groupNumber < 1) {
            throw templateConflict(`Invalid group number for ${offering.course.courseCode}.`);
        }

        meetings.push({
            courseCode: offering.course.courseCode,
            courseName: offering.course.courseName,
            sessionType: slot.type.toLowerCase() as IScheduleMeeting["sessionType"],
            groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
            instructor: offering.assignedInstructors?.[0]?.fullName,
        });
    }

    return meetings;
}

scheduleRouter.get("/me", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role) || !viewer.student) {
            res.status(403).json({ error: "Only students can view their own schedule" });
            return;
        }

        const term = await AcademicTerm.findOne({ isActive: true });
        if (!term) {
            res.status(404).json({ error: "No current academic term is configured" });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: viewer._id,
            termId: term._id,
        });
        if (!schedule || !studentCanViewSchedule(viewer.role, schedule)) {
            res.status(404).json({ error: hiddenScheduleMessage(viewer.role) });
            return;
        }

        // Legacy advising schedules may still contain synthetic seeded meetings.
        // Rebuild them once from published offerings before the student sees them.
        // The marker prevents subsequent reads from overwriting advisor edits.
        if (
            viewer.role === "Advising Student" &&
            schedule.kind === "advising" &&
            !schedule.meetingsSourcedFromOfferings
        ) {
            await syncAdvisingScheduleFromOfferings(schedule, term._id);
        }

        await applyAssignedStandardSchedule(schedule, viewer, term);

        const assignedMeetings =
            viewer.role === "Normal Student"
                ? await getAssignedStandardMeetings(viewer, term._id)
                : null;

        if (assignedMeetings !== null) {
            schedule.set("meetings", assignedMeetings);
        }

res.json(await presentSchedule(schedule, viewer, term, viewer.role));    } catch (error) {
        next(error);
    }
});

function presentPreferences(preferences: SchedulingPreferenceDocument) {
    return {
        preferredDays: preferences.preferredDays,
        avoidedDays: preferences.avoidedDays,
        preferredTimeRanges: preferences.preferredTimeRanges,
        avoidedTimeRanges: preferences.avoidedTimeRanges,
        preferredGroups: preferences.preferredGroups,
        desiredDaysOff: preferences.desiredDaysOff,
        priorityOrder: preferences.priorityOrder,
        notes: preferences.notes,
        updatedAt: preferences.updatedAt,
    };
}

type UnmetPreference = {
    preference: "desiredDaysOff" | "avoidedDays" | "avoidedTimeRanges";
    value: string;
    sessions: {
        courseCode: string;
        sessionType: string;
        day: string;
        startTime: string;
        endTime: string;
    }[];
    message: string;
};

const UNMET_PREFERENCE_LABELS: Record<UnmetPreference["preference"], string> = {
    desiredDaysOff: "desired day off",
    avoidedDays: "avoided day",
    avoidedTimeRanges: "avoided time",
};

function describeSessions(meetings: IScheduleMeeting[], withTimes: boolean): string {
    const names = meetings.map(
        (meeting) =>
            `${meeting.courseCode} ${meeting.sessionType}` +
            (withTimes ? ` (${meeting.day} ${meeting.startTime}-${meeting.endTime})` : ""),
    );
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// Req 57: days or times the student asked to avoid that the released schedule
// still uses. Those sessions cannot be avoided or replaced.
// Req 58: the same check on the draft, worded for the Advisor or Coordinator.
// Either way it is a warning only and never blocks a schedule.
function findUnmetPreferences(
    preferences: SchedulingPreferenceDocument,
    meetings: IScheduleMeeting[],
    audience: "student" | "staff",
): UnmetPreference[] {
    const unmet: UnmetPreference[] = [];

    function add(
        preference: UnmetPreference["preference"],
        value: string,
        matches: IScheduleMeeting[],
        where: string,
    ) {
        if (matches.length === 0) return;

        const plural = matches.length > 1;
        const message =
            audience === "student"
                ? `${value}: ${describeSessions(matches, false)} ${plural ? "are" : "is"} scheduled ${where}. ${plural ? "They" : "It"} cannot be avoided or replaced.`
                : `${value} (${UNMET_PREFERENCE_LABELS[preference]}): ${describeSessions(matches, true)} ${plural ? "are" : "is"} scheduled ${where}.`;

        unmet.push({
            preference,
            value,
            sessions: matches.map((meeting) => ({
                courseCode: meeting.courseCode,
                sessionType: meeting.sessionType,
                day: meeting.day,
                startTime: meeting.startTime,
                endTime: meeting.endTime,
            })),
            message,
        });
    }

    for (const day of preferences.desiredDaysOff) {
        add(
            "desiredDaysOff",
            day,
            meetings.filter((meeting) => meeting.day === day),
            "on this day",
        );
    }

    for (const day of preferences.avoidedDays) {
        add(
            "avoidedDays",
            day,
            meetings.filter((meeting) => meeting.day === day),
            "on this day",
        );
    }

    for (const range of preferences.avoidedTimeRanges) {
        const [start, end] = range.split("-");
        if (!start || !end) continue;

        add(
            "avoidedTimeRanges",
            range,
            meetings.filter((meeting) => meeting.startTime < end && start < meeting.endTime),
            "during this time",
        );
    }

    return unmet;
}

// Req 58: an Advisor or Coordinator building an advising draft also sees where
// it misses the student's preferences. Administrators only read schedules.
async function presentStaffSchedule(
    schedule: StudentScheduleDocument,
    student: UserDocument,
    term: InstanceType<typeof AcademicTerm>,
    viewerRole: UserRole,
) {
    const view = await presentSchedule(schedule, student, term, viewerRole);

    if (
        (viewerRole !== "Advisor" && viewerRole !== "Coordinator") ||
        student.role !== "Advising Student"
    ) {
        return view;
    }

    const preferences = await SchedulingPreference.findOne({
        student: student._id,
        term: term._id,
    });
    const registeredCodes = [
        ...new Set(schedule.registeredCourses.map((course) => course.courseCode)),
    ];
    const [records, courses] = await Promise.all([
        AcademicRecord.find({ student: student._id }).populate("course"),
        Course.find({ courseCode: { $in: registeredCodes } }),
    ]);
    const recommendationRecords: RecommendationRecord[] = [];
    for (const record of records) {
        const course = catalogueCourseOf(record.course);
        if (!course) continue;
        if (
            record.status !== "completed" &&
            record.status !== "current" &&
            record.status !== "failed" &&
            record.status !== "unattended"
        ) {
            continue;
        }
        recommendationRecords.push({ courseCode: course.courseCode, status: record.status });
    }

    return {
        ...view,
        preferenceConflicts: preferences
            ? findUnmetPreferences(preferences, schedule.meetings, "staff")
            : [],
        advisingWarnings: prerequisiteWarnings(
            registeredCodes,
            courses.map((course) => ({
                courseCode: course.courseCode,
                prerequisites: course.prerequisites ?? [],
            })),
            recommendationRecords,
        ),
    };
}

// Req 57: only an advising student submits preferences, for the current term.
async function loadPreferencesTerm(
    viewer: UserDocument,
): Promise<
    | { ok: true; term: InstanceType<typeof AcademicTerm>; isOpen: boolean }
    | { ok: false; status: number; error: string }
> {
    if (viewer.role !== "Advising Student" || !viewer.student) {
        return {
            ok: false,
            status: 403,
            error: "Only advising students can submit scheduling preferences",
        };
    }

    const term = await getActiveTerm();
    if (!term) {
        return { ok: false, status: 404, error: "No current academic term is configured" };
    }

    const isOpen = isBeforeDeadline(term.advisingDeadline);

    return { ok: true, term, isOpen };
}

scheduleRouter.get("/me/preferences", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        const loaded = await loadPreferencesTerm(viewer);
        if (!loaded.ok) {
            res.status(loaded.status).json({ error: loaded.error });
            return;
        }

        const { term, isOpen } = loaded;
        const preferences = await SchedulingPreference.findOne({
            student: viewer._id,
            term: term._id,
        });

        // Only compare against a schedule the student can already see, so a
        // hidden draft is never revealed.
        const schedule = preferences
            ? await StudentSchedule.findOne({ studentId: viewer._id, termId: term._id })
            : null;
        const unmetPreferences =
            preferences && schedule && studentCanViewSchedule(viewer.role, schedule)
                ? findUnmetPreferences(preferences, schedule.meetings, "student")
                : [];

        res.json({
            term: {
                id: term._id,
                name: term.name,
                academicYear: term.academicYear,
                season: term.season,
            },
            advisingDeadline: term.advisingDeadline ?? null,
            isOpen,
            preferences: preferences ? presentPreferences(preferences) : null,
            unmetPreferences,
        });
    } catch (error) {
        next(error);
    }
});

// Preferences are stored for the advisor only. They are never applied
// automatically, so they cannot override any academic or scheduling rule.
// TODO: keep preferences out of the draft checks (computeBlockingIssues,
// missingRequiredSessions) and out of the future mandatory-course,
// prerequisite, published-offering, capacity, credit-hour and extra-hour
// checks. Preferred groups should also be checked against the published
// groups once offerings exist.
scheduleRouter.put(
    "/me/preferences",
    requireAuth,
    validate({ body: preferencesBodySchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const loaded = await loadPreferencesTerm(viewer);
            if (!loaded.ok) {
                res.status(loaded.status).json({ error: loaded.error });
                return;
            }

            if (!loaded.isOpen) {
                res.status(403).json({
                    error: loaded.term.advisingDeadline
                        ? "The advising deadline has passed"
                        : "No advising deadline is set for the current term",
                });
                return;
            }

            const body = req.body as PreferencesBody;
            const preferences = await SchedulingPreference.findOneAndUpdate(
                { student: viewer._id, term: loaded.term._id },
                { $set: body },
                {
                    upsert: true,
                    returnDocument: "after",
                    runValidators: true,
                    setDefaultsOnInsert: true,
                },
            );

            res.json(presentPreferences(preferences));
        } catch (error) {
            next(error);
        }
    },
);

scheduleRouter.get("/students", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (
            viewer.role !== "Advisor" &&
            viewer.role !== "Coordinator" &&
            viewer.role !== "Administrator"
        ) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();
        const filter: Record<string, unknown> = { isActive: true };

        // Coordinators and Administrators see normal and advising students; Advisors only advising.
        if (viewer.role === "Administrator" || viewer.role === "Coordinator") {
            filter.role = { $in: ["Normal Student", "Advising Student"] };
        } else {
            filter.role = "Advising Student";
        }

        if (search) {
            const pattern = new RegExp(escapeRegex(search), "i");
            filter.$or = [
                { "student.studentId": pattern },
                { fullName: pattern },
                { email: pattern },
            ];
        }

        const students = await User.find(filter).sort({ fullName: 1 }).limit(50);
        const term = await AcademicTerm.findOne({ isActive: true });
        const schedules = term
            ? await StudentSchedule.find({
                  termId: term._id,
                  studentId: { $in: students.map((student) => student._id) },
              })
            : [];
        const scheduleByStudent = new Map(
            schedules.map((schedule) => [String(schedule.studentId), schedule]),
        );

        res.json({
            students: students.map((student) => {
                const schedule = scheduleByStudent.get(String(student._id));
                return {
                    studentId: student.student?.studentId,
                    fullName: student.fullName,
                    email: student.email,
                    role: student.role,
                    major: student.student?.major,
                    currentSemester: student.student?.currentSemester,
                    scheduleStatus: schedule
                        ? scheduleStatusLabel(
                              schedule.status,
                              schedule.revisionComments?.length ?? 0,
                          )
                        : "No schedule",
                    schedulePhase: schedule?.status ?? null,
                    visibleToStudent: schedule
                        ? studentCanViewSchedule(student.role, schedule)
                        : false,
                };
            }),
        });
    } catch (error) {
        next(error);
    }
});

scheduleRouter.post("/students/:studentId/from-course-draft", requireAuth, validate({ params: studentIdParamsSchema }), async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") { res.status(403).json({ error: "Only advisors and coordinators can edit drafts" }); return; }
        const student = await User.findOne({ "student.studentId": pathParam(req.params, "studentId"), role: "Advising Student", isActive: true });
        const term = await AcademicTerm.findOne({ isActive: true });
        if (!student || !term) { res.status(404).json({ error: "Student or active term not found" }); return; }
        if (String(term._id) !== req.body?.termId) { res.status(409).json({ error: "The selected term is not the active slot-editing term" }); return; }
        const schedule = await transferCourseDraft(student, term);
        res.json(await presentStaffSchedule(schedule, student, term, req.user.role));
    } catch (error) { if (error instanceof DraftTransferError) res.status(409).json({ error: error.message }); else next(error); }
});

scheduleRouter.get(
    "/students/:studentId",
    requireAuth,
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const loaded = await loadStaffStudentSchedule(
                req.user!,
                pathParam(req.params, "studentId"),
            );
            if (!loaded.ok) {
                res.status(loaded.status).json({ error: loaded.error });
                return;
            }

            // A normal student's meetings come from their assigned group template,
            // the same way GET /me builds them, so the Coordinator sees what the student sees.
            if (loaded.student.role === "Normal Student") {
                await applyAssignedStandardSchedule(loaded.schedule, loaded.student, loaded.term);
                const assigned = await getAssignedStandardMeetings(loaded.student, loaded.term._id);
                if (assigned !== null) loaded.schedule.set("meetings", assigned);
            }

            res.json(
                await presentStaffSchedule(
                    loaded.schedule,
                    loaded.student,
                    loaded.term,
                    req.user!.role,
                ),
            );
        } catch (error) {
            next(error);
        }
    },
);

interface PopulatedCatalogueCourse {
    _id: { toString(): string };
    courseCode: string;
    courseName: string;
    creditHours: number;
    lectureHours?: number;
    tutorialHours?: number;
    labHours?: number;
    courseType: string;
    faculty: string;
    recommendedSemester: number;
    prerequisites?: string[];
}

function catalogueCourseOf(value: unknown): PopulatedCatalogueCourse | null {
    if (!value || typeof value !== "object" || !("courseCode" in value)) return null;
    return value as PopulatedCatalogueCourse;
}

function toRecommendationCourse(course: PopulatedCatalogueCourse): RecommendationCourse {
    return {
        id: course._id.toString(),
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
        lectureHours: course.lectureHours ?? 0,
        tutorialHours: course.tutorialHours ?? 0,
        labHours: course.labHours ?? 0,
        courseType: course.courseType,
        faculty: course.faculty,
        recommendedSemester: course.recommendedSemester,
        prerequisites: course.prerequisites ?? [],
    };
}

// An advisor or coordinator builds the first advising draft from the student's
// record. Offering times are copied as they are, including clashes.
scheduleRouter.post(
    "/students/:studentId",
    requireAuth,
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            if (viewer.role !== "Advisor" && viewer.role !== "Coordinator") {
                res.status(403).json({
                    error: "Only advisors and coordinators can create an advising schedule",
                });
                return;
            }

            const student = await User.findOne({
                "student.studentId": pathParam(req.params, "studentId"),
                isActive: true,
            });
            if (!student || !student.student || student.role !== "Advising Student") {
                res.status(404).json({ error: "Advising student not found" });
                return;
            }

            const term = await AcademicTerm.findOne({ isActive: true });
            if (!term) {
                res.status(404).json({ error: "No current academic term is configured" });
                return;
            }

            const existing = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });
            if (existing) {
                res.status(409).json({
                    error: "This student already has a schedule for the current term",
                });
                return;
            }

            const schedule = await StudentSchedule.create({
                studentId: student._id,
                termId: term._id,
                kind: "advising",
                status: "draft",
                blockingIssues: [],
                registeredCourses: [],
                requiredSessions: [],
                meetings: [],
                meetingsSourcedFromOfferings: true,
            });

            student.student.workflow.status = "Draft";
            student.student.workflow.updatedAt = new Date();
            student.student.workflow.termId = term._id;
            await student.save();

            res.status(201).json(await presentStaffSchedule(schedule, student, term, viewer.role));
        } catch (error) {
            next(error);
        }
    },
);

async function loadAdvisingCourseContext(
    studentId: UserDocument["_id"],
    termId: InstanceType<typeof AcademicTerm>["_id"],
) {
    const [records, offerings, courses] = await Promise.all([
        AcademicRecord.find({ student: studentId }).populate("course"),
        CourseOffering.find({ term: termId, isPublished: true })
            .populate("course")
            .populate("assignedInstructors", "fullName"),
        Course.find(),
    ]);

    const recommendationRecords: RecommendationRecord[] = [];
    for (const record of records) {
        const course = catalogueCourseOf(record.course);
        if (!course) continue;
        if (
            record.status !== "completed" &&
            record.status !== "current" &&
            record.status !== "failed" &&
            record.status !== "unattended"
        ) {
            continue;
        }
        recommendationRecords.push({ courseCode: course.courseCode, status: record.status });
    }

    const recommendationCourses = courses.map((course) =>
        toRecommendationCourse({
            _id: course._id,
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
            lectureHours: course.lectureHours,
            tutorialHours: course.tutorialHours,
            labHours: course.labHours,
            courseType: course.courseType,
            faculty: course.faculty,
            recommendedSemester: course.recommendedSemester,
            prerequisites: course.prerequisites,
        }),
    );
    const recommendationOfferings: RecommendationOffering[] = [];
    for (const offering of offerings) {
        const course = catalogueCourseOf(offering.course);
        if (!course) continue;
        recommendationOfferings.push({
            courseId: course._id.toString(),
            isPublished: offering.isPublished,
            slots: getAllOfferingSessions(offering).map((slot): RecommendationSlot => {
                const instructor = populatedInstructorName(offering.assignedInstructors?.[0]);

                return {
                    type: slot.type,
                    groupNumber: slot.groupNumber,
                    lectureGroupNumber: slot.lectureGroupNumber,
                    tutorialNumber: slot.tutorialNumber,
                    day: slot.day,
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                    room: slot.room,
                    ...(instructor ? { instructor } : {}),
                };
            }),
        });
    }

    return { recommendationRecords, recommendationCourses, recommendationOfferings };
}

function populatedInstructorName(value: unknown): string | undefined {
    if (
        value &&
        typeof value === "object" &&
        "fullName" in value &&
        typeof value.fullName === "string"
    ) {
        return value.fullName;
    }
    return undefined;
}

export async function syncAdvisingScheduleFromOfferings(
    schedule: StudentScheduleDocument,
    termId: InstanceType<typeof AcademicTerm>["_id"],
): Promise<void> {
    const context = await loadAdvisingCourseContext(schedule.studentId, termId);
    const courseByCode = new Map(
        context.recommendationCourses.map((course) => [course.courseCode, course]),
    );
    const offeringByCourse = new Map<string, RecommendationOffering>();
    for (const offering of context.recommendationOfferings) {
        if (offering.isPublished && !offeringByCourse.has(offering.courseId)) {
            offeringByCourse.set(offering.courseId, offering);
        }
    }

    const courseCodes = new Set([
        ...schedule.registeredCourses.map((course) => course.courseCode),
        ...schedule.requiredSessions.map((session) => session.courseCode),
    ]);
    const meetings: IScheduleMeeting[] = [];
    const warnings: string[] = [];

    for (const courseCode of courseCodes) {
        const course = courseByCode.get(courseCode);
        if (!course) {
            warnings.push(`${courseCode}: the course is missing from the catalogue.`);
            continue;
        }

        const offering = offeringByCourse.get(course.id);
        if (!offering) {
            warnings.push(`${courseCode}: no published offering is available for this term.`);
            continue;
        }

        const placement = meetingsForOffering(course, offering.slots);
        const selectedSlotCount = slotsForOneSection(offering.slots).length;
        if (placement.meetings.length < selectedSlotCount) {
            warnings.push(
                `${courseCode}: one or more offering slots have invalid day or time data and were omitted.`,
            );
        }

        meetings.push(...placement.meetings);

        for (const required of schedule.requiredSessions.filter(
            (session) =>
                session.courseCode === courseCode &&
                session.slotCount >
                    placement.meetings.filter(
                        (meeting) => meeting.sessionType === session.sessionType,
                    ).length,
        )) {
            const assigned = placement.meetings.filter(
                (meeting) => meeting.sessionType === required.sessionType,
            ).length;
            warnings.push(
                `${courseCode} ${required.sessionType}: the published offering has ${assigned} of ${required.slotCount} required slots.`,
            );
        }
    }

    schedule.meetings = meetings;
    schedule.meetingsSourcedFromOfferings = true;
    schedule.offeringDataWarnings = warnings;
    schedule.blockingIssues = computeBlockingIssues(schedule);
    await schedule.save();
}

// Courses the advisor can choose from. Failed and not-yet-taken cores are listed
// even when a prerequisite or an offering is missing, so the gap stays visible.
scheduleRouter.get(
    "/students/:studentId/recommendations",
    requireAuth,
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            if (viewer.role !== "Advisor" && viewer.role !== "Coordinator") {
                res.status(403).json({
                    error: "Only advisors and coordinators can view course recommendations",
                });
                return;
            }

            const student = await User.findOne({
                "student.studentId": pathParam(req.params, "studentId"),
                isActive: true,
            });
            if (!student || !student.student || student.role !== "Advising Student") {
                res.status(404).json({ error: "Advising student not found" });
                return;
            }

            const term = await AcademicTerm.findOne({ isActive: true });
            if (!term) {
                res.status(404).json({ error: "No current academic term is configured" });
                return;
            }

            const context = await loadAdvisingCourseContext(student._id, term._id);
            res.json({
                courses: listAdvisingCourseOptions({
                    major: student.student.major,
                    courses: context.recommendationCourses,
                    records: context.recommendationRecords,
                    offerings: context.recommendationOfferings,
                }),
            });
        } catch (error) {
            next(error);
        }
    },
);

// The advisor adds one catalogue course. A published offering supplies the
// times. Without one, the course is still added and each session stays
// unassigned. A missing prerequisite or a time clash is reported and does
// not reject the change.
scheduleRouter.post(
    "/students/:studentId/courses",
    requireAuth,
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            if (viewer.role !== "Advisor" && viewer.role !== "Coordinator") {
                res.status(403).json({
                    error: "Only advisors and coordinators can edit an advising draft",
                });
                return;
            }

            const courseCode =
                typeof req.body?.courseCode === "string" ? req.body.courseCode.trim() : "";
            if (!courseCode) {
                res.status(400).json({ error: "courseCode is required" });
                return;
            }

            const student = await User.findOne({
                "student.studentId": pathParam(req.params, "studentId"),
                isActive: true,
            });
            if (!student || !student.student || student.role !== "Advising Student") {
                res.status(404).json({ error: "Advising student not found" });
                return;
            }

            const term = await AcademicTerm.findOne({ isActive: true });
            if (!term) {
                res.status(404).json({ error: "No current academic term is configured" });
                return;
            }

            const schedule = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });
            if (!schedule || !staffCanEditDraft(viewer.role, student.role, schedule)) {
                res.status(404).json({ error: "No editable draft is available for this student" });
                return;
            }

            const context = await loadAdvisingCourseContext(student._id, term._id);
            const course = context.recommendationCourses.find(
                (item) => item.courseCode === courseCode,
            );
            if (!course || !courseMatchesStudentFaculty(course.faculty, student.student.major)) {
                res.status(400).json({
                    error: "This course is not in the catalogue for the student's faculty",
                });
                return;
            }

            if (schedule.registeredCourses.some((item) => item.courseCode === courseCode)) {
                res.status(409).json({ error: "That course is already on this draft" });
                return;
            }

            const offering = context.recommendationOfferings.find(
                (item) => item.courseId === course.id && item.isPublished,
            );
            const slice = placementForCourse(course, offering);

            schedule.registeredCourses.push(...slice.registeredCourses);
            schedule.requiredSessions.push(...slice.requiredSessions);
            schedule.meetings.push(...slice.meetings);
            persistValidation(schedule);
            await schedule.save();

            res.json(await presentStaffSchedule(schedule, student, term, viewer.role));
        } catch (error) {
            next(error);
        }
    },
);

async function loadOwnReviewSchedule(
    viewer: UserDocument,
    session?: mongoose.ClientSession,
): Promise<
    | {
          ok: true;
          term: InstanceType<typeof AcademicTerm>;
          schedule: StudentScheduleDocument;
      }
    | { ok: false; status: number; error: string }
> {
    if (viewer.role !== "Advising Student" || !viewer.student) {
        return {
            ok: false,
            status: 403,
            error: "Only advising students can review their schedule",
        };
    }

    const term = await AcademicTerm.findOne({ isActive: true }).session(session ?? null);
    if (!term) {
        return { ok: false, status: 404, error: "No current academic term is configured" };
    }

    const schedule = await StudentSchedule.findOne({
        studentId: viewer._id,
        termId: term._id,
    }).session(session ?? null);

    if (!schedule || schedule.kind !== "advising") {
        return { ok: false, status: 404, error: hiddenScheduleMessage(viewer.role) };
    }

    if (schedule.status === "processed") {
        return { ok: false, status: 409, error: "This schedule is already processed" };
    }

    if (!isCompletedDraft(schedule)) {
        return { ok: false, status: 409, error: "This schedule is not ready for review" };
    }

    // Req 48: the schedule stays Ready for Student Review until every slot-change
    // request on it has been answered or withdrawn.
    const pendingSlotChange = await SlotChangeRequest.exists({
        scheduleId: schedule._id,
        status: "pending",
    }).session(session ?? null);
    if (pendingSlotChange) {
        return {
            ok: false,
            status: 409,
            error: "Wait until your pending slot-change requests are resolved or withdraw them",
        };
    }

    return { ok: true, term, schedule };
}

async function transitionOwnSchedule(
    viewer: UserDocument,
    nextStatus: "processed" | "draft",
    comment?: string,
): Promise<{
    schedule: StudentScheduleDocument;
    student: UserDocument;
    term: InstanceType<typeof AcademicTerm>;
}> {
    const session = await mongoose.startSession();
    let result:
        | {
              schedule: StudentScheduleDocument;
              student: UserDocument;
              term: InstanceType<typeof AcademicTerm>;
          }
        | undefined;
    try {
        await session.withTransaction(async () => {
            const student = await User.findById(viewer._id).session(session);
            if (!student) throw new ScheduleTransitionRefusal(404, "Student not found");

            const loaded = await loadOwnReviewSchedule(student, session);
            if (!loaded.ok) {
                throw new ScheduleTransitionRefusal(loaded.status, loaded.error);
            }

            if (nextStatus === "processed") {
                const blocker = await findUnresolvedApprovalOrPaymentBlocker(
                    student,
                    session,
                );
                if (blocker) {
                    throw new ScheduleTransitionRefusal(409, blocker);
                }
            }

            const advisingSchedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: loaded.term._id,
            }).session(session);
            if (advisingSchedule && advisingSchedule.status !== "ready_for_review") {
                throw new ScheduleTransitionRefusal(
                    409,
                    "The advising schedule is no longer ready for student review",
                );
            }
          
            if (nextStatus === "processed" && advisingSchedule) {
                try {
                    await validateSelectedDraft(student, loaded.term, loaded.schedule);
                } catch (error) {
                    if (error instanceof DraftTransferError) {
                        throw new ScheduleTransitionRefusal(409, error.message);
                    }
                    throw error;
                }
            }

            if (nextStatus === "draft" && !comment) {
                throw new ScheduleTransitionRefusal(400, "A change request comment is required");
            }

            loaded.schedule.status = nextStatus;
            if (comment) {
                const createdAt = new Date();
                loaded.schedule.revisionComments.push({ body: comment, createdAt });
                if (advisingSchedule) {
                    advisingSchedule.revisionComments.push({ body: comment, createdAt });
                }
            }
            await loaded.schedule.save({ session });

            if (advisingSchedule) {
                advisingSchedule.status = nextStatus;
                await advisingSchedule.save({ session });
            }

            student.student!.workflow.status =
                nextStatus === "processed" ? "Processed" : "Change Request Pending";
            student.student!.workflow.updatedAt = new Date();
            await student.save({ session });

            result = { schedule: loaded.schedule, student, term: loaded.term };
        });
        return result!;
    } finally {
        await session.endSession();
    }
}

// The advising student accepts a completed draft, which makes it official.
scheduleRouter.post("/me/accept", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        const { term, schedule, student } = await transitionOwnSchedule(viewer, "processed");
        res.json(await presentSchedule(schedule, student, term, student.role));
    } catch (error) {
        if (error instanceof ScheduleTransitionRefusal) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        next(error);
    }
});

// The advising student sends the draft back with a comment. It becomes a
// hidden draft again so the advisor can edit it.
scheduleRouter.post(
    "/me/change-request",
    requireAuth,
    validate({ body: changeRequestBodySchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const { comment } = req.body as { comment: string };
            await transitionOwnSchedule(viewer, "draft", comment);

            res.json({
                message: "Your change request was sent to your advisor",
                status: "draft",
                comment,
            });
        } catch (error) {
            if (error instanceof ScheduleTransitionRefusal) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);

// Compatibility alias; all release validation and persistence live in the
// advising-schedule workflow.
scheduleRouter.patch(
    "/students/:studentId/ready-for-review",
    requireAuth,
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const released = await releaseAdvisingScheduleForReview(
                pathParam(req.params, "studentId"),
                viewer,
            );
            res.json(
                await presentStaffSchedule(
                    released.studentSchedule,
                    released.student,
                    released.term,
                    viewer.role,
                ),
            );
        } catch (error) {
            if (error instanceof AdvisingSlotError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        }
    },
);

scheduleRouter.patch(
    "/students/:studentId/meetings/:meetingIndex",
    requireAuth,
    validate({ params: meetingParamsSchema, body: updateMeetingBodySchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const loaded = await loadStaffStudentSchedule(
                viewer,
                pathParam(req.params, "studentId"),
            );
            if (!loaded.ok) {
                res.status(loaded.status).json({ error: loaded.error });
                return;
            }

            const { student, term, schedule } = loaded;
            if (!staffCanEditDraft(viewer.role, student.role, schedule)) {
                res.status(403).json({
                    error: "Only advisors and coordinators can edit an advising draft",
                });
                return;
            }

            const meetingIndex = Number(req.params.meetingIndex);
            const meeting = schedule.meetings[meetingIndex];
            if (!meeting) {
                res.status(404).json({ error: "That timeslot is not on this draft" });
                return;
            }

            const body = req.body as Pick<
                IScheduleMeeting,
                "day" | "startTime" | "endTime" | "location"
            >;
            meeting.day = body.day;
            meeting.startTime = body.startTime;
            meeting.endTime = body.endTime;
            meeting.location = body.location;
            persistValidation(schedule);
            await schedule.save();

            res.json(await presentStaffSchedule(schedule, student, term, viewer.role));
        } catch (error) {
            next(error);
        }
    },
);

scheduleRouter.post(
    "/students/:studentId/meetings",
    requireAuth,
    validate({ params: studentIdParamsSchema, body: addMeetingBodySchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const loaded = await loadStaffStudentSchedule(
                viewer,
                pathParam(req.params, "studentId"),
            );
            if (!loaded.ok) {
                res.status(loaded.status).json({ error: loaded.error });
                return;
            }

            const { student, term, schedule } = loaded;
            if (!staffCanEditDraft(viewer.role, student.role, schedule)) {
                res.status(403).json({
                    error: "Only advisors and coordinators can edit an advising draft",
                });
                return;
            }

            const body = req.body as {
                courseCode: string;
                sessionType: IScheduleMeeting["sessionType"];
                groupNumber?: number;
                day: IScheduleMeeting["day"];
                startTime: string;
                endTime: string;
                location: string;
            };

            const required = schedule.requiredSessions.find(
                (session) =>
                    session.courseCode === body.courseCode &&
                    session.sessionType === body.sessionType,
            );
            if (!required) {
                res.status(400).json({
                    error: "That session is not required on this draft",
                    issues: [
                        { path: "courseCode", message: "Session is not in the required list" },
                    ],
                });
                return;
            }

            schedule.meetings.push({
                courseCode: required.courseCode,
                courseName: required.courseName,
                sessionType: required.sessionType,
                groupNumber: body.groupNumber ?? 1,
                day: body.day,
                startTime: body.startTime,
                endTime: body.endTime,
                location: body.location,
            });
            persistValidation(schedule);
            await schedule.save();

            res.json(await presentStaffSchedule(schedule, student, term, viewer.role));
        } catch (error) {
            next(error);
        }
    },
);
