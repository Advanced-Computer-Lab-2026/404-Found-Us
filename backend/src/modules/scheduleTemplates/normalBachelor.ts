import { releaseStudentTopic } from "../bachelorTopics/topicService.js";
import { adjustAssignedSeatCounts } from "./templateSeats.js";
import mongoose, { type ClientSession } from "mongoose";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { User, type UserDocument } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StudentSchedule, type IScheduleMeeting } from "../schedules/StudentSchedule.js";
import { computeBlockingIssues } from "../schedules/scheduleAccess.js";
import { calculate } from "../advisors/Calculations.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";
import { priceLine, getStandardAllowance } from "../advising_requests/extraHours.helpers.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { PaymentError } from "../payments/payment.service.js";

export async function normalBachelorQuote(
    student: UserDocument,
    templateId: string,
    session?: ClientSession,
) {
    const template = await StandardSchedule.findById(templateId).session(session ?? null);
    const profile = student.student;
    if (student.role !== "Normal Student" || !profile)
        throw new PaymentError(409, "A normal student is required");
    if (
        !template?.isPublished ||
        template.major !== profile.major ||
        template.semester !== profile.currentSemester
    )
        throw new PaymentError(
            409,
            "Select a published template matching the student's major and semester",
        );
    const term = await AcademicTerm.findOne({
        _id: template.term,
        isActive: true,
        season: { $in: ["Winter", "Spring"] },
    }).session(session ?? null);
    if (!term)
        throw new PaymentError(409, "Bachelor projects require an active Winter or Spring term");
    const eligibility = await calculate(student._id, profile);
    if (!eligibility.bachelorProjectEligibility.eligible)
        throw new PaymentError(409, eligibility.bachelorProjectEligibility.reason);
    const offerings = await CourseOffering.find({
        _id: { $in: template.allocatedSlots.map((s) => s.offeringId) },
    }).session(session ?? null);
    const courses = await Course.find({ _id: { $in: offerings.map((o) => o.course) } }).session(
        session ?? null,
    );
    const projects = courses.filter(
        (c) => c.courseType === "project" && /bachelor/i.test(c.courseName),
    );
    if (projects.length !== 1)
        throw new PaymentError(409, "The template must contain exactly one bachelor project");
    const project = projects[0]!;
    const projectCatalog = await Course.find({ courseType: "project", courseName: /bachelor/i })
        .select("_id")
        .session(session ?? null);
    if (
        await AcademicRecord.exists({
            student: student._id,
            course: { $in: projectCatalog.map((c) => c._id) },
            status: { $in: ["completed", "current"] },
        }).session(session ?? null)
    )
        throw new PaymentError(
            409,
            "The student has already completed or is currently taking a bachelor project",
        );
    const accompanying = courses.filter((c) => String(c._id) !== String(project._id));
    try {
        validateBachelorCourses(accompanying, project.creditHours);
    } catch (error) {
        throw new PaymentError(409, (error as Error).message);
    }
    if (
        accompanying.length &&
        (profile.gpa === undefined ||
            !Number.isFinite(profile.gpa) ||
            profile.gpa >= 3.7 ||
            profile.academicStanding === "Probation")
    )
        throw new PaymentError(
            409,
            "A valid non-probation GPA is required for accompanying extra-hours courses",
        );
    const records = await AcademicRecord.find({ student: student._id }).session(session ?? null);
    const completed = await Course.find({
        _id: { $in: records.filter((r) => r.status === "completed").map((r) => r.course) },
    })
        .select("courseCode")
        .session(session ?? null);
    const codes = new Set(completed.map((c) => c.courseCode));
    for (const c of accompanying) {
        if (
            !c.prerequisites.every((code) => codes.has(code)) ||
            records.some(
                (r) =>
                    String(r.course) === String(c._id) &&
                    ["completed", "current"].includes(r.status),
            )
        )
            throw new PaymentError(409, `${c.courseCode} is not eligible for this student`);
    }
    const meetings: IScheduleMeeting[] = [];
    for (const allocation of template.allocatedSlots) {
        const offering = offerings.find((o) => String(o._id) === String(allocation.offeringId));
        const course = courses.find((c) => String(c._id) === String(offering?.course));
        const slot = offering?.slots.find((s) => String(s.id) === String(allocation.slotId));
        if (
            !offering?.isPublished ||
            !course ||
            !slot ||
            String(offering.term) !== String(term._id) ||
            course.offeringSeason !== term.season ||
            !offering.eligibleGroups.some(
                ([major, semester]) =>
                    major === profile.major && semester === profile.currentSemester,
            )
        )
            throw new PaymentError(
                409,
                "The template contains an unavailable or ineligible offering/slot",
            );
        const groupNumber = Number(/(\d+)\s*$/.exec(slot.groupNumber)?.[1]);
        if (!Number.isInteger(groupNumber) || groupNumber < 1)
            throw new PaymentError(409, "Invalid published slot group number");
        meetings.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: slot.type.toLowerCase() as IScheduleMeeting["sessionType"],
            groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
        });
    }
    const requiredSessions = courses.flatMap((c) =>
        (
            [
                ["lecture", c.lectureHours],
                ["tutorial", c.tutorialHours],
                ["lab", c.labHours],
            ] as const
        )
            .filter(([, hours]) => hours > 0)
            .map(([sessionType, hours]) => ({
                courseCode: c.courseCode,
                courseName: c.courseName,
                sessionType,
                slotCount: Math.ceil(hours / 2),
            })),
    );
    const registeredCourses = courses.map((c) => ({
        courseCode: c.courseCode,
        courseName: c.courseName,
        creditHours: c.creditHours,
    }));
    const proposed = new StudentSchedule({
        studentId: student._id,
        termId: term._id,
        kind: "standard",
        status: "processed",
        requiredSessions,
        registeredCourses,
        meetings,
    });
    const issues = computeBlockingIssues(proposed);
    if (issues.length) throw new PaymentError(409, issues.join("; "));
    const lines = accompanying.map((c) => {
        const isRepeated = records.some(
            (r) => String(r.course) === String(c._id) && r.status === "failed",
        );
        return {
            course: c._id,
            hours: c.creditHours,
            isRepeated,
            ...priceLine(c.creditHours, isRepeated),
        };
    });
    return {
        template,
        term,
        project,
        courses,
        accompanying,
        registeredCourses,
        requiredSessions,
        meetings,
        lines,
        totalHours: lines.reduce((s, c) => s + c.hours, 0),
        totalCost: lines.reduce((s, c) => s + c.subtotal, 0),
        totalAfterRequest: courses.reduce((s, c) => s + c.creditHours, 0),
        allowance: getStandardAllowance(profile.currentSemester),
    };
}
export async function applyNormalBachelor(
    student: UserDocument,
    quote: Awaited<ReturnType<typeof normalBachelorQuote>>,
    session: ClientSession,
) {
    const locked = await StandardSchedule.updateOne(
        { _id: quote.template._id, updatedAt: quote.template.updatedAt },
        { $inc: { __v: 1 } },
        { session, timestamps: false },
    );
    if (!locked.matchedCount)
        throw new PaymentError(
            409,
            "The bachelor template changed before assignment. Refresh and review it again.",
        );
    const currentStudent = await User.findById(student._id).session(session);
    const previousId = currentStudent?.student?.assignedScheduleId;
    if (!previousId?.equals(quote.template._id)) {
        if (previousId) {
            const previous = await StandardSchedule.findById(previousId).session(session);
            if (!previous) throw new PaymentError(409, "The student's current template no longer exists");
            await adjustAssignedSeatCounts(previous.allocatedSlots, -1, session);
        }
        await adjustAssignedSeatCounts(quote.template.allocatedSlots, 1, session);
    }
    await releaseStudentTopic(student._id, quote.term._id, session, String(quote.project._id));
    await User.updateOne(
        { _id: student._id },
        {
            $set: {
                "student.assignedScheduleId": quote.template._id,
                "student.workflow.status": "Schedule Assigned",
                "student.workflow.termId": quote.term._id,
                "student.workflow.updatedAt": new Date(),
            },
        },
        { session },
    );
    await StudentSchedule.findOneAndUpdate(
        { studentId: student._id, termId: quote.term._id },
        {
            $set: {
                kind: "standard",
                status: "processed",
                studyGroup: quote.template.studyGroup,
                registeredCourses: quote.registeredCourses,
                requiredSessions: quote.requiredSessions,
                meetings: quote.meetings,
                blockingIssues: [],
                meetingsSourcedFromOfferings: true,
            },
        },
        { session, upsert: true, runValidators: true },
    );
}
export async function validateNormalBachelorRequest(
    request: InstanceType<typeof ExtraHoursRequest>,
    session?: ClientSession,
) {
    const student = await User.findById(request.student).session(session ?? null);
    if (!student) throw new PaymentError(404, "Student not found");
    const quote = await normalBachelorQuote(
        student,
        String(request.normalScheduleTemplate),
        session,
    );
    if (
        String(quote.term._id) !== String(request.term) ||
        quote.template.updatedAt?.getTime() !== request.normalScheduleTemplateVersion?.getTime() ||
        quote.totalHours !== request.totalHours ||
        quote.totalCost !== request.totalCost ||
        quote.totalAfterRequest !== request.eligibilityChecks?.totalAfterRequest ||
        quote.lines.length !== request.courses.length ||
        quote.lines.some(
            (line) =>
                !request.courses.some(
                    (c) =>
                        String(c.course) === String(line.course) &&
                        c.hours === line.hours &&
                        c.subtotal === line.subtotal &&
                        c.pricePerHour === line.pricePerHour &&
                        c.isRepeated === line.isRepeated,
                ),
        )
    )
        throw new PaymentError(
            409,
            "The bachelor template or approved pricing changed. Cancel this request and submit a fresh one.",
        );
    return { student, quote };
}
export async function requestNormalBachelor(
    student: UserDocument,
    templateId: string,
    coordinatorId: mongoose.Types.ObjectId,
) {
    return mongoose.connection.transaction(async (session) => {
        const quote = await normalBachelorQuote(student, templateId, session);
        if (
            await ExtraHoursRequest.exists({
                student: student._id,
                term: quote.term._id,
                status: { $in: ["Pending", "Approved"] },
            }).session(session)
        )
            throw new PaymentError(
                409,
                "Resolve the existing extra-hours request before assigning another bachelor schedule",
            );
        // Serialize competing assignments for this student.
        await User.updateOne(
            { _id: student._id },
            { $set: { "student.workflow.updatedAt": new Date() } },
            { session },
        );
        if (!quote.lines.length) {
            await applyNormalBachelor(student, quote, session);
            return {
                message:
                    "Bachelor project assigned to the normal student's standard schedule. No accompanying course charges are due.",
            };
        }
        const [request] = await ExtraHoursRequest.create(
            [
                {
                    student: student._id,
                    advisor: coordinatorId,
                    term: quote.term._id,
                    purpose: "Bachelor Accompanying Courses",
                    normalScheduleTemplate: quote.template._id,
                    normalScheduleTemplateVersion: quote.template.updatedAt,
                    courses: quote.lines,
                    totalHours: quote.totalHours,
                    totalCost: quote.totalCost,
                    eligibilityChecks: {
                        allowance: quote.allowance,
                        totalAfterRequest: quote.totalAfterRequest,
                        graduatingWithinYear: false,
                        passed: true,
                    },
                    status: "Pending",
                },
            ],
            { session },
        );
        return {
            message:
                "Accompanying-course request submitted. The standard schedule will be assigned after approval and successful payment or confirmed deferral.",
            request,
        };
    });
}
