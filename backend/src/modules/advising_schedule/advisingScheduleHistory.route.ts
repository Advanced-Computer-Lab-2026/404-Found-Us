import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validate } from "../../middleware/validate.js";
import { User } from "../users/User.js";
import {
    AdvisingScheduleHistory,
    type IAdvisingScheduleHistory,
} from "./AdvisingScheduleHistory.js";

// Req 123: Coordinators and Administrators view the automatically recorded
// history of schedule processing and reopening actions. Read-only: entries are
// written by the process and reopen transactions in advisingSchedule.route.ts.
export const scheduleHistoryRouter = Router();

scheduleHistoryRouter.use(requireAuth, requireRole("Coordinator", "Administrator"));

const historyQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    search: z.string().trim().max(100).default(""),
});
type HistoryQuery = z.infer<typeof historyQuerySchema>;

type HistoryEntry = IAdvisingScheduleHistory & { _id: mongoose.Types.ObjectId };

// Search text is matched literally, so characters like "." or "(" are not
// treated as regex syntax.
function searchPattern(search: string): RegExp | null {
    return search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
}

function presentEntry(entry: HistoryEntry) {
    return {
        id: String(entry._id),
        studentId: entry.studentId,
        action: entry.action,
        scheduleVersion: entry.scheduleVersion,
        // Only reopening has a reason.
        reason: entry.action === "Reopened" ? (entry.reason ?? null) : null,
        staffFullName: entry.staffFullName,
        staffEmail: entry.staffEmail,
        staffRole: entry.staffRole,
        dateTime: entry.dateTime,
    };
}

function pagination(page: number, pageSize: number, total: number) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { page: Math.min(page, totalPages), pageSize, total, totalPages };
}

// Global view: one row per student, showing their most recent history entry.
// Req 125: search matches the student's name, ID or email, or the name or GUC
// email of any staff member who processed or reopened that student's schedule.
scheduleHistoryRouter.get("/", validate({ query: historyQuerySchema }), async (req, res, next) => {
    try {
        const { page, pageSize, search } = req.query as unknown as HistoryQuery;
        const pattern = searchPattern(search);

        const latestPerStudent: mongoose.PipelineStage[] = [
            { $unset: "scheduleSnapshot" },
            { $sort: { dateTime: -1, _id: -1 } },
            {
                $group: {
                    _id: "$studentRef",
                    latest: { $first: "$$ROOT" },
                    entryCount: { $sum: 1 },
                    // Every staff member in the student's history, so a search
                    // also finds older actions, not only the latest one.
                    staffNames: { $addToSet: "$staffFullName" },
                    staffEmails: { $addToSet: "$staffEmail" },
                },
            },
            {
                $lookup: {
                    from: User.collection.name,
                    localField: "_id",
                    foreignField: "_id",
                    pipeline: [{ $project: { fullName: 1, email: 1 } }],
                    as: "student",
                },
            },
            { $unwind: { path: "$student", preserveNullAndEmptyArrays: true } },
        ];
        if (pattern) {
            latestPerStudent.push({
                $match: {
                    $or: [
                        { "latest.studentId": pattern },
                        { "student.fullName": pattern },
                        { "student.email": pattern },
                        { staffNames: pattern },
                        { staffEmails: pattern },
                    ],
                },
            });
        }

        const [counted] = await AdvisingScheduleHistory.aggregate<{ total: number }>([
            ...latestPerStudent,
            { $count: "total" },
        ]);
        const paging = pagination(page, pageSize, counted?.total ?? 0);

        const rows = await AdvisingScheduleHistory.aggregate<{
            latest: HistoryEntry;
            entryCount: number;
            staffNames: string[];
            staffEmails: string[];
            student?: { fullName: string; email: string };
        }>([
            ...latestPerStudent,
            { $sort: { "latest.dateTime": -1, "latest._id": -1 } },
            { $skip: (paging.page - 1) * pageSize },
            { $limit: pageSize },
        ]);

        res.json({
            students: rows.map((row) => ({
                studentId: row.latest.studentId,
                fullName: row.student?.fullName ?? null,
                email: row.student?.email ?? null,
                entryCount: row.entryCount,
                // True when the search matched a staff member in the history, so
                // the page can open the student on the matching versions.
                matchedStaff: pattern
                    ? [...row.staffNames, ...row.staffEmails].some((value) => pattern.test(value))
                    : false,
                latest: presentEntry(row.latest),
            })),
            pagination: paging,
        });
    } catch (error) {
        next(error);
    }
});

// One student's history, newest first, each entry with the schedule as it was
// at that time. Search matches the staff name, email or role, the action, the
// reopening reason, or a version number ("3" or "v3").
scheduleHistoryRouter.get<{ studentId: string }>(
    "/students/:studentId",
    validate({ query: historyQuerySchema }),
    async (req, res, next) => {
        try {
            const { page, pageSize, search } = req.query as unknown as HistoryQuery;
            const studentId = req.params.studentId.trim();

            const student = await User.findOne({ "student.studentId": studentId })
                .select("fullName email")
                .lean();
            if (!student) {
                res.status(404).json({ error: "Student not found" });
                return;
            }

            // The student's newest entry overall, so it can be labelled "Latest"
            // even when a search or a later page hides it.
            const newest = await AdvisingScheduleHistory.findOne({ studentId })
                .sort({ dateTime: -1, _id: -1 })
                .select("_id")
                .lean();

            const filter: Record<string, unknown> = { studentId };
            const pattern = searchPattern(search);
            if (pattern) {
                const version = /^v?\s*(\d+)$/i.exec(search);
                filter.$or = [
                    { staffFullName: pattern },
                    { staffEmail: pattern },
                    { staffRole: pattern },
                    { action: pattern },
                    { reason: pattern },
                    ...(version ? [{ scheduleVersion: Number(version[1]) }] : []),
                ];
            }

            const total = await AdvisingScheduleHistory.countDocuments(filter);
            const paging = pagination(page, pageSize, total);
            const entries = await AdvisingScheduleHistory.find(filter)
                .sort({ dateTime: -1, _id: -1 })
                .skip((paging.page - 1) * pageSize)
                .limit(pageSize)
                .lean();

            res.json({
                student: { studentId, fullName: student.fullName, email: student.email },
                latestEntryId: newest ? String(newest._id) : null,
                entries: entries.map((entry) => ({
                    ...presentEntry(entry),
                    // null on entries recorded before the schedule copy was kept.
                    schedule: entry.scheduleSnapshot
                        ? {
                              registeredCourses: entry.scheduleSnapshot.registeredCourses ?? [],
                              meetings: entry.scheduleSnapshot.meetings ?? [],
                          }
                        : null,
                })),
                pagination: paging,
            });
        } catch (error) {
            next(error);
        }
    },
);
