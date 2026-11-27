import { Router } from "express";
import mongoose, { type Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { Notification } from "../notifications/Notification.js";
import { notify } from "../notifications/notify.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { SESSION_TYPES, StudentSchedule, type SessionType } from "../schedules/StudentSchedule.js";
import { isCompletedDraft } from "../schedules/scheduleAccess.js";
import { User, type UserDocument } from "../users/User.js";
import {
    SLOT_CHANGE_STATUSES,
    SlotChangeRequest,
    type SlotChangeRequestDocument,
    type SlotChangeStatus,
} from "./SlotChangeRequest.js";
import {
    SlotChangeRefusal,
    approveSlotChange,
    compareSlots,
    rejectSlotChange,
} from "./slotChangeDecision.js";

export const slotChangeRouter = Router();

const PENDING_REQUEST_TYPE = "Slot Change";

function presentSlotChangeRequest(request: SlotChangeRequestDocument) {
    return {
        id: request._id,
        status: request.status,
        courseCode: request.courseCode,
        courseName: request.courseName,
        sessionType: request.sessionType,
        currentSlot: request.currentSlot,
        note: request.note ?? null,
        response: request.response
            ? {
                  message: request.response.message ?? null,
                  replacementSlot: request.response.replacementSlot ?? null,
                  respondedAt: request.response.respondedAt ?? null,
              }
            : null,
        withdrawnAt: request.withdrawnAt ?? null,
        createdAt: request.createdAt,
        updatedAt: request.updatedAt,
    };
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readString(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

// Keeps the "Slot Change" pending-request tag in step with the student's open requests.
async function syncPendingRequestType(student: UserDocument): Promise<void> {
    if (!student.student) return;

    const stillPending = await SlotChangeRequest.exists({
        studentId: student._id,
        status: "pending",
    });
    const pendingTypes = new Set(student.student.workflow.pendingRequestTypes ?? []);
    if (stillPending) pendingTypes.add(PENDING_REQUEST_TYPE);
    else pendingTypes.delete(PENDING_REQUEST_TYPE);

    student.student.workflow.pendingRequestTypes = [...pendingTypes];
    student.student.workflow.updatedAt = new Date();
    await student.save();
}

// The assigned Advisor and every Coordinator hear about a new request.
async function notifySlotChangeStaff(
    student: UserDocument,
    request: SlotChangeRequestDocument,
): Promise<void> {
    const recipients: Record<string, unknown>[] = [{ role: "Coordinator" }];
    if (student.student?.assignedAdvisorId) {
        recipients.push({ role: "Advisor", _id: student.student.assignedAdvisorId });
    }
    const staff = await User.find({ isActive: true, $or: recipients });
    if (staff.length === 0) return;

    const studentId = student.student?.studentId ?? "unknown";
    const slot = request.currentSlot;
    const body = `${student.fullName} (${studentId}) asked to change their ${request.courseCode} ${request.sessionType} on ${slot.day} ${slot.startTime}.`;

    await Notification.insertMany(
        staff.map((member) => ({
            userId: member._id,
            type: "REQUEST" as const,
            title: "Slot-change request",
            body,
            link: { kind: "slot-change-request", id: request._id.toString() },
            dedupeKey: `slot-change-request:${request._id.toString()}:${member._id.toString()}`,
        })),
    );
}

// The student is told their request is waiting (shown in notifications, not on the schedule page).
async function notifyStudentOfSubmission(
    student: UserDocument,
    request: SlotChangeRequestDocument,
): Promise<void> {
    await Notification.create({
        userId: student._id,
        type: "REQUEST",
        title: "Slot-change request sent",
        body: `Your ${request.courseCode} ${request.sessionType} request is waiting for your advisor. Your schedule stays in review until they are answered.`,
        link: { kind: "slot-change-request", id: request._id.toString() },
        dedupeKey: `slot-change-submitted:${request._id.toString()}`,
    });
}

/**
 * POST /api/slot-changes
 *
 * Req 40: an Advising Student asks to change one lecture, tutorial or lab slot
 * in their completed schedule. Only allowed while the schedule is Ready for
 * Student Review and before the advising deadline. The slot itself is not
 * changed here; the request waits for an Advisor or Coordinator.
 */
slotChangeRouter.post("/", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student" || !viewer.student) {
            res.status(403).json({ error: "Only advising students can request a slot change" });
            return;
        }

        const courseCode = readString(req.body?.courseCode);
        const sessionType = readString(req.body?.sessionType) as SessionType;
        const day = readString(req.body?.day);
        const startTime = readString(req.body?.startTime);
        const note = readString(req.body?.note);

        if (!courseCode || !day || !startTime) {
            res.status(400).json({ error: "courseCode, sessionType, day and startTime are required" });
            return;
        }
        if (!SESSION_TYPES.includes(sessionType)) {
            res.status(400).json({ error: "sessionType must be lecture, tutorial or lab" });
            return;
        }
        // New notes are kept short; the model still allows 500 so older notes stay valid.
        if (note.length > 150) {
            res.status(400).json({ error: "The note must be 150 characters or fewer" });
            return;
        }

        const session = await mongoose.startSession();
        let request: SlotChangeRequestDocument | undefined;
        let student: UserDocument | undefined;
        try {
            await session.withTransaction(async () => {
                const term = await AcademicTerm.findOne({ isActive: true }).session(session);
                if (!term) {
                    throw new SlotChangeRefusal(404, "No current academic term is configured");
                }

                const schedule = await StudentSchedule.findOne({
                    studentId: viewer._id,
                    termId: term._id,
                    kind: "advising",
                }).session(session);
                if (!schedule || !isCompletedDraft(schedule)) {
                    throw new SlotChangeRefusal(
                        409,
                        "Slot changes can only be requested while your schedule is Ready for Student Review",
                    );
                }

                if (!isBeforeDeadline(term.advisingDeadline)) {
                    throw new SlotChangeRefusal(403, "The advising deadline has passed");
                }

                const meeting = schedule.meetings.find(
                    (item) =>
                        item.courseCode === courseCode &&
                        item.sessionType === sessionType &&
                        item.day === day &&
                        item.startTime === startTime,
                );
                if (!meeting) {
                    throw new SlotChangeRefusal(400, "That slot is not on your schedule");
                }

                const duplicate = await SlotChangeRequest.exists({
                    studentId: viewer._id,
                    termId: term._id,
                    status: "pending",
                    courseCode,
                    sessionType,
                    "currentSlot.day": meeting.day,
                    "currentSlot.startTime": meeting.startTime,
                }).session(session);
                if (duplicate) {
                    throw new SlotChangeRefusal(
                        409,
                        "You already have a pending request for this slot",
                    );
                }

                const guardedSchedule = await StudentSchedule.findOneAndUpdate(
                    { _id: schedule._id, status: "ready_for_review" },
                    { $inc: { __v: 1 } },
                    { returnDocument: "after", session },
                );
                if (!guardedSchedule) {
                    throw new SlotChangeRefusal(
                        409,
                        "Slot changes can only be requested while your schedule is Ready for Student Review",
                    );
                }

                [request] = await SlotChangeRequest.create(
                    [
                        {
                            studentId: viewer._id,
                            termId: term._id,
                            scheduleId: schedule._id,
                            courseCode: meeting.courseCode,
                            courseName: meeting.courseName,
                            sessionType: meeting.sessionType,
                            currentSlot: {
                                groupNumber: meeting.groupNumber,
                                day: meeting.day,
                                startTime: meeting.startTime,
                                endTime: meeting.endTime,
                                location: meeting.location,
                            },
                            note: note || undefined,
                            status: "pending",
                        },
                    ],
                    { session },
                );
                const freshStudent = await User.findById(viewer._id).session(session);
                if (!freshStudent) {
                    throw new SlotChangeRefusal(404, "Advising student not found");
                }
                student = freshStudent;
            });
        } catch (error) {
            if (error instanceof SlotChangeRefusal) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            throw error;
        } finally {
            await session.endSession();
        }

        if (!request || !student) {
            throw new Error("Slot-change request transaction completed without a request");
        }
        await syncPendingRequestType(student);
        await notifySlotChangeStaff(student, request);
        await notifyStudentOfSubmission(student, request);

        res.status(201).json({ request: presentSlotChangeRequest(request) });
    } catch (error) {
        next(error);
    }
});

// Req 41: the Advising Student's own requests, newest first.
slotChangeRouter.get("/me", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student" || !viewer.student) {
            res.status(403).json({ error: "Only advising students have slot-change requests" });
            return;
        }

        const requests = await SlotChangeRequest.find({ studentId: viewer._id }).sort({
            createdAt: -1,
        });

        res.json({ requests: requests.map(presentSlotChangeRequest) });
    } catch (error) {
        next(error);
    }
});

// Req 42: only a Pending request can be withdrawn, and only by its owner.
slotChangeRouter.patch("/:id/withdraw", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student" || !viewer.student) {
            res.status(403).json({ error: "Only advising students can withdraw a slot-change request" });
            return;
        }

        const id = String(req.params.id);
        const request = mongoose.isValidObjectId(id)
            ? await SlotChangeRequest.findOne({ _id: id, studentId: viewer._id })
            : null;
        if (!request) {
            res.status(404).json({ error: "Slot-change request not found" });
            return;
        }

        if (request.status !== "pending") {
            res.status(409).json({ error: `A ${request.status} request cannot be withdrawn` });
            return;
        }

        const withdrawn = await SlotChangeRequest.findOneAndUpdate(
            { _id: request._id, studentId: viewer._id, status: "pending" },
            { $set: { status: "withdrawn", withdrawnAt: new Date() } },
            { returnDocument: "after" },
        );
        if (!withdrawn) {
            res.status(409).json({ error: "This request is no longer pending. Refresh its status." });
            return;
        }

        await syncPendingRequestType(viewer);

        // Req 119: the assigned Advisor hears when a request is withdrawn.
        if (viewer.student.assignedAdvisorId) {
            const slot = request.currentSlot;
            await notify(viewer.student.assignedAdvisorId, {
                type: "REQUEST",
                title: "Slot-change request withdrawn",
                body: `${viewer.fullName} (${viewer.student.studentId ?? "unknown"}) withdrew their request to change ${request.courseCode} ${request.sessionType} on ${slot.day} ${slot.startTime}.`,
                link: { kind: "slot-change-request", id: request._id.toString() },
                event: `slot-change-withdrawn:${request._id.toString()}`,
            });
        }

        res.json({ request: presentSlotChangeRequest(withdrawn) });
    } catch (error) {
        next(error);
    }
});

function isStaffViewer(viewer: UserDocument): boolean {
    return viewer.role === "Advisor" || viewer.role === "Coordinator";
}

// Parses a yyyy-mm-dd query value. `endOfDay` makes a "to" date inclusive.
function readDate(value: unknown, endOfDay = false): Date | null | "invalid" {
    const text = readString(value);
    if (!text) return null;
    const parsed = new Date(endOfDay ? `${text}T23:59:59.999` : `${text}T00:00:00.000`);
    return Number.isNaN(parsed.getTime()) ? "invalid" : parsed;
}

// The student and Advisor shown next to each request on the staff side.
async function presentForStaff(requests: SlotChangeRequestDocument[]) {
    const students = await User.find({
        _id: { $in: requests.map((request) => request.studentId) },
    });
    const studentById = new Map(students.map((student) => [student._id.toString(), student]));

    const advisorIds = students.flatMap((student) =>
        student.student?.assignedAdvisorId ? [student.student.assignedAdvisorId] : [],
    );
    const advisors = await User.find({ _id: { $in: advisorIds } }).select("_id fullName email");
    const advisorById = new Map(advisors.map((advisor) => [advisor._id.toString(), advisor]));

    return requests.map((request) => {
        const student = studentById.get(request.studentId.toString());
        const advisorId = student?.student?.assignedAdvisorId?.toString();
        const advisor = advisorId ? advisorById.get(advisorId) : undefined;

        return {
            ...presentSlotChangeRequest(request),
            student: student
                ? {
                      fullName: student.fullName,
                      email: student.email,
                      studentId: student.student?.studentId ?? null,
                  }
                : null,
            advisor: advisor
                ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email }
                : null,
        };
    });
}

/**
 * GET /api/slot-changes?search=&status=&advisorId=&courseCode=&from=&to=
 *
 * Req 43: an Advisor sees requests from their assigned advising students; a
 * Coordinator sees every advising-student request.
 * Req 44: `search` matches a student ID, student name or course code.
 * Req 45: filter by request status, Advisor, course and submission date
 * (`from`/`to` are yyyy-mm-dd and both inclusive).
 */
slotChangeRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStaffViewer(viewer)) {
            res.status(403).json({
                error: "Only advisors and coordinators can view slot-change requests",
            });
            return;
        }

        const status = readString(req.query.status);
        if (status && !SLOT_CHANGE_STATUSES.includes(status as SlotChangeStatus)) {
            res.status(400).json({
                error: "status must be pending, approved, rejected or withdrawn",
            });
            return;
        }

        const advisorId = readString(req.query.advisorId);
        if (advisorId && !mongoose.isValidObjectId(advisorId)) {
            res.status(400).json({ error: "advisorId is not valid" });
            return;
        }

        const from = readDate(req.query.from);
        const to = readDate(req.query.to, true);
        if (from === "invalid" || to === "invalid") {
            res.status(400).json({ error: "from and to must be dates (yyyy-mm-dd)" });
            return;
        }

        const studentFilter: Record<string, unknown> = { role: "Advising Student" };
        if (viewer.role === "Advisor") {
            // An Advisor only ever sees their own students; filtering by another
            // advisor's id simply matches nothing.
            studentFilter["student.assignedAdvisorId"] =
                advisorId && advisorId !== viewer._id.toString()
                    ? new mongoose.Types.ObjectId()
                    : viewer._id;
        } else if (advisorId) {
            studentFilter["student.assignedAdvisorId"] = new mongoose.Types.ObjectId(advisorId);
        }

        const search = readString(req.query.search);
        const pattern = search ? new RegExp(escapeRegex(search), "i") : null;

        const scopedStudents = await User.find(studentFilter).select("_id fullName student.studentId");
        const scopedIds: Types.ObjectId[] = scopedStudents.map((student) => student._id);

        const requestFilter: Record<string, unknown> = { studentId: { $in: scopedIds } };
        if (pattern) {
            const matchingIds = scopedStudents
                .filter(
                    (student) =>
                        pattern.test(student.fullName) ||
                        pattern.test(student.student?.studentId ?? ""),
                )
                .map((student) => student._id);
            requestFilter.$or = [{ studentId: { $in: matchingIds } }, { courseCode: pattern }];
        }
        if (status) requestFilter.status = status;

        // Req 45: one course, whatever its spacing or case: "csen301" finds "CSEN 301".
        const courseCode = readString(req.query.courseCode).replace(/\s+/g, "");
        if (courseCode) {
            const spaced = [...courseCode].map(escapeRegex).join("\\s*");
            requestFilter.courseCode = new RegExp(`^${spaced}$`, "i");
        }
        if (from || to) {
            requestFilter.createdAt = {
                ...(from ? { $gte: from } : {}),
                ...(to ? { $lte: to } : {}),
            };
        }

        const requests = await SlotChangeRequest.find(requestFilter).sort({ createdAt: -1 });

        res.json({ requests: await presentForStaff(requests) });
    } catch (error) {
        next(error);
    }
});

// Req 46: open one request from the search or filter results.
slotChangeRouter.get("/:id", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStaffViewer(viewer)) {
            res.status(403).json({
                error: "Only advisors and coordinators can view slot-change requests",
            });
            return;
        }

        const id = String(req.params.id);
        const request = mongoose.isValidObjectId(id) ? await SlotChangeRequest.findById(id) : null;
        const student = request ? await User.findById(request.studentId) : null;

        // An Advisor may not open a request from a student they do not advise.
        const outOfScope =
            viewer.role === "Advisor" &&
            student?.student?.assignedAdvisorId?.toString() !== viewer._id.toString();

        if (!request || outOfScope) {
            res.status(404).json({ error: "Slot-change request not found" });
            return;
        }

        const [presented] = await presentForStaff([request]);
        res.json({ request: presented });
    } catch (error) {
        next(error);
    }
});

// A pending request a staff member may act on: an Advisor only for their own students.
async function loadStaffRequest(
    viewer: UserDocument,
    id: string,
): Promise<{ request: SlotChangeRequestDocument; student: UserDocument } | null> {
    const request = mongoose.isValidObjectId(id) ? await SlotChangeRequest.findById(id) : null;
    const student = request ? await User.findById(request.studentId) : null;
    if (!request || !student) return null;

    const outOfScope =
        viewer.role === "Advisor" &&
        student.student?.assignedAdvisorId?.toString() !== viewer._id.toString();
    return outOfScope ? null : { request, student };
}

// The student hears the outcome of their request.
async function notifyStudentOfDecision(
    student: UserDocument,
    request: SlotChangeRequestDocument,
): Promise<void> {
    const slot = request.currentSlot;
    const outcome =
        request.status === "approved" && request.response?.replacementSlot
            ? `was approved. Your new slot is ${request.response.replacementSlot.day} ${request.response.replacementSlot.startTime}.`
            : `was ${request.status}.`;

    await Notification.create({
        userId: student._id,
        type: "REQUEST",
        title: `Slot-change request ${request.status}`,
        body: `Your request to change ${request.courseCode} ${request.sessionType} on ${slot.day} ${slot.startTime} ${outcome}`,
        link: { kind: "slot-change-request", id: request._id.toString() },
        dedupeKey: `slot-change-decision:${request._id.toString()}`,
    });
}

function readResponseMessage(value: unknown): string | "too-long" {
    const message = readString(value);
    return message.length > 1000 ? "too-long" : message;
}

/**
 * GET /api/slot-changes/:id/alternatives
 *
 * Req 47: compare the student's current slot with the other slots of the same
 * component, their remaining seats and any clash with the student's timetable.
 */
slotChangeRouter.get("/:id/alternatives", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStaffViewer(viewer)) {
            res.status(403).json({
                error: "Only advisors and coordinators can compare slot alternatives",
            });
            return;
        }

        const loaded = await loadStaffRequest(viewer, String(req.params.id));
        if (!loaded) {
            res.status(404).json({ error: "Slot-change request not found" });
            return;
        }

        res.json(await compareSlots(loaded.request));
    } catch (error) {
        next(error);
    }
});

/**
 * PATCH /api/slot-changes/:id/approve   { replacementSlotId, message? }
 * PATCH /api/slot-changes/:id/reject    { message? }
 *
 * Req 48: an Advisor or Coordinator answers a pending request with an optional
 * note. Approval moves the student to the chosen slot (see approveSlotChange).
 * The schedule stays Ready for Student Review; the student can only accept it
 * once no request is pending.
 */
slotChangeRouter.patch("/:id/:decision", requireAuth, async (req, res, next) => {
    const decision = String(req.params.decision);
    if (decision !== "approve" && decision !== "reject") {
        next();
        return;
    }

    try {
        const viewer = req.user!;
        if (!isStaffViewer(viewer)) {
            res.status(403).json({
                error: "Only advisors and coordinators can answer slot-change requests",
            });
            return;
        }

        const message = readResponseMessage(req.body?.message);
        if (message === "too-long") {
            res.status(400).json({ error: "The response note must be 1000 characters or fewer" });
            return;
        }

        const replacementSlotId = readString(req.body?.replacementSlotId);
        if (decision === "approve" && !replacementSlotId) {
            res.status(400).json({ error: "replacementSlotId is required to approve a request" });
            return;
        }

        const loaded = await loadStaffRequest(viewer, String(req.params.id));
        if (!loaded) {
            res.status(404).json({ error: "Slot-change request not found" });
            return;
        }

        const answered =
            decision === "approve"
                ? await approveSlotChange({
                      requestId: loaded.request._id.toString(),
                      replacementSlotId,
                      message: message || undefined,
                      respondedBy: viewer._id,
                  })
                : await rejectSlotChange({
                      requestId: loaded.request._id.toString(),
                      message: message || undefined,
                      respondedBy: viewer._id,
                  });

        await syncPendingRequestType(loaded.student);
        await notifyStudentOfDecision(loaded.student, answered);

        const [presented] = await presentForStaff([answered]);
        res.json({ request: presented });
    } catch (error) {
        if (error instanceof SlotChangeRefusal) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        next(error);
    }
});
