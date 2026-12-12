import { Router } from "express";
import type { PipelineStage } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import AnalyticsQuery from "./AnalyticsQuery.js";
import { User } from "../users/User.js";

const router = Router();
const askerRoles = ["Administrator", "Coordinator", "Advisor"] as const;
type AskerRole = (typeof askerRoles)[number];

type QueryLogGroup = {
    question: string;
    timesAsked: number;
    answeredCount: number;
    lastAskedAt: Date;
    metrics: (string | null)[];
    askers: { id: string; role: AskerRole }[];
};

function parseUtcDay(value: unknown): Date | undefined {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) {
        return date;
    }
}

function escapeSearch(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseLogFilters({ role, from, to, search }: { role?: unknown; from?: unknown; to?: unknown; search?: unknown }) {
    if (role !== undefined && !askerRoles.some((allowed) => allowed === role)) {
        return { error: "Invalid asker role" } as const;
    }

    if (search !== undefined && typeof search !== "string") {
        return { error: "Search must be text" } as const;
    }
    const searchText = typeof search === "string" ? search.trim() : "";

    const fromDay = parseUtcDay(from);
    const toDay = parseUtcDay(to);
    if ((from !== undefined && !fromDay) || (to !== undefined && !toDay)) {
        return { error: "Dates must use YYYY-MM-DD" } as const;
    }
    if (fromDay && toDay && fromDay > toDay) {
        return { error: "From date must be on or before the to date" } as const;
    }

    const createdAt: { $gte?: Date; $lt?: Date } = {};
    if (fromDay) createdAt.$gte = fromDay;
    if (toDay) {
        toDay.setUTCDate(toDay.getUTCDate() + 1);
        createdAt.$lt = toDay;
    }

    return {
        filters: {
            ...(typeof role === "string" && { askedByRole: role }),
            ...(searchText && { question: { $regex: new RegExp(escapeSearch(searchText), "i") } }),
            ...(createdAt.$gte || createdAt.$lt ? { createdAt } : {}),
        },
    };
}

const questionIssueGroups: PipelineStage.Group = {
    $group: {
        _id: "$question",
        incorrect: {
            $sum: { $cond: [{ $and: [
                { $eq: ["$answered", true] },
                { $eq: [{ $type: "$reportedIncorrectAt" }, "date"] },
                { $ne: [{ $ifNull: ["$feedbackReason", null] }, "other"] },
            ] }, 1, 0] },
        },
        other: {
            $sum: { $cond: [{ $and: [
                { $eq: [{ $type: "$reportedIncorrectAt" }, "date"] },
                { $eq: ["$feedbackReason", "other"] },
            ] }, 1, 0] },
        },
    },
};

const noMetricFilters = {
    noMetricMatched: true,
    answered: false,
    $or: [{ metric: null }, { metric: "" }],
};

const repeatedNoMetricQuestions: (PipelineStage.Match | PipelineStage.Group | PipelineStage.Lookup)[] = [
    { $match: noMetricFilters },
    { $group: { _id: "$question" } },
    // The lookup checks the whole collection, including asks outside the current filters.
    { $lookup: {
        from: AnalyticsQuery.collection.name,
        localField: "_id",
        foreignField: "question",
        pipeline: [{ $limit: 2 }, { $project: { _id: 1 } }],
        as: "history",
    } },
    { $match: { "history.1": { $exists: true } } },
];

router.get("/query-log", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const { role, answered, from, to } = req.query;

        if (answered !== undefined && answered !== "true" && answered !== "false") {
            res.status(400).json({ error: "Answered must be true or false" });
            return;
        }

        const parsed = parseLogFilters({ role, from, to });
        if ("error" in parsed) {
            res.status(400).json(parsed);
            return;
        }

        const filters = {
            ...parsed.filters,
            ...(answered !== undefined && { answered: answered === "true" }),
        };

        const groups = await AnalyticsQuery.aggregate<QueryLogGroup>([
            { $match: filters },
            {
                $group: {
                    _id: "$question",
                    timesAsked: { $sum: 1 },
                    answeredCount: { $sum: { $cond: ["$answered", 1, 0] } },
                    lastAskedAt: { $max: "$createdAt" },
                    metrics: { $addToSet: "$metric" },
                    askers: { $addToSet: { id: { $toString: "$askedBy" }, role: "$askedByRole" } },
                },
            },
            { $sort: { lastAskedAt: -1, _id: 1 } },
            {
                $project: {
                    _id: 0,
                    question: "$_id",
                    timesAsked: 1,
                    answeredCount: 1,
                    lastAskedAt: 1,
                    metrics: 1,
                    askers: 1,
                },
            },
        ]);

        const rows = groups.map(({ askers, metrics, ...group }) => ({
            ...group,
            status: group.answeredCount === 0
                ? "unanswered"
                : group.answeredCount === group.timesAsked ? "answered" : "mixed",
            metrics: metrics.filter((metric): metric is string => typeof metric === "string").sort(),
            askedBy: askerRoles
                .map((role) => ({ role, users: askers.filter((asker) => asker.role === role).length }))
                .filter(({ users }) => users > 0),
        }));

        res.json({ rows });
    } catch (error) {
        next(error);
    }
});

router.get("/query-log/summary", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const parsed = parseLogFilters(req.query);
        if ("error" in parsed) {
            res.status(400).json(parsed);
            return;
        }

        type Summary = {
            issues: { incorrectQuestions: number; otherQuestions: number }[];
            noMetric: { count: number }[];
            byRole: { role: AskerRole; submissions: number; distinctAskers: number }[];
        };

        const [summary] = await AnalyticsQuery.aggregate<Summary>([
            { $match: parsed.filters },
            { $facet: {
                issues: [
                    questionIssueGroups,
                    { $group: {
                        _id: null,
                        incorrectQuestions: { $sum: { $cond: [{ $gt: ["$incorrect", 0] }, 1, 0] } },
                        otherQuestions: { $sum: { $cond: [{ $gt: ["$other", 0] }, 1, 0] } },
                    } },
                    { $project: { _id: 0 } },
                ],
                noMetric: [...repeatedNoMetricQuestions, { $count: "count" }],
                byRole: [
                    { $group: { _id: { role: "$askedByRole", asker: "$askedBy" }, submissions: { $sum: 1 } } },
                    { $group: { _id: "$_id.role", submissions: { $sum: "$submissions" }, distinctAskers: { $sum: 1 } } },
                    { $sort: { _id: 1 } },
                    { $project: { _id: 0, role: "$_id", submissions: 1, distinctAskers: 1 } },
                ],
            } },
        ]);

        res.json({
            incorrectQuestions: summary?.issues[0]?.incorrectQuestions ?? 0,
            noMetricQuestions: summary?.noMetric[0]?.count ?? 0,
            otherQuestions: summary?.issues[0]?.otherQuestions ?? 0,
            byRole: summary?.byRole ?? [],
        });
    } catch (error) {
        next(error);
    }
});

router.get("/query-log/submissions", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const parsed = parseLogFilters(req.query);
        if ("error" in parsed) {
            res.status(400).json(parsed);
            return;
        }

        const section = req.query.section ?? "activity";
        const requestedPage = req.query.page ?? "1";
        if (section !== "activity" && section !== "incorrect" && section !== "no-metric" && section !== "other") {
            res.status(400).json({ error: "Invalid question log section" });
            return;
        }
        if (typeof requestedPage !== "string" || !/^[1-9]\d{0,7}$/u.test(requestedPage)) {
            res.status(400).json({ error: "Page must be a positive integer" });
            return;
        }

        let filters: PipelineStage.Match["$match"] = parsed.filters;
        if (section === "incorrect") {
            filters = {
                ...filters,
                answered: true,
                reportedIncorrectAt: { $type: "date" },
                feedbackReason: { $ne: "other" },
            };
        } else if (section === "other") {
            filters = { ...filters, reportedIncorrectAt: { $type: "date" }, feedbackReason: "other" };
        } else if (section === "no-metric") {
            const repeated = await AnalyticsQuery.aggregate<{ _id: string }>([
                { $match: filters },
                ...repeatedNoMetricQuestions,
                { $project: { _id: 1 } },
            ]);
            filters = {
                ...filters,
                question: { $in: repeated.map(({ _id }) => _id) },
                ...noMetricFilters,
            };
        }

        const page = Number(requestedPage);
        const pageSize = 10;
        const [result] = await AnalyticsQuery.aggregate([
            { $match: filters },
            { $facet: {
                total: [{ $count: "count" }],
                rows: [
                    { $sort: { createdAt: -1, _id: -1 } },
                    { $skip: (page - 1) * pageSize },
                    { $limit: pageSize },
                    { $lookup: {
                        from: User.collection.name,
                        localField: "askedBy",
                        foreignField: "_id",
                        as: "asker",
                    } },
                    { $project: {
                        _id: 0,
                        id: { $toString: "$_id" },
                        question: 1,
                        answerText: { $ifNull: ["$answerText", null] },
                        answered: 1,
                        metric: { $ifNull: ["$metric", null] },
                        noMetricMatched: { $ifNull: ["$noMetricMatched", false] },
                        reportedIncorrectAt: { $ifNull: ["$reportedIncorrectAt", null] },
                        feedbackReason: { $ifNull: ["$feedbackReason", null] },
                        feedbackComment: { $ifNull: ["$feedbackComment", null] },
                        askedByName: { $ifNull: [{ $arrayElemAt: ["$asker.fullName", 0] }, null] },
                        askedByRole: 1,
                        createdAt: 1,
                    } },
                ],
            } },
        ]);

        res.json({ rows: result?.rows ?? [], total: result?.total[0]?.count ?? 0, pageSize });
    } catch (error) {
        next(error);
    }
});

export default router;
