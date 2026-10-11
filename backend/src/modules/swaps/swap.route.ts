import { Router, type Response } from "express";
import mongoose, { type ClientSession, type Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { Notification } from "../notifications/Notification.js";
import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import { StudentSchedule, type StudentScheduleDocument } from "../schedules/StudentSchedule.js";
import { User, type UserDocument } from "../users/User.js";
import { ScheduleSwapRequest, type ScheduleSwapRequestDocument } from "./ScheduleSwapRequest.js";
import {
    buildGroupWeek,
    countSessionsByType,
    groupCoversRegisteredCourses,
    isExactCourseSetMatch,
    meetingsToSessions,
    normaliseCourseCodes,
    presentEligibleGroup,
    type EligibleGroup,
} from "./swapEligibility.js";
import { loadStandardGroups } from "./swapQueries.js";

export const swapRouter = Router();

const PENDING_REQUEST_TYPE = "Whole-schedule Swap";
const DEADLINE_PASSED = "The schedule swap deadline has passed for normal students";
const NO_SCHEDULE = "You need a processed schedule before you can swap groups";
const NORMAL_ONLY = "Only normal students can use whole-schedule swaps";

/** A refusal raised inside the completion transaction, answered after it aborts. */
class SwapRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

function presentSwapRequest(request: ScheduleSwapRequestDocument) {
    return {
        id: request._id,
        status: request.status,
        fromGroup: request.fromGroup,
        desiredGroups: request.desiredGroups,
        toGroup: request.toGroup ?? null,
        courseCodes: request.courseCodes,
        createdAt: request.createdAt,
        closedAt: request.closedAt ?? null,
    };
}

/** The student's own timetable as a week grid. */
function presentScheduleWeek(schedule: StudentScheduleDocument) {
    const sessions = meetingsToSessions(schedule.meetings);
    const week = buildGroupWeek(sessions);
    return {
        studyGroup: schedule.studyGroup ?? null,
        sessionCounts: countSessionsByType(sessions),
        daysOff: week.filter((day) => day.isDayOff).map((day) => day.day),
        week,
    };
}

function scheduleCourseCodes(schedule: StudentScheduleDocument): string[] {
    return normaliseCourseCodes(registeredCourses(schedule).map((course) => course.courseCode));
}

/** A missing deadline leaves swaps open; a passed one closes them. */
function swapWindowOpen(term: AcademicTermDocument | null): boolean {
    return !term?.swapDeadline || isBeforeDeadline(term.swapDeadline);
}

/** Whole-schedule swaps are between normal students only. */
function rejectUnlessNormalStudent(viewer: UserDocument, res: Response): boolean {
    if (viewer.role === "Normal Student" && viewer.student) return false;
    res.status(403).json({ error: NORMAL_ONLY });
    return true;
}

function findProcessedSchedule(
    studentId: Types.ObjectId,
    termId?: Types.ObjectId,
    session?: ClientSession,
) {
    return StudentSchedule.findOne({
        studentId,
        ...(termId ? { termId } : {}),
        kind: "standard",
        status: "processed",
    }).session(session ?? null);
}

/**
 * Workflow status is derived from swap actions (Req 6): opening a request adds
 * the pending marker, every way of closing it removes the marker again.
 */
async function setSwapWorkflow(
    userIds: Types.ObjectId[],
    status: "Swap Request Open" | "Swap Completed" | "Swap Withdrawn" | "Swap Expired",
    session?: ClientSession,
): Promise<void> {
    if (userIds.length === 0) return;

    const marker =
        status === "Swap Request Open"
            ? { $addToSet: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } }
            : { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } };

    await User.updateMany(
        { _id: { $in: userIds } },
        {
            $set: {
                "student.workflow.status": status,
                "student.workflow.updatedAt": new Date(),
            },
            ...marker,
        },
        { session },
    );
}

/** Open requests left when the term's swap deadline passes become Expired. */
async function expireOverdueRequests(term: AcademicTermDocument | null): Promise<void> {
    if (!term || swapWindowOpen(term)) return;

    const overdue = await ScheduleSwapRequest.find({ termId: term._id, status: "open" });
    if (overdue.length === 0) return;

    await ScheduleSwapRequest.updateMany(
        { _id: { $in: overdue.map((request) => request._id) }, status: "open" },
        { $set: { status: "expired", closedAt: new Date() } },
    );
    await setSwapWorkflow(
        overdue.map((request) => request.studentId),
        "Swap Expired",
    );
}

async function eligibleDestinations(
    schedule: StudentScheduleDocument,
): Promise<{ studentCourseCodes: string[]; groups: EligibleGroup[] }> {
    const studentCourseCodes = scheduleCourseCodes(schedule);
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

/**
 * Students who could complete this request right now: processed standard
 * schedule in the same term, sitting in a desired group, same subjects.
 */
async function findCounterparts(
    request: ScheduleSwapRequestDocument,
): Promise<Types.ObjectId[]> {
    const schedules = await StudentSchedule.find({
        termId: request.termId,
        kind: "standard",
        status: "processed",
        studyGroup: { $in: request.desiredGroups },
        studentId: { $ne: request.studentId },
    });

    const matching = schedules.filter((schedule) =>
        isExactCourseSetMatch(request.courseCodes, scheduleCourseCodes(schedule)),
    );
    if (matching.length === 0) return [];

    const students = await User.find({
        _id: { $in: matching.map((schedule) => schedule.studentId) },
        role: "Normal Student",
        isActive: true,
    }).select("_id");

    return students.map((student) => student._id);
}

// Req 117: students hear about swaps that concern them, and nobody else does.
async function notifyCounterparts(request: ScheduleSwapRequestDocument): Promise<void> {
    const counterparts = await findCounterparts(request);
    if (counterparts.length === 0) return;

    await Notification.insertMany(
        counterparts.map((userId) => ({
            userId,
            type: "SCHEDULE" as const,
            title: "Group swap available",
            body: `A student in group ${request.fromGroup} wants to swap into your group. Open Whole-schedule swap to review it.`,
            link: { kind: "swap-request", id: request._id.toString() },
            dedupeKey: `swap-open:${request._id.toString()}:${userId.toString()}`,
        })),
    );
}

async function notifyRequesterOfCompletion(request: ScheduleSwapRequestDocument): Promise<void> {
    await Notification.create({
        userId: request.studentId,
        type: "SCHEDULE",
        title: "Group swap completed",
        body: `Your whole-schedule swap is complete. You moved from group ${request.fromGroup} to group ${request.toGroup}.`,
        link: { kind: "swap-request", id: request._id.toString() },
        dedupeKey: `swap-completed:${request._id.toString()}`,
    });
}

/**
 * GET /api/swaps/whole-schedule/groups
 *
 * Req 34/35: the student's current group and timetable (read-only, taken from
 * the processed record) and the destination groups they may ask for. A group
 * qualifies only when all of these hold:
 *   1. it belongs to the exact term the student is enrolled in,
 *   2. it is a published standard group with a complete, published timetable,
 *   3. it includes every course the student is registered for (extra language
 *      or physics slots on the group are allowed),
 *   4. it is not the group the student already sits with.
 */
swapRouter.get("/whole-schedule/groups", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const schedule = await findProcessedSchedule(viewer._id);
        if (!schedule) {
            res.status(404).json({ error: NO_SCHEDULE });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        await expireOverdueRequests(term);

        const { studentCourseCodes, groups } = await eligibleDestinations(schedule);
        const active = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId: schedule.termId,
            status: "open",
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
            swapDeadline: term?.swapDeadline ?? null,
            swapWindowOpen: swapWindowOpen(term),
            currentStudyGroup: schedule.studyGroup ?? null,
            currentSchedule: presentScheduleWeek(schedule),
            registeredCourseCodes: studentCourseCodes,
            activeRequest: active ? presentSwapRequest(active) : null,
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

/**
 * POST /api/swaps/whole-schedule/requests  { desiredGroups: string[] }
 *
 * Req 35: open a swap request for one or more eligible groups. The current
 * group and schedule come from the processed record, never from the body.
 * Only one open request per student per term.
 */
swapRouter.post("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const rawGroups: unknown = req.body?.desiredGroups;
        const desiredGroups = Array.isArray(rawGroups)
            ? [
                  ...new Set(
                      rawGroups
                          .filter((group): group is string => typeof group === "string")
                          .map((group) => group.trim())
                          .filter(Boolean),
                  ),
              ]
            : [];
        if (desiredGroups.length === 0) {
            res.status(400).json({ error: "Choose at least one desired group" });
            return;
        }

        const schedule = await findProcessedSchedule(viewer._id);
        if (!schedule) {
            res.status(404).json({ error: NO_SCHEDULE });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        if (!swapWindowOpen(term)) {
            await expireOverdueRequests(term);
            res.status(403).json({ error: DEADLINE_PASSED });
            return;
        }

        const existing = await ScheduleSwapRequest.findOne({
            studentId: viewer._id,
            termId: schedule.termId,
            status: "open",
        });
        if (existing) {
            res.status(409).json({
                error: "You already have an open swap request. Withdraw it before submitting a new one.",
            });
            return;
        }

        const { studentCourseCodes, groups } = await eligibleDestinations(schedule);
        const eligible = new Set(groups.map((group) => group.studyGroup));
        const ineligible = desiredGroups.filter((group) => !eligible.has(group));
        if (ineligible.length > 0) {
            res.status(400).json({
                error: `Not an eligible group for your registered courses: ${ineligible.join(", ")}`,
            });
            return;
        }

        let request: ScheduleSwapRequestDocument;
        try {
            request = await ScheduleSwapRequest.create({
                studentId: viewer._id,
                termId: schedule.termId,
                fromGroup: schedule.studyGroup ?? "",
                desiredGroups,
                courseCodes: studentCourseCodes,
                status: "open",
            });
        } catch (error) {
            // Two submits racing each other: the partial unique index keeps one.
            if ((error as { code?: number }).code === 11000) {
                res.status(409).json({
                    error: "You already have an open swap request. Withdraw it before submitting a new one.",
                });
                return;
            }
            throw error;
        }

        await setSwapWorkflow([viewer._id], "Swap Request Open");
        await notifyCounterparts(request);

        res.status(201).json({ request: presentSwapRequest(request) });
    } catch (error) {
        next(error);
    }
});

// Req 38: the student's own requests, newest first, with their statuses.
swapRouter.get("/whole-schedule/requests/mine", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const schedule = await findProcessedSchedule(viewer._id);
        if (schedule) await expireOverdueRequests(await AcademicTerm.findById(schedule.termId));

        const requests = await ScheduleSwapRequest.find({ studentId: viewer._id }).sort({
            createdAt: -1,
        });

        res.json({ requests: requests.map(presentSwapRequest) });
    } catch (error) {
        next(error);
    }
});

// Req 39: withdraw my own open request. Closed requests stay as they are.
swapRouter.post("/whole-schedule/requests/:id/withdraw", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const id = String(req.params.id);
        if (!mongoose.isValidObjectId(id)) {
            res.status(404).json({ error: "Swap request not found" });
            return;
        }

        const withdrawn = await ScheduleSwapRequest.findOneAndUpdate(
            { _id: id, studentId: viewer._id, status: "open" },
            { $set: { status: "withdrawn", closedAt: new Date() } },
            { returnDocument: "after" },
        );

        if (!withdrawn) {
            const own = await ScheduleSwapRequest.exists({ _id: id, studentId: viewer._id });
            res.status(own ? 409 : 404).json({
                error: own ? "Only an open swap request can be withdrawn" : "Swap request not found",
            });
            return;
        }

        await setSwapWorkflow([viewer._id], "Swap Withdrawn");
        res.json({ request: presentSwapRequest(withdrawn) });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/swaps/whole-schedule/requests/available
 *
 * Req 36: open requests the viewer could complete. Visible only when the
 * viewer's current group is one of the requester's desired groups, both have
 * the exact same registered course set in the same term, and both schedules
 * are processed. The requester's identity is never included.
 */
swapRouter.get("/whole-schedule/requests/available", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const schedule = await findProcessedSchedule(viewer._id);
        if (!schedule) {
            res.status(404).json({ error: NO_SCHEDULE });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        await expireOverdueRequests(term);

        if (!schedule.studyGroup || !swapWindowOpen(term)) {
            res.json({ currentStudyGroup: schedule.studyGroup ?? null, requests: [] });
            return;
        }

        const viewerCodes = scheduleCourseCodes(schedule);
        const open = await ScheduleSwapRequest.find({
            termId: schedule.termId,
            status: "open",
            studentId: { $ne: viewer._id },
            desiredGroups: schedule.studyGroup,
        }).sort({ createdAt: 1 });

        const requesterSchedules = await StudentSchedule.find({
            studentId: { $in: open.map((request) => request.studentId) },
            termId: schedule.termId,
            kind: "standard",
            status: "processed",
        });
        const scheduleByStudent = new Map(
            requesterSchedules.map((item) => [item.studentId.toString(), item]),
        );

        const requests = open.flatMap((request) => {
            const requesterSchedule = scheduleByStudent.get(request.studentId.toString());
            if (!requesterSchedule) return [];
            if (requesterSchedule.studyGroup !== request.fromGroup) return [];
            if (!isExactCourseSetMatch(viewerCodes, scheduleCourseCodes(requesterSchedule))) {
                return [];
            }

            return [
                {
                    id: request._id,
                    fromGroup: request.fromGroup,
                    desiredGroups: request.desiredGroups,
                    courseCodes: request.courseCodes,
                    createdAt: request.createdAt,
                    schedule: presentScheduleWeek(requesterSchedule),
                },
            ];
        });

        res.json({ currentStudyGroup: schedule.studyGroup, requests });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/swaps/whole-schedule/requests/:id/complete
 *
 * Req 37: the viewer takes the request and the two students exchange groups.
 * Everything is revalidated inside one transaction, the request is claimed
 * with a status-guarded update so only the first completion wins, and both
 * schedules are swapped with group-guarded updates, so either the whole swap
 * applies or nothing does.
 */
swapRouter.post("/whole-schedule/requests/:id/complete", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (rejectUnlessNormalStudent(viewer, res)) return;

        const id = String(req.params.id);
        if (!mongoose.isValidObjectId(id)) {
            res.status(404).json({ error: "Swap request not found" });
            return;
        }

        const session = await mongoose.startSession();
        let completed: ScheduleSwapRequestDocument | null = null;
        try {
            await session.withTransaction(async () => {
                const request = await ScheduleSwapRequest.findById(id).session(session);
                if (!request) throw new SwapRefusal(404, "Swap request not found");
                if (request.status !== "open") {
                    throw new SwapRefusal(409, "This swap request is no longer open");
                }
                if (request.studentId.equals(viewer._id)) {
                    throw new SwapRefusal(400, "You cannot complete your own swap request");
                }

                const term = await AcademicTerm.findById(request.termId).session(session);
                if (!swapWindowOpen(term)) throw new SwapRefusal(403, DEADLINE_PASSED);

                const viewerSchedule = await findProcessedSchedule(
                    viewer._id,
                    request.termId,
                    session,
                );
                if (!viewerSchedule?.studyGroup) {
                    throw new SwapRefusal(
                        403,
                        "You need a processed schedule in the same term to complete this swap",
                    );
                }

                const requesterSchedule = await findProcessedSchedule(
                    request.studentId,
                    request.termId,
                    session,
                );
                if (!requesterSchedule || requesterSchedule.studyGroup !== request.fromGroup) {
                    throw new SwapRefusal(409, "The requester's schedule has changed since this request was made");
                }

                const requester = await User.findById(request.studentId).session(session);
                if (!requester?.isActive || requester.role !== "Normal Student") {
                    throw new SwapRefusal(409, "This swap request is no longer available");
                }

                const viewerGroup = viewerSchedule.studyGroup;
                const requesterGroup = requesterSchedule.studyGroup;
                if (!request.desiredGroups.includes(viewerGroup)) {
                    throw new SwapRefusal(403, "Your current group is not one of the requested groups");
                }

                const viewerCodes = scheduleCourseCodes(viewerSchedule);
                if (
                    !isExactCourseSetMatch(viewerCodes, scheduleCourseCodes(requesterSchedule)) ||
                    !isExactCourseSetMatch(viewerCodes, request.courseCodes)
                ) {
                    throw new SwapRefusal(403, "Your registered courses do not exactly match the requester's");
                }

                // Claim the request. A concurrent completion either already
                // flipped the status or conflicts with this write and retries.
                const now = new Date();
                const claimed = await ScheduleSwapRequest.findOneAndUpdate(
                    { _id: request._id, status: "open" },
                    {
                        $set: {
                            status: "completed",
                            completedBy: viewer._id,
                            toGroup: viewerGroup,
                            closedAt: now,
                        },
                    },
                    { returnDocument: "after", session },
                );
                if (!claimed) throw new SwapRefusal(409, "This swap request is no longer open");

                // Exchange the group and every lecture, tutorial and lab slot.
                // Registered subjects are identical and stay untouched.
                const viewerPart = viewerSchedule.toObject();
                const requesterPart = requesterSchedule.toObject();

                const movedRequester = await StudentSchedule.updateOne(
                    { _id: requesterSchedule._id, studyGroup: requesterGroup, status: "processed" },
                    {
                        $set: {
                            studyGroup: viewerGroup,
                            meetings: viewerPart.meetings,
                            requiredSessions: viewerPart.requiredSessions,
                        },
                    },
                    { session, runValidators: true },
                );
                const movedViewer = await StudentSchedule.updateOne(
                    { _id: viewerSchedule._id, studyGroup: viewerGroup, status: "processed" },
                    {
                        $set: {
                            studyGroup: requesterGroup,
                            meetings: requesterPart.meetings,
                            requiredSessions: requesterPart.requiredSessions,
                        },
                    },
                    { session, runValidators: true },
                );
                if (movedRequester.matchedCount !== 1 || movedViewer.matchedCount !== 1) {
                    throw new SwapRefusal(409, "A schedule changed while the swap was running");
                }

                // The viewer has changed group, so any request they had open
                // describes a schedule they no longer hold.
                await ScheduleSwapRequest.updateMany(
                    { studentId: viewer._id, termId: request.termId, status: "open" },
                    { $set: { status: "withdrawn", closedAt: now } },
                    { session },
                );

                await setSwapWorkflow([request.studentId, viewer._id], "Swap Completed", session);
                completed = claimed;
            });
        } catch (error) {
            if (error instanceof SwapRefusal) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            throw error;
        } finally {
            await session.endSession();
        }

        const done = completed as ScheduleSwapRequestDocument | null;
        if (!done) {
            res.status(409).json({ error: "This swap request is no longer open" });
            return;
        }

        await notifyRequesterOfCompletion(done);
        res.json({
            request: presentSwapRequest(done),
            newStudyGroup: done.fromGroup,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/swaps/whole-schedule/requests
 *
 * Req 122: coordinators monitor open and closed swaps. This is read-only:
 * swaps are completed by students, never approved or rejected by staff.
 */
swapRouter.get("/whole-schedule/requests", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Coordinator") {
            res.status(403).json({
                error: "Only coordinators can view whole-schedule swap activity",
            });
            return;
        }

        const requests = await ScheduleSwapRequest.find()
            .sort({ createdAt: -1 })
            .populate<{ studentId: UserDocument | null }>("studentId")
            .populate<{ completedBy: UserDocument | null }>("completedBy");

        const describe = (student: UserDocument | null) =>
            student
                ? {
                      fullName: student.fullName,
                      email: student.email,
                      studentId: student.student?.studentId ?? null,
                  }
                : null;

        res.json({
            requests: requests.map((request) => ({
                id: request._id,
                status: request.status,
                fromGroup: request.fromGroup,
                desiredGroups: request.desiredGroups,
                toGroup: request.toGroup ?? null,
                courseCodes: request.courseCodes,
                createdAt: request.createdAt,
                closedAt: request.closedAt ?? null,
                student: describe(request.studentId),
                completedBy: describe(request.completedBy),
            })),
        });
    } catch (error) {
        next(error);
    }
});
