import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { Notification } from "../notifications/Notification.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import { StudentSchedule, type StudentScheduleDocument } from "../schedules/StudentSchedule.js";
import { User, type UserDocument } from "../users/User.js";
import { ScheduleSwapRequest, type ScheduleSwapRequestDocument } from "./ScheduleSwapRequest.js";
import {
    groupCoversRegisteredCourses,
    normaliseCourseCodes,
    presentEligibleGroup,
    type EligibleGroup,
} from "./swapEligibility.js";
import { loadStandardGroups } from "./swapQueries.js";

export const swapRouter = Router();

function presentSwapRequest(request: ScheduleSwapRequestDocument) {
    return {
        id: request._id,
        status: request.status,
        fromGroup: request.fromGroup,
        toGroup: request.toGroup,
        courseCodes: request.courseCodes,
        createdAt: request.createdAt,
    };
}

async function eligibleDestinations(
    schedule: StudentScheduleDocument,
): Promise<{ studentCourseCodes: string[]; groups: EligibleGroup[] }> {
    const studentCourseCodes = normaliseCourseCodes(
        registeredCourses(schedule).map((course) => course.courseCode),
    );
    if (studentCourseCodes.length === 0) return { studentCourseCodes, groups: [] };

    const candidates = await loadStandardGroups(schedule.termId);
    const groups = candidates
        .filter((group) => {
            if (!group.isComplete) return false;
            if (schedule.studyGroup && group.studyGroup === schedule.studyGroup) return false;
            return groupCoversRegisteredCourses(studentCourseCodes, group.courseCodes);
        })
        .map(presentEligibleGroup);

    return { studentCourseCodes, groups };
}

async function notifySwapStaff(
    student: UserDocument,
    request: ScheduleSwapRequestDocument,
): Promise<void> {
    const staff = await User.find({
        role: { $in: ["Advisor", "Coordinator"] },
        isActive: true,
    });
    if (staff.length === 0) return;

    const studentId = student.student?.studentId ?? "unknown";
    const body = `${student.fullName} (${studentId}) asked to move from group ${request.fromGroup} to group ${request.toGroup}.`;

    await Notification.insertMany(
        staff.map((member) => ({
            userId: member._id,
            type: "REQUEST" as const,
            title: "Whole-schedule swap request",
            body,
            link: { kind: "swap-request", id: request._id.toString() },
            dedupeKey: `swap-request:${request._id.toString()}:${request.toGroup}:${member._id.toString()}`,
        })),
    );
}

/**
 * GET /api/swaps/whole-schedule/groups
 *
 * Destination groups a normal student could move their whole schedule into.
 * A group qualifies only when all of these hold:
 *   1. it belongs to the exact term the student is enrolled in,
 *   2. it is an active standard group with a complete, published timetable,
 *   3. its course-code set exactly equals the student's registered set,
 *   4. it is not the group the student already sits with.
 */
swapRouter.get("/whole-schedule/groups", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;

        // Whole-schedule swaps move a student between shared standard groups,
        // which only normal students follow; advising schedules are bespoke.
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can request a whole-schedule swap",
            });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: viewer._id,
            kind: "standard",
            status: "processed",
        });

        if (!schedule) {
            res.status(404).json({
                error: "You need a processed schedule before you can swap groups",
            });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        const { studentCourseCodes, groups } = await eligibleDestinations(schedule);
        const pending = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId: schedule.termId,
            status: "pending",
        });

        const payload = {
            term: term
                ? {
                      id: term._id,
                      name: term.name,
                      academicYear: term.academicYear,
                      season: term.season,
                  }
                : null,
            currentStudyGroup: schedule.studyGroup ?? null,
            registeredCourseCodes: studentCourseCodes,
            pendingRequest: pending ? presentSwapRequest(pending) : null,
        };

        if (studentCourseCodes.length === 0) {
            res.json({
                ...payload,
                groups: [],
                emptyReason: "We could not find any registered courses on your schedule.",
            });
            return;
        }

        res.json({
            ...payload,
            groups,
            emptyReason:
                groups.length === 0
                    ? "No published standard group this term includes every course you are registered for."
                    : null,
        });
    } catch (error) {
        next(error);
    }
});

// The student picks one eligible group. The request is sent to every advisor
// and coordinator. Picking a different group updates the open request.
swapRouter.post("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can request a whole-schedule swap",
            });
            return;
        }

        const studyGroup = typeof req.body?.studyGroup === "string" ? req.body.studyGroup.trim() : "";
        if (!studyGroup) {
            res.status(400).json({ error: "studyGroup is required" });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: viewer._id,
            kind: "standard",
            status: "processed",
        });
        if (!schedule) {
            res.status(404).json({
                error: "You need a processed schedule before you can swap groups",
            });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        if (term?.swapDeadline && !isBeforeDeadline(term.swapDeadline)) {
            res.status(403).json({
                error: "The schedule swap deadline has passed for normal students",
            });
            return;
        }

        const { studentCourseCodes, groups } = await eligibleDestinations(schedule);
        const destination = groups.find((group) => group.studyGroup === studyGroup);
        if (!destination) {
            res.status(400).json({
                error: "That group does not include every course you are registered for",
            });
            return;
        }

        let request = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId: schedule.termId,
            status: "pending",
        });
        const created = !request;
        if (!request) {
            request = new ScheduleSwapRequest({
                studentId: viewer._id,
                termId: schedule.termId,
                fromGroup: schedule.studyGroup ?? "",
                toGroup: destination.studyGroup,
                courseCodes: studentCourseCodes,
                status: "pending",
            });
        } else {
            request.fromGroup = schedule.studyGroup ?? "";
            request.toGroup = destination.studyGroup;
            request.courseCodes = studentCourseCodes;
        }
        await request.save();

        viewer.student.workflow.status = "Swap Request Open";
        viewer.student.workflow.updatedAt = new Date();
        const pendingTypes = new Set(viewer.student.workflow.pendingRequestTypes ?? []);
        pendingTypes.add("Whole-schedule Swap");
        viewer.student.workflow.pendingRequestTypes = [...pendingTypes];
        await viewer.save();

        await notifySwapStaff(viewer, request);

        res.status(created ? 201 : 200).json({ request: presentSwapRequest(request) });
    } catch (error) {
        next(error);
    }
});

// Advisors and coordinators review the open whole-schedule swap requests.
swapRouter.get("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advisor" && viewer.role !== "Coordinator") {
            res.status(403).json({
                error: "Only advisors and coordinators can review swap requests",
            });
            return;
        }

        const requests = await ScheduleSwapRequest.find({ status: "pending" })
            .sort({ createdAt: -1 })
            .populate<{ studentId: UserDocument | null }>("studentId");

        res.json({
            requests: requests.map((request) => {
                const student = request.studentId;
                return {
                    ...presentSwapRequest(request),
                    student: student
                        ? {
                              fullName: student.fullName,
                              email: student.email,
                              studentId: student.student?.studentId ?? null,
                          }
                        : null,
                };
            }),
        });
    } catch (error) {
        next(error);
    }
});
