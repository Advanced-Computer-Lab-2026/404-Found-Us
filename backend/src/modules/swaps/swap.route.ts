import { Router } from "express";
import mongoose, { type Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { Notification } from "../notifications/Notification.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import { StudentSchedule, type StudentScheduleDocument } from "../schedules/StudentSchedule.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { User, type UserDocument } from "../users/User.js";
import { ScheduleSwapRequest, type ScheduleSwapRequestDocument } from "./ScheduleSwapRequest.js";
import {
    canCompleteSwap,
    isExactCourseSetMatch,
    normaliseCourseCodes,
    presentEligibleGroup,
    type EligibleGroup,
} from "./swapEligibility.js";
import { loadStandardGroups, resolveSwapSchedule } from "./swapQueries.js";

export const swapRouter = Router();

function presentSwapRequest(request: ScheduleSwapRequestDocument) {
    const desiredGroups = Array.isArray(request.desiredGroups) ? request.desiredGroups : [];

    return {
        id: request._id,
        status: request.status,
        fromGroup: request.fromGroup,
        desiredGroups,
        toGroup: desiredGroups[0] ?? "",
        courseCodes: request.courseCodes,
        createdAt: request.createdAt,
    };
}

type PopulatedSwapRequest = ScheduleSwapRequestDocument & {
    studentId: UserDocument | Types.ObjectId | null;
};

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

// Req 122: the Coordinator follows normal-student swaps. Advisors work only with
// advising students (Req 50 onward), so they are not told about swaps.
async function notifySwapStaff(
    student: UserDocument,
    request: ScheduleSwapRequestDocument,
): Promise<void> {
    const staff = await User.find({
        role: "Coordinator",
        isActive: true,
    });
    if (staff.length === 0) return;

    const studentId = student.student?.studentId ?? "unknown";
    const targets =
        Array.isArray(request.desiredGroups) && request.desiredGroups.length > 0
            ? request.desiredGroups.join(", ")
            : "unknown group";
    const body = `${student.fullName} (${studentId}) asked to move from group ${request.fromGroup} to group ${targets}.`;

    await Notification.insertMany(
        staff.map((member) => ({
            userId: member._id,
            type: "REQUEST" as const,
            title: "Whole-schedule swap request",
            body,
            link: { kind: "swap-request", id: request._id.toString() },
            dedupeKey: `swap-request:${request._id.toString()}:${member._id.toString()}`,
        })),
    );
}

/**
 * Req 117: the students who could complete a swap that has just opened are told so.
 * They are chosen by the rule behind the "open requests" page (canCompleteSwap), so
 * what they are told matches what that page lists. The page hides who asked, so the
 * notification names a group, not a person. One notification per request and
 * student: editing a request later never repeats it.
 */
async function notifyEligibleStudents(
    requester: UserDocument,
    request: ScheduleSwapRequestDocument,
): Promise<void> {
    const savedSchedule = await StudentSchedule.findOne({
        studentId: requester._id,
        termId: request.termId,
        kind: "standard",
        status: "processed",
    });
    if (!savedSchedule) return;
    const requesterSchedule = resolveSwapSchedule(
        requester,
        savedSchedule,
        await loadStandardGroups(request.termId),
    );
    if (!requesterSchedule) return;

    // Only a student with a processed schedule in this term can complete a swap.
    const processed = await StudentSchedule.find({
        termId: request.termId,
        kind: "standard",
        status: "processed",
        studentId: { $ne: requester._id },
    }).select("studentId");
    const candidates = await User.find({
        _id: { $in: processed.map((schedule) => schedule.studentId) },
        role: "Normal Student",
        isActive: true,
    });

    const desiredGroups = Array.isArray(request.desiredGroups) ? request.desiredGroups : [];
    for (const candidate of candidates) {
        const context = await resolveStudentSwapContext(candidate);
        if (!context || !context.termId.equals(request.termId)) continue;
        if (
            !canCompleteSwap({
                viewerGroup: context.currentStudyGroup,
                viewerCourseCodes: context.studentCourseCodes,
                requesterGroup: requesterSchedule.studyGroup,
                requesterCourseCodes: requesterSchedule.courseCodes,
                desiredGroups,
            })
        ) {
            continue;
        }

        const dedupeKey = `swap-open:${request._id.toString()}:${candidate._id.toString()}`;
        await Notification.updateOne(
            { dedupeKey },
            {
                $setOnInsert: {
                    userId: candidate._id,
                    type: "SCHEDULE",
                    title: "Group swap opened",
                    body: `A student in group ${requesterSchedule.studyGroup} wants to swap into your group (group ${context.currentStudyGroup}). You can complete it from the open swap requests.`,
                    link: { kind: "swap-request", id: request._id.toString() },
                    dedupeKey,
                },
            },
            { upsert: true },
        );
    }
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
            status: "open",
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

// Req 35: The student picks one or more desired eligible groups. The request is sent
// to every advisor and coordinator. Picking different groups updates the open request,
// ensuring only ONE active swap request exists per student in that term.
swapRouter.post("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can request a whole-schedule swap",
            });
            return;
        }

        // Parse desired groups from either desiredGroups (array/string) or studyGroup (legacy single string)
        let requestedGroups: string[] = [];
        if (Array.isArray(req.body?.desiredGroups)) {
            requestedGroups = req.body.desiredGroups
                .filter((g: unknown): g is string => typeof g === "string")
                .map((g: string) => g.trim())
                .filter(Boolean);
        } else if (typeof req.body?.desiredGroups === "string" && req.body.desiredGroups.trim()) {
            requestedGroups = [req.body.desiredGroups.trim()];
        } else if (typeof req.body?.studyGroup === "string" && req.body.studyGroup.trim()) {
            requestedGroups = [req.body.studyGroup.trim()];
        }

        // Deduplicate desired groups
        requestedGroups = [...new Set(requestedGroups)];

        if (requestedGroups.length === 0) {
            res.status(400).json({ error: "At least one desired group number is required" });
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

        // Validate that EVERY desired group is eligible (Req 34 logic: exact course match, published, active, not current)
        const eligibleGroupNames = new Set(groups.map((g) => g.studyGroup));
        for (const desiredGroup of requestedGroups) {
            if (!eligibleGroupNames.has(desiredGroup)) {
                res.status(400).json({
                    error: `Group "${desiredGroup}" is not an exact match for your registered courses or is not eligible`,
                });
                return;
            }
        }

        let request = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId,
            status: "open",
        });
        const created = !request;
        if (!request) {
            request = new ScheduleSwapRequest({
                studentId: viewer._id,
                termId,
                fromGroup: currentStudyGroup ?? "",
                desiredGroups: requestedGroups,
                courseCodes: studentCourseCodes,
                status: "open",
            });
        } else {
            request.fromGroup = currentStudyGroup ?? "";
            request.desiredGroups = requestedGroups;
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
        try {
            await notifyEligibleStudents(viewer, request);
        } catch (error) {
            // The request is saved; a notification failure must not undo it.
            console.error("[notifications] Could not notify students of an open swap", error);
        }

        res.status(created ? 201 : 200).json({ request: presentSwapRequest(request) });
    } catch (error) {
        next(error);
    }
});

// Req 122: the Coordinator sees the open whole-schedule swap requests. Swaps are
// completed between students (Req 37); Advisors have no part in them.
swapRouter.get("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Coordinator") {
            res.status(403).json({
                error: "Only coordinators can view swap requests",
            });
            return;
        }

        // ?scope=all lists every request (the swap requests page); without it only the open
        // ones, which the pending-work dashboard counts.
        const all = req.query.scope === "all";
        const requests = (await ScheduleSwapRequest.find(all ? {} : { status: "open" })
            .sort({ createdAt: -1 })
            .populate<{ termId: InstanceType<typeof AcademicTerm> | null }>("termId")
            .populate<{ completedBy: UserDocument | null }>("completedBy")
            .populate<{ studentId: UserDocument | null }>("studentId")) as unknown as (PopulatedSwapRequest & {
            termId: InstanceType<typeof AcademicTerm> | null;
            completedBy: UserDocument | null;
        })[];

        res.json({
            requests: requests.map((request) => {
                const student = "fullName" in Object(request.studentId)
                    ? (request.studentId as UserDocument)
                    : null;
                // The same labels students see (Req 38). An open request past the term's
                // swap deadline can no longer be completed, so it is Expired.
                const term = request.termId;
                const deadlinePassed = Boolean(
                    term?.swapDeadline && !isBeforeDeadline(term.swapDeadline),
                );
                let status: "Open" | "Completed" | "Withdrawn" | "Expired" = "Open";
                if (request.status === "completed") status = "Completed";
                else if (request.status === "withdrawn" || request.status === "rejected")
                    status = "Withdrawn";
                else if (request.status === "expired" || (request.status === "open" && deadlinePassed))
                    status = "Expired";
                const completer =
                    request.completedBy && "fullName" in Object(request.completedBy)
                        ? request.completedBy
                        : null;
                return {
                    ...presentSwapRequest(request),
                    status,
                    completedAt: request.completedAt ?? null,
                    completedBy: completer
                        ? {
                              fullName: completer.fullName,
                              studentId: completer.student?.studentId ?? null,
                          }
                        : null,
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

/**
 * Req 122: a Coordinator sees one normal student's whole-schedule swaps in any
 * status, whether the student asked for the swap or completed another student's request.
 */
swapRouter.get("/whole-schedule/students/:studentId/requests", requireAuth, async (req, res, next) => {
    try {
        if (req.user!.role !== "Coordinator") {
            res.status(403).json({ error: "Only coordinators can view a student's swap details" });
            return;
        }
        const student = await User.findOne({
            role: "Normal Student",
            "student.studentId": String(req.params.studentId),
        });
        if (!student) {
            res.status(404).json({ error: "Normal student not found" });
            return;
        }

        const requests = await ScheduleSwapRequest.find({
            $or: [{ studentId: student._id }, { completedBy: student._id }],
        })
            .sort({ createdAt: -1 })
            .populate<{ termId: InstanceType<typeof AcademicTerm> | null }>("termId")
            .populate<{ studentId: UserDocument | null }>("studentId")
            .populate<{ completedBy: UserDocument | null }>("completedBy");

        res.json({
            requests: requests.map((request) => {
                const term = request.termId;
                const deadlinePassed = Boolean(term?.swapDeadline && !isBeforeDeadline(term.swapDeadline));
                // Same labels as /whole-schedule/my-requests.
                let status: "Open" | "Completed" | "Withdrawn" | "Expired" = "Open";
                if (request.status === "completed") status = "Completed";
                else if (request.status === "withdrawn" || request.status === "rejected") status = "Withdrawn";
                else if (request.status === "expired" || (request.status === "open" && deadlinePassed)) {
                    status = "Expired";
                }

                const asked = request.studentId?._id.equals(student._id) ?? false;
                const other = asked ? request.completedBy : request.studentId;
                return {
                    id: request._id,
                    status,
                    role: asked ? "Requested the swap" : "Completed another student's request",
                    term: term?.name ?? null,
                    fromGroup: request.fromGroup,
                    desiredGroups: Array.isArray(request.desiredGroups) ? request.desiredGroups : [],
                    courseCodes: request.courseCodes,
                    otherStudent: other
                        ? { fullName: other.fullName, studentId: other.student?.studentId ?? null }
                        : null,
                    createdAt: request.createdAt,
                    completedAt: request.completedAt ?? null,
                    withdrawnAt: request.withdrawnAt ?? null,
                };
            }),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * Req 36: View open whole-schedule swap requests that the authenticated Normal Student is eligible to complete.
 *
 * A request is visible to the viewer only when:
 * 1. The viewer's current group is one of the requester's desired groups.
 * 2. Both students have exactly the same registered course-code set.
 * 3. Both students belong to the same academic term.
 * 4. Both students have processed schedules.
 *
 * Privacy requirements:
 * - Never reveal the requester's identity (name, email, student ID, etc.).
 * - Do not return the viewer's own request.
 * - Do not return requests that are not Open (status !== "open").
 */
swapRouter.get("/whole-schedule/open-requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can view eligible swap requests",
            });
            return;
        }

        const context = await resolveStudentSwapContext(viewer);
        if (!context) {
            res.status(404).json({
                error: "You need a processed schedule before you can view swap requests",
            });
            return;
        }

        const { termId, currentStudyGroup, studentCourseCodes } = context;

        if (!currentStudyGroup) {
            res.json({ requests: [] });
            return;
        }

        // Find candidate open (pending) swap requests in the same term, excluding viewer's own
        const candidateRequests = await ScheduleSwapRequest.find({
            termId,
            status: "open",
            studentId: { $ne: viewer._id },
            desiredGroups: currentStudyGroup,
        }).sort({ createdAt: -1 });

        if (candidateRequests.length === 0) {
            res.json({ requests: [] });
            return;
        }

        // Fetch requester processed schedules to verify condition 4 and condition 2
        const requesterStudentIds = candidateRequests.map((r) => r.studentId);
        const requesterSchedules = await StudentSchedule.find({
            studentId: { $in: requesterStudentIds },
            termId,
            kind: "standard",
            status: "processed",
        });
        const schedulesByStudentId = new Map<string, (typeof requesterSchedules)[0]>();
        for (const s of requesterSchedules) {
            schedulesByStudentId.set(s.studentId.toString(), s);
        }

        const [requesters, standardGroups] = await Promise.all([
            User.find({ _id: { $in: requesterStudentIds }, role: "Normal Student" }),
            loadStandardGroups(termId),
        ]);
        const requestersById = new Map(requesters.map((user) => [user._id.toString(), user]));

        const eligibleRequests = [];

        for (const request of candidateRequests) {
            const requester = requestersById.get(request.studentId.toString());
            const savedSchedule = schedulesByStudentId.get(request.studentId.toString());
            // Condition 4: requester must have a processed schedule
            const requesterSchedule =
                requester && savedSchedule
                    ? resolveSwapSchedule(requester, savedSchedule, standardGroups)
                    : null;
            if (!requesterSchedule) {
                continue;
            }

            // Conditions 1 and 2, and "not already moved into the viewer's group": the
            // same rule that decides who is notified when a swap opens (Req 117).
            const desiredGroups = Array.isArray(request.desiredGroups) ? request.desiredGroups : [];
            if (
                !canCompleteSwap({
                    viewerGroup: currentStudyGroup,
                    viewerCourseCodes: studentCourseCodes,
                    requesterGroup: requesterSchedule.studyGroup,
                    requesterCourseCodes: requesterSchedule.courseCodes,
                    desiredGroups,
                })
            ) {
                continue;
            }

            // The requester's complete schedule, without any private user field.
            eligibleRequests.push({
                id: request._id,
                currentGroup: requesterSchedule.studyGroup,
                desiredGroups,
                schedule: { meetings: requesterSchedule.meetings },
                createdAt: request.createdAt,
            });
        }

        res.json({ requests: eligibleRequests });
    } catch (error) {
        next(error);
    }
});

/**
 * Req 37: Complete an eligible open whole-schedule swap request and exchange groups and meetings.
 *
 * Preconditions immediately before completion:
 * 1. The swap deadline has not passed.
 * 2. The request is in "open" status.
 * 3. The viewer's current group is in the requester's desired groups.
 * 4. Exact registered subject/course match between both students.
 * 5. Matching academic term.
 * 6. Both students have processed standard schedules.
 *
 * Atomicity and Concurrency:
 * - Uses a MongoDB transaction session.
 * - Concurrently protects against race conditions via conditional update:
 *   ScheduleSwapRequest.findOneAndUpdate({ _id: requestId, status: "open" }, { status: "completed", ... }, { session })
 *   ensuring only the first concurrent valid completion can succeed.
 * - Exchanges group numbers, assignedScheduleIds, and every meeting (lecture, tutorial, lab).
 * - Leaves registeredCourses and creditHours intact.
 */
swapRouter.post("/whole-schedule/requests/:requestId/complete", requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can complete a schedule swap",
            });
            return;
        }

        const requestId = Array.isArray(req.params.requestId)
            ? req.params.requestId[0]
            : req.params.requestId;
        if (!requestId || !mongoose.Types.ObjectId.isValid(requestId)) {
            res.status(400).json({ error: "Invalid swap request ID" });
            return;
        }

        let completedResult: unknown = null;

        await session.withTransaction(async () => {
            // 1. Fetch the request inside the transaction with conditional lock on "open" status
            const swapRequest = await ScheduleSwapRequest.findOne({
                _id: requestId,
                status: "open",
            }).session(session);

            if (!swapRequest) {
                const existing = await ScheduleSwapRequest.findById(requestId).session(session);
                if (!existing) {
                    throw { status: 404, message: "Swap request not found" };
                }
                throw {
                    status: 409,
                    message: "This swap request is no longer open or has already been completed",
                };
            }

            // Cannot complete own swap request
            if (swapRequest.studentId.toString() === viewer._id.toString()) {
                throw { status: 400, message: "You cannot complete your own swap request" };
            }

            // Revalidate viewer inside transaction
            const freshViewer = await User.findById(viewer._id).session(session);
            if (!freshViewer || freshViewer.role !== "Normal Student" || !freshViewer.student) {
                throw { status: 403, message: "Only normal students can complete a schedule swap" };
            }

            // Revalidate requester inside transaction
            const requester = await User.findById(swapRequest.studentId).session(session);
            if (!requester || requester.role !== "Normal Student" || !requester.student) {
                throw { status: 400, message: "Requester is no longer an eligible student" };
            }

            const termId = swapRequest.termId;

            // Revalidate deadline
            const term = await AcademicTerm.findById(termId).session(session);
            if (!term) {
                throw { status: 404, message: "Academic term not found" };
            }
            if (term.swapDeadline && !isBeforeDeadline(term.swapDeadline)) {
                throw { status: 403, message: "The schedule swap deadline has passed for this term" };
            }

            // Condition 6: fetch both students' processed schedules inside the transaction
            const [viewerSchedule, requesterSchedule] = await Promise.all([
                StudentSchedule.findOne({
                    studentId: freshViewer._id,
                    termId,
                    kind: "standard",
                    status: "processed",
                }).session(session),
                StudentSchedule.findOne({
                    studentId: requester._id,
                    termId,
                    kind: "standard",
                    status: "processed",
                }).session(session),
            ]);

            if (!viewerSchedule) {
                throw { status: 404, message: "You do not have a processed schedule for this term" };
            }
            if (!requesterSchedule) {
                throw { status: 400, message: "Requester does not have a processed schedule for this term" };
            }

            // Req 30: what each student would exchange is their assigned template. One that
            // is not published in this term any more is not a processed schedule.
            const standardGroups = await loadStandardGroups(termId, session);
            const viewerCurrent = resolveSwapSchedule(freshViewer, viewerSchedule, standardGroups);
            const requesterCurrent = resolveSwapSchedule(
                requester,
                requesterSchedule,
                standardGroups,
            );
            if (!viewerCurrent) {
                throw { status: 409, message: "Your schedule is not complete, so it cannot be swapped" };
            }
            if (!requesterCurrent) {
                throw { status: 409, message: "The requester's schedule is no longer complete" };
            }
            // Exchanging a template for none would leave a student without a schedule.
            if (!viewerCurrent.templateId !== !requesterCurrent.templateId) {
                throw {
                    status: 409,
                    message: "Both students must be assigned to a standard schedule group",
                };
            }

            const viewerGroup = viewerCurrent.studyGroup;
            const requesterGroup = requesterCurrent.studyGroup;
            if (viewerGroup === requesterGroup) {
                throw { status: 409, message: "You are already in the requester's group" };
            }

            // Condition 3: Viewer's current group must be in desiredGroups
            const desiredGroups = Array.isArray(swapRequest.desiredGroups) ? swapRequest.desiredGroups : [];
            if (!desiredGroups.includes(viewerGroup)) {
                throw {
                    status: 400,
                    message: `Your current group (${viewerGroup}) is not one of the requester's desired groups`,
                };
            }

            // Condition 4: Exact registered subject/course match
            if (!isExactCourseSetMatch(viewerCurrent.courseCodes, requesterCurrent.courseCodes)) {
                throw {
                    status: 400,
                    message: "Cannot swap schedules: registered courses do not match exactly",
                };
            }

            // Atomic condition update on the request to prevent duplicate/concurrent completion
            const lockedRequest = await ScheduleSwapRequest.findOneAndUpdate(
                { _id: swapRequest._id, status: "open" },
                {
                    $set: {
                        status: "completed",
                        completedBy: freshViewer._id,
                        completedAt: new Date(),
                        // What actually changed hands, for both students' history (Req 38).
                        fromGroup: requesterGroup,
                        completedFromGroup: viewerGroup,
                    },
                },
                { session, returnDocument: "after" },
            );

            if (!lockedRequest) {
                throw {
                    status: 409,
                    message: "This swap request was already completed by another student",
                };
            }

            // Cancel any open swap request of the viewer in this term
            await ScheduleSwapRequest.updateMany(
                { studentId: freshViewer._id, termId, status: "open" },
                { $set: { status: "rejected" } },
                { session },
            );

            // Cancel any other open swap requests of the requester in this term
            await ScheduleSwapRequest.updateMany(
                { _id: { $ne: swapRequest._id }, studentId: requester._id, termId, status: "open" },
                { $set: { status: "rejected" } },
                { session },
            );

            // EXCHANGE 1: Study groups on StudentSchedule documents
            viewerSchedule.studyGroup = requesterGroup;
            requesterSchedule.studyGroup = viewerGroup;

            // EXCHANGE 2: Meetings on StudentSchedule documents (every lecture, tutorial, and lab slot)
            const viewerMeetings = viewerSchedule.meetings.map((m) => ({
                courseCode: m.courseCode,
                courseName: m.courseName,
                sessionType: m.sessionType,
                groupNumber: m.groupNumber,
                day: m.day,
                startTime: m.startTime,
                endTime: m.endTime,
                location: m.location,
                instructor: m.instructor,
            }));
            const requesterMeetings = requesterSchedule.meetings.map((m) => ({
                courseCode: m.courseCode,
                courseName: m.courseName,
                sessionType: m.sessionType,
                groupNumber: m.groupNumber,
                day: m.day,
                startTime: m.startTime,
                endTime: m.endTime,
                location: m.location,
                instructor: m.instructor,
            }));

            viewerSchedule.set("meetings", requesterMeetings);
            requesterSchedule.set("meetings", viewerMeetings);

            await viewerSchedule.save({ session });
            await requesterSchedule.save({ session });

            // EXCHANGE 3: Update User profile assignments (assignedScheduleId and workflow)
            const viewerTemplateId = freshViewer.student.assignedScheduleId;
            const requesterTemplateId = requester.student.assignedScheduleId;

            freshViewer.student.assignedScheduleId = requesterTemplateId;
            freshViewer.student.workflow.status = "Swap Completed";
            freshViewer.student.workflow.updatedAt = new Date();
            const viewerPendingTypes = (freshViewer.student.workflow.pendingRequestTypes ?? []).filter(
                (t) => t !== "Whole-schedule Swap",
            );
            freshViewer.student.workflow.pendingRequestTypes = viewerPendingTypes;

            requester.student.assignedScheduleId = viewerTemplateId;
            requester.student.workflow.status = "Swap Completed";
            requester.student.workflow.updatedAt = new Date();
            const requesterPendingTypes = (requester.student.workflow.pendingRequestTypes ?? []).filter(
                (t) => t !== "Whole-schedule Swap",
            );
            requester.student.workflow.pendingRequestTypes = requesterPendingTypes;

            await freshViewer.save({ session });
            await requester.save({ session });

            // Send completion notifications to both students
            await Notification.insertMany(
                [
                    {
                        userId: requester._id,
                        type: "SYSTEM" as const,
                        title: "Schedule swap completed",
                        body: `Your whole-schedule swap request was completed. You have moved from group ${requesterGroup} to group ${viewerGroup}.`,
                        link: { kind: "schedule", id: requesterSchedule._id.toString() },
                    },
                    {
                        userId: freshViewer._id,
                        type: "SYSTEM" as const,
                        title: "Schedule swap completed",
                        body: `You successfully completed the schedule swap. You have moved from group ${viewerGroup} to group ${requesterGroup}.`,
                        link: { kind: "schedule", id: viewerSchedule._id.toString() },
                    },
                ],
                { session },
            );

            completedResult = {
                message: "Schedule swap completed successfully",
                fromGroup: viewerGroup,
                toGroup: requesterGroup,
                requestId: lockedRequest._id,
            };
        });

        res.status(200).json(completedResult);
    } catch (error: unknown) {
        if (typeof error === "object" && error !== null && "status" in error && "message" in error) {
            const err = error as { status: number; message: string };
            res.status(err.status).json({ error: err.message });
            return;
        }
        next(error);
    } finally {
        await session.endSession();
    }
});

/**
 * Req 38: View my submitted or completed whole-schedule swap requests.
 *
 * Displays:
 * - Request ID
 * - Original/current group details
 * - Desired group options
 * - Relevant schedule information
 * - Current request status (Open, Completed, Withdrawn, Expired)
 */
swapRouter.get("/whole-schedule/my-requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can view their swap requests",
            });
            return;
        }

        // Query only requests belonging to the authenticated student
        // Req 38: submitted ones, and other students' requests this student completed.
        const requests = (await ScheduleSwapRequest.find({
            $or: [{ studentId: viewer._id }, { completedBy: viewer._id, status: "completed" }],
        })
            .sort({ createdAt: -1 })
            .populate<{ termId: InstanceType<typeof AcademicTerm> | null }>("termId")) as unknown as Array<
                ScheduleSwapRequestDocument & {
                    termId: Types.ObjectId;
                }
            >;

        // Fetch student schedules for all relevant terms to project schedule info
        const termIds = [
            ...new Set(
                requests
                    .map((request) => {
                        const rawTerm = request.termId as unknown as
                            | Types.ObjectId
                            | InstanceType<typeof AcademicTerm>;
                        return rawTerm instanceof mongoose.Types.ObjectId
                            ? rawTerm
                            : rawTerm._id;
                    })
                    .filter((termId): termId is Types.ObjectId => Boolean(termId)),
            ),
        ];
        const schedules = (await StudentSchedule.find({
            studentId: viewer._id,
            termId: { $in: termIds },
            kind: "standard",
        })) as unknown as StudentScheduleDocument[];
        const schedulesByTermId = new Map<string, (typeof schedules)[0]>();
        for (const s of schedules) {
            schedulesByTermId.set(s.termId.toString(), s);
        }

        const presented = requests.map((request) => {
            const term = request.termId as unknown as InstanceType<typeof AcademicTerm> | null;
            const deadlinePassed = Boolean(term?.swapDeadline && !isBeforeDeadline(term.swapDeadline));

            // Map status into standard presentation labels (Open, Completed, Withdrawn, Expired)
            let displayStatus: "Open" | "Completed" | "Withdrawn" | "Expired" = "Open";
            if (request.status === "completed") {
                displayStatus = "Completed";
            } else if (request.status === "withdrawn" || request.status === "rejected") {
                displayStatus = "Withdrawn";
            } else if (request.status === "expired" || (request.status === "open" && deadlinePassed)) {
                displayStatus = "Expired";
            } else {
                displayStatus = "Open";
            }

            const scheduleDoc = term ? schedulesByTermId.get(term._id.toString()) : null;
            const desiredGroups = Array.isArray(request.desiredGroups) ? request.desiredGroups : [];
            const completedByMe = !request.studentId.equals(viewer._id);
            // Older swaps did not record the completer's group; one desired group says it.
            const currentGroup = scheduleDoc?.studyGroup ?? null;
            const completerGroup =
                request.completedFromGroup ??
                (desiredGroups.length === 1
                    ? desiredGroups[0]!
                    : // The requester is still in the group they swapped into.
                      !completedByMe && currentGroup && desiredGroups.includes(currentGroup)
                      ? currentGroup
                      : null);

            return {
                id: request._id,
                status: displayStatus,
                internalStatus: request.status,
                completedByMe,
                originalGroup: completedByMe ? completerGroup : request.fromGroup,
                /** The group the student ended up in, once completed. */
                movedTo:
                    request.status !== "completed"
                        ? null
                        : completedByMe
                          ? request.fromGroup
                          : completerGroup,
                currentGroup: scheduleDoc?.studyGroup ?? request.fromGroup,
                desiredGroups: completedByMe ? [request.fromGroup] : desiredGroups,
                courseCodes: request.courseCodes,
                schedule: scheduleDoc
                    ? {
                          studyGroup: scheduleDoc.studyGroup,
                          registeredCourses: scheduleDoc.registeredCourses.map((c) => ({
                              courseCode: c.courseCode,
                              courseName: c.courseName,
                              creditHours: c.creditHours,
                          })),
                          meetings: scheduleDoc.meetings.map((m) => ({
                              courseCode: m.courseCode,
                              courseName: m.courseName,
                              sessionType: m.sessionType,
                              groupNumber: m.groupNumber,
                              day: m.day,
                              startTime: m.startTime,
                              endTime: m.endTime,
                              location: m.location,
                              instructor: m.instructor ?? null,
                          })),
                      }
                    : null,
                term: term
                    ? {
                          id: term._id,
                          name: term.name,
                          academicYear: term.academicYear,
                          season: term.season,
                          swapDeadline: term.swapDeadline,
                      }
                    : null,
                completedAt: request.completedAt ?? null,
                createdAt: request.createdAt,
                updatedAt: request.updatedAt,
            };
        });

        res.json({ requests: presented });
    } catch (error) {
        next(error);
    }
});

/**
 * Req 39: Withdraw an open whole-schedule swap request.
 *
 * Rules:
 * 1. A student can only withdraw their own request.
 * 2. Only requests with Open status can be withdrawn.
 * 3. Completed requests cannot be withdrawn (409 Conflict).
 * 4. Withdrawn requests cannot be withdrawn again (409 Conflict).
 * 5. Expired requests cannot be withdrawn (409 Conflict).
 * 6. Successfully withdrawn requests have their status updated to "withdrawn".
 *
 * Concurrency & Atomicity:
 * - Uses a transaction and atomic findOneAndUpdate({ _id: requestId, status: "open", studentId: viewer._id })
 * - Prevents race conditions with concurrent completion.
 */
swapRouter.post("/whole-schedule/requests/:requestId/withdraw", requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
        const viewer = req.user!;
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can withdraw a schedule swap request",
            });
            return;
        }

        const requestId = req.params.requestId;
        if (typeof requestId !== "string" || !mongoose.Types.ObjectId.isValid(requestId)) {
            res.status(400).json({ error: "Invalid swap request ID" });
            return;
        }

        let withdrawnResult: unknown = null;

        await session.withTransaction(async () => {
            // Check request existence
            const existing = await ScheduleSwapRequest.findById(requestId).session(session);
            if (!existing) {
                throw { status: 404, message: "Swap request not found" };
            }

            // Rule 1: A student can only withdraw their own request
            if (existing.studentId.toString() !== viewer._id.toString()) {
                throw { status: 403, message: "You can only withdraw your own swap request" };
            }

            // Rule 3: Completed requests cannot be withdrawn
            if (existing.status === "completed") {
                throw { status: 409, message: "A completed swap request cannot be withdrawn" };
            }

            // Rule 4: Withdrawn requests cannot be withdrawn again
            if (existing.status === "withdrawn") {
                throw { status: 409, message: "This swap request has already been withdrawn" };
            }

            // Rule 5: Expired requests cannot be withdrawn
            const term = await AcademicTerm.findById(existing.termId).session(session);
            const deadlinePassed = Boolean(term?.swapDeadline && !isBeforeDeadline(term.swapDeadline));
            if (existing.status === "expired" || (existing.status === "open" && deadlinePassed)) {
                // If deadline passed while status was open, update status to expired inside transaction
                if (existing.status === "open") {
                    existing.status = "expired";
                    await existing.save({ session });
                }
                throw { status: 409, message: "An expired swap request cannot be withdrawn" };
            }

            // Rule 2: Only requests with open status can be withdrawn
            if (existing.status !== "open") {
                throw { status: 409, message: `A ${existing.status} swap request cannot be withdrawn` };
            }

            // Atomic conditional update to prevent concurrent completion from winning at the same time
            const withdrawnRequest = await ScheduleSwapRequest.findOneAndUpdate(
                { _id: existing._id, status: "open", studentId: viewer._id },
                {
                    $set: {
                        status: "withdrawn",
                        withdrawnAt: new Date(),
                    },
                },
                { session, returnDocument: "after" },
            );

            if (!withdrawnRequest) {
                throw {
                    status: 409,
                    message: "Swap request could not be withdrawn because its status changed concurrently",
                };
            }

            // Update viewer student workflow if no other open swap request exists
            const remainingSwaps = await ScheduleSwapRequest.countDocuments({
                _id: { $ne: withdrawnRequest._id },
                studentId: viewer._id,
                status: "open",
            }).session(session);

            if (remainingSwaps === 0) {
                const studentUser = await User.findById(viewer._id).session(session);
                if (studentUser?.student) {
                    studentUser.student.workflow.status = "Swap Withdrawn";
                    studentUser.student.workflow.updatedAt = new Date();
                    studentUser.student.workflow.pendingRequestTypes = (
                        studentUser.student.workflow.pendingRequestTypes ?? []
                    ).filter((type) => type !== "Whole-schedule Swap");
                    await studentUser.save({ session });
                }
            }

            withdrawnResult = {
                message: "Swap request successfully withdrawn",
                request: {
                    id: withdrawnRequest._id,
                    status: "Withdrawn",
                    internalStatus: withdrawnRequest.status,
                    fromGroup: withdrawnRequest.fromGroup,
                    desiredGroups: withdrawnRequest.desiredGroups,
                    withdrawnAt: withdrawnRequest.withdrawnAt,
                },
            };
        });

        res.status(200).json(withdrawnResult);
    } catch (error: unknown) {
        if (typeof error === "object" && error !== null && "status" in error && "message" in error) {
            const err = error as { status: number; message: string };
            res.status(err.status).json({ error: err.message });
            return;
        }
        next(error);
    } finally {
        await session.endSession();
    }
});
