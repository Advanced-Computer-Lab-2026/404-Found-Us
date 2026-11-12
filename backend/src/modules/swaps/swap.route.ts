
import { Router } from "express";
import type { Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { Notification } from "../notifications/Notification.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { User, type UserDocument } from "../users/User.js";
import { ScheduleSwapRequest, type ScheduleSwapRequestDocument } from "./ScheduleSwapRequest.js";
import {
    isExactCourseSetMatch,
    normaliseCourseCodes,
    presentEligibleGroup,
    type EligibleGroup,
} from "./swapEligibility.js";
import { loadStandardGroups } from "./swapQueries.js";

export const swapRouter = Router();

function presentSwapRequest(
    request: Pick<
        ScheduleSwapRequestDocument,
        "_id" | "status" | "fromGroup" | "toGroup" | "courseCodes" | "createdAt"
    >,
) {
    return {
        id: request._id,
        status: request.status,
        fromGroup: request.fromGroup,
        toGroup: request.toGroup,
        courseCodes: request.courseCodes,
        createdAt: request.createdAt,
    };
}

interface StudentGroupResolution {
    termId: Types.ObjectId;
    currentStudyGroup: string | null;
    studentCourseCodes: string[];
    groups: EligibleGroup[];
}

async function resolveStudentSwapContext(
    viewer: UserDocument,
): Promise<StudentGroupResolution | null> {
    const assignedTemplate = viewer.student?.assignedScheduleId
        ? await StandardSchedule.findById(viewer.student.assignedScheduleId)
        : null;

    const activeTerm = await AcademicTerm.findOne({ isActive: true });
    const schedule =
        (activeTerm
            ? await StudentSchedule.findOne({
                  studentId: viewer._id,
                  termId: activeTerm._id,
                  kind: "standard",
                  status: "processed",
              })
            : null) ??
        (await StudentSchedule.findOne({
            studentId: viewer._id,
            kind: "standard",
            status: "processed",
        }));

    if (!assignedTemplate && !schedule) {
        return null;
    }

    const termId = assignedTemplate?.term ?? schedule!.termId;
    const candidates = await loadStandardGroups(termId);

    // Resolve the student's own whole-group schedule from StandardSchedule in the DB first
    const ownGroup = assignedTemplate
        ? candidates.find((g) => g.id === assignedTemplate._id.toString())
        : schedule?.studyGroup
          ? (candidates.find(
                (g) =>
                    g.studyGroup === schedule.studyGroup &&
                    g.major === viewer.student?.major &&
                    g.semester === viewer.student?.currentSemester,
            ) ?? candidates.find((g) => g.studyGroup === schedule.studyGroup))
          : undefined;

    const currentStudyGroup =
        assignedTemplate?.studyGroup ?? ownGroup?.studyGroup ?? schedule?.studyGroup ?? null;

    const studentCourseCodes =
        ownGroup && ownGroup.courseCodes.length > 0
            ? ownGroup.courseCodes
            : schedule
              ? normaliseCourseCodes(
                    registeredCourses(schedule).map((course) => course.courseCode),
                )
              : [];

    if (studentCourseCodes.length === 0) {
        return { termId, currentStudyGroup, studentCourseCodes, groups: [] };
    }

    const groups = candidates
        .filter((group) => {
            if (!group.isComplete) return false;
            if (ownGroup && group.id === ownGroup.id) return false;
            if (currentStudyGroup && group.studyGroup === currentStudyGroup) return false;
            return isExactCourseSetMatch(studentCourseCodes, group.courseCodes);
        })
        .map(presentEligibleGroup);

    return { termId, currentStudyGroup, studentCourseCodes, groups };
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

        const context = await resolveStudentSwapContext(viewer);

        if (!context) {
            res.status(404).json({
                error: "You need a processed schedule before you can swap groups",
            });
            return;
        }

        const { termId, currentStudyGroup, studentCourseCodes, groups } = context;
        const [term, activeTerm] = await Promise.all([
            AcademicTerm.findById(termId),
            AcademicTerm.findOne({ isActive: true }),
        ]);
        const effectiveSwapDeadline = term?.swapDeadline ?? activeTerm?.swapDeadline ?? null;
        const swapDeadlinePassed = Boolean(
            effectiveSwapDeadline && !isBeforeDeadline(effectiveSwapDeadline),
        );
        const pending = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId,
            status: "pending",
        });

        const payload = {
            term: term
                ? {
                      id: term._id,
                      name: term.name,
                      academicYear: term.academicYear,
                      season: term.season,
                      swapDeadline: effectiveSwapDeadline,
                  }
                : null,
            swapDeadline: effectiveSwapDeadline,
            swapDeadlinePassed,
            currentStudyGroup,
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
                    ? "No standard group this term is registered for exactly your set of courses."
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

        const context = await resolveStudentSwapContext(viewer);
        if (!context) {
            res.status(404).json({
                error: "You need a processed schedule before you can swap groups",
            });
            return;
        }

        const { termId, currentStudyGroup, studentCourseCodes, groups } = context;

        const [term, activeTerm] = await Promise.all([
            AcademicTerm.findById(termId),
            AcademicTerm.findOne({ isActive: true }),
        ]);
        const effectiveSwapDeadline = term?.swapDeadline ?? activeTerm?.swapDeadline ?? null;
        if (effectiveSwapDeadline && !isBeforeDeadline(effectiveSwapDeadline)) {
            res.status(403).json({
                error: "The schedule swap deadline has passed for normal students",
            });
            return;
        }

        const destination = groups.find((group) => group.studyGroup === studyGroup);
        if (!destination) {
            res.status(400).json({
                error: "That group is not an exact match for your registered courses",
            });
            return;
        }

        let request = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId,
            status: "pending",
        });
        const created = !request;
        if (!request) {
            request = new ScheduleSwapRequest({
                studentId: viewer._id,
                termId,
                fromGroup: currentStudyGroup ?? "",
                toGroup: destination.studyGroup,
                courseCodes: studentCourseCodes,
                status: "pending",
            });
        } else {
            request.fromGroup = currentStudyGroup ?? "";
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
