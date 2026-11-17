import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validate } from "../../middleware/validate.js";
import { User } from "../users/User.js";
import {
    ADVISING_SCHEDULE_HISTORY_ACTIONS,
    AdvisingScheduleHistory,
    type IAdvisingScheduleHistory,
} from "./AdvisingScheduleHistory.js";
import { renderScheduleHistoryPdf, type ScheduleHistoryPdfRow } from "./scheduleHistoryPdf.js";

// Req 123: Coordinators and Administrators view the automatically recorded
// history of schedule processing and reopening actions. Read-only: entries are
// written by the process and reopen transactions in advisingSchedule.route.ts.
export const scheduleHistoryRouter = Router();

scheduleHistoryRouter.use(requireAuth, requireRole("Coordinator", "Administrator"));

const EXPORT_LIMIT = 2000;

const daySchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the yyyy-mm-dd format")
    .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00.000`).getTime()), "Not a date");

function isTimeZone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en-GB", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

// Req 124 and 125: the search text, the action type and an inclusive date range.
const filterFields = {
    search: z.string().trim().max(100).default(""),
    action: z.enum(ADVISING_SCHEDULE_HISTORY_ACTIONS).optional(),
    from: daySchema.optional(),
    to: daySchema.optional(),
};
const datesInOrder = (query: { from?: string; to?: string }) =>
    !query.from || !query.to || query.from <= query.to;
const datesOutOfOrder = { message: "from must not be after to", path: ["to"] };

const historyQuerySchema = z
    .object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(10),
        ...filterFields,
    })
    .refine(datesInOrder, datesOutOfOrder);
type HistoryQuery = z.infer<typeof historyQuerySchema>;

const exportQuerySchema = z
    .object({
        ...filterFields,
        // Present when exporting one student's versions.
        studentId: z.string().trim().min(1).max(50).optional(),
        timeZone: z.string().max(60).refine(isTimeZone, "Unknown time zone").optional(),
    })
    .refine(datesInOrder, datesOutOfOrder);
export type HistoryExportQuery = z.infer<typeof exportQuerySchema>;

type HistoryFilters = Pick<HistoryQuery, "search" | "action" | "from" | "to">;
type HistoryEntry = IAdvisingScheduleHistory & { _id: mongoose.Types.ObjectId };
type EntryWithStudent = HistoryEntry & { student?: { fullName: string; email: string } };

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

// Req 124: the action type, and a date range in which both days are included.
function actionAndDates({ action, from, to }: HistoryFilters): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (action) filter.action = action;
    if (from || to) {
        filter.dateTime = {
            ...(from ? { $gte: new Date(`${from}T00:00:00.000`) } : {}),
            ...(to ? { $lte: new Date(`${to}T23:59:59.999`) } : {}),
        };
    }
    return filter;
}

// Entries across all students that pass the filters, each with its student.
// Req 125: the search matches the student's name, ID or email, or the name or
// GUC email of the staff member who processed or reopened the schedule.
function matchingEntries(filters: HistoryFilters): mongoose.PipelineStage[] {
    const pattern = searchPattern(filters.search);
    const stages: mongoose.PipelineStage[] = [
        { $match: actionAndDates(filters) },
        { $unset: "scheduleSnapshot" },
        {
            $lookup: {
                from: User.collection.name,
                localField: "studentRef",
                foreignField: "_id",
                pipeline: [{ $project: { fullName: 1, email: 1 } }],
                as: "student",
            },
        },
        { $unwind: { path: "$student", preserveNullAndEmptyArrays: true } },
    ];
    if (pattern) {
        stages.push({
            $match: {
                $or: [
                    { studentId: pattern },
                    { "student.fullName": pattern },
                    { "student.email": pattern },
                    { staffFullName: pattern },
                    { staffEmail: pattern },
                ],
            },
        });
    }
    return stages;
}

// One student's entries that pass the filters. Here the search matches the
// staff name, email or role, the action, the reopening reason, or a version
// number ("3" or "v3").
function studentEntries(studentId: string, filters: HistoryFilters): Record<string, unknown> {
    const filter: Record<string, unknown> = { studentId, ...actionAndDates(filters) };
    const pattern = searchPattern(filters.search);
    if (pattern) {
        const version = /^v?\s*(\d+)$/i.exec(filters.search);
        filter.$or = [
            { staffFullName: pattern },
            { staffEmail: pattern },
            { staffRole: pattern },
            { action: pattern },
            { reason: pattern },
            ...(version ? [{ scheduleVersion: Number(version[1]) }] : []),
        ];
    }
    return filter;
}

const newestFirst = { dateTime: -1, _id: -1 } as const;

// Global view: one row per student, showing their most recent entry that
// matches the search and filters (their latest entry when there are none).
scheduleHistoryRouter.get("/", validate({ query: historyQuerySchema }), async (req, res, next) => {
    try {
        const query = req.query as unknown as HistoryQuery;
        const pattern = searchPattern(query.search);

        const perStudent: mongoose.PipelineStage[] = [
            ...matchingEntries(query),
            { $sort: newestFirst },
            {
                $group: {
                    _id: "$studentRef",
                    latest: { $first: "$$ROOT" },
                    entryCount: { $sum: 1 },
                    staffNames: { $addToSet: "$staffFullName" },
                    staffEmails: { $addToSet: "$staffEmail" },
                },
            },
        ];

        const [counted] = await AdvisingScheduleHistory.aggregate<{ total: number }>([
            ...perStudent,
            { $count: "total" },
        ]);
        const paging = pagination(query.page, query.pageSize, counted?.total ?? 0);

        const rows = await AdvisingScheduleHistory.aggregate<{
            latest: EntryWithStudent;
            entryCount: number;
            staffNames: string[];
            staffEmails: string[];
        }>([
            ...perStudent,
            { $sort: { "latest.dateTime": -1, "latest._id": -1 } },
            { $skip: (paging.page - 1) * query.pageSize },
            { $limit: query.pageSize },
        ]);

        res.json({
            students: rows.map((row) => ({
                studentId: row.latest.studentId,
                fullName: row.latest.student?.fullName ?? null,
                email: row.latest.student?.email ?? null,
                // How many of the student's entries match.
                entryCount: row.entryCount,
                // True when the search matched a staff member, so the page can
                // open the student on that staff member's versions.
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

// Req 126: every entry that matches the search and filters, one line per
// action, newest first. With a studentId it is that student's versions.
// Returns null when the studentId is not a student.
export async function loadHistoryExport(
    query: HistoryExportQuery,
): Promise<{ rows: ScheduleHistoryPdfRow[]; total: number } | null> {
    const toRow = (entry: HistoryEntry, studentName: string | null): ScheduleHistoryPdfRow => ({
        dateTime: entry.dateTime,
        studentId: entry.studentId,
        studentName,
        action: entry.action,
        scheduleVersion: entry.scheduleVersion,
        staffFullName: entry.staffFullName,
        staffEmail: entry.staffEmail,
        staffRole: entry.staffRole,
        reason: entry.action === "Reopened" ? (entry.reason ?? null) : null,
    });

    if (query.studentId) {
        const student = await User.findOne({ "student.studentId": query.studentId })
            .select("fullName")
            .lean();
        if (!student) return null;

        const filter = studentEntries(query.studentId, query);
        const total = await AdvisingScheduleHistory.countDocuments(filter);
        const entries = await AdvisingScheduleHistory.find(filter)
            .select("-scheduleSnapshot")
            .sort(newestFirst)
            .limit(EXPORT_LIMIT)
            .lean();
        return { rows: entries.map((entry) => toRow(entry, student.fullName)), total };
    }

    const stages = matchingEntries(query);
    const [counted] = await AdvisingScheduleHistory.aggregate<{ total: number }>([
        ...stages,
        { $count: "total" },
    ]);
    const entries = await AdvisingScheduleHistory.aggregate<EntryWithStudent>([
        ...stages,
        { $sort: newestFirst },
        { $limit: EXPORT_LIMIT },
    ]);
    return {
        rows: entries.map((entry) => toRow(entry, entry.student?.fullName ?? null)),
        total: counted?.total ?? 0,
    };
}

scheduleHistoryRouter.get(
    "/export",
    validate({ query: exportQuerySchema }),
    async (req, res, next) => {
        try {
            const query = req.query as unknown as HistoryExportQuery;
            const loaded = await loadHistoryExport(query);
            if (!loaded) {
                res.status(404).json({ error: "Student not found" });
                return;
            }

            const pdf = await renderScheduleHistoryPdf({
                ...loaded,
                filters: [
                    ...(query.studentId ? [`Student: ${query.studentId}`] : []),
                    ...(query.action ? [`Action: ${query.action}`] : []),
                    ...(query.from ? [`From ${query.from}`] : []),
                    ...(query.to ? [`To ${query.to}`] : []),
                    ...(query.search ? [`Search: "${query.search}"`] : []),
                ],
                timeZone: query.timeZone,
            });
            const student = query.studentId ? `-${query.studentId.replace(/[^\w-]/g, "")}` : "";
            const fileName = `schedule-history${student}-${new Date().toISOString().slice(0, 10)}.pdf`;

            res.setHeader("Content-Type", "application/pdf");
            res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
            res.send(pdf);
        } catch (error) {
            next(error);
        }
    },
);

// One student's history, newest first, each entry with the schedule as it was
// at that time.
scheduleHistoryRouter.get<{ studentId: string }>(
    "/students/:studentId",
    validate({ query: historyQuerySchema }),
    async (req, res, next) => {
        try {
            const query = req.query as unknown as HistoryQuery;
            const studentId = req.params.studentId.trim();

            const student = await User.findOne({ "student.studentId": studentId })
                .select("fullName email")
                .lean();
            if (!student) {
                res.status(404).json({ error: "Student not found" });
                return;
            }

            // The student's newest entry overall, so it can be labelled "Latest"
            // even when a search, a filter or a later page hides it.
            const newest = await AdvisingScheduleHistory.findOne({ studentId })
                .sort(newestFirst)
                .select("_id")
                .lean();

            const filter = studentEntries(studentId, query);
            const total = await AdvisingScheduleHistory.countDocuments(filter);
            const paging = pagination(query.page, query.pageSize, total);
            const entries = await AdvisingScheduleHistory.find(filter)
                .sort(newestFirst)
                .skip((paging.page - 1) * query.pageSize)
                .limit(query.pageSize)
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
