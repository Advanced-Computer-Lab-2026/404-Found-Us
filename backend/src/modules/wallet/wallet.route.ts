import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { WalletTransaction } from "./WalletTransaction.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";

export const walletRouter = Router();

const historyQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

/** What a request was for, for the wallet list: "CSEN 401 (4 h)" and its term. */
interface RequestSummary {
    courses: string;
    termName: string | null;
}

/** Req 89: what the money was for, in words, ahead of the technical reference. */
function describe(
    entry: InstanceType<typeof WalletTransaction>,
    request: RequestSummary | undefined,
) {
    const what = request?.courses ? `extra hours ${request.courses}` : "extra hours";
    return entry.source === "refund"
        ? `Refund · ${what}`
        : `Extra hours${request?.courses ? ` · ${request.courses}` : ""}`;
}

function presentTransaction(
    entry: InstanceType<typeof WalletTransaction>,
    requests: Map<string, RequestSummary>,
) {
    const isCredit = entry.source === "refund";
    const request = entry.requestId ? requests.get(String(entry.requestId)) : undefined;
    return {
        description: describe(entry, request),
        termName: request?.termName ?? null,
        id: entry._id,
        type: isCredit ? "credit" : "debit",
        source: entry.source,
        amount: entry.amount,
        date: entry.occurredAt,
        reference: entry.reference,
        referenceKind: entry.referenceKind,
        requestId: entry.requestId ?? null,
        paymentId: entry.paymentId ?? null,
        balanceAfter: entry.balanceAfter,
    };
}

walletRouter.get(
    "/",
    requireAuth,
    validate({ query: historyQuerySchema }),
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            const normalBachelor =
                viewer.role === "Normal Student" &&
                (await ExtraHoursRequest.exists({
                    student: viewer._id,
                    normalScheduleTemplate: { $exists: true },
                }));
            if ((viewer.role !== "Advising Student" && !normalBachelor) || !viewer.student) {
                res.status(403).json({
                    error: "Wallet access requires an advising account or normal-student bachelor-course charges",
                });
                return;
            }

            const { page, pageSize } = req.query as unknown as {
                page: number;
                pageSize: number;
            };
            const filter = { userId: viewer._id };
            const total = await WalletTransaction.countDocuments(filter);
            const totalPages = Math.max(1, Math.ceil(total / pageSize));
            const currentPage = Math.min(page, totalPages);

            const transactions = await WalletTransaction.find(filter)
                .sort({ occurredAt: -1, _id: -1 })
                .skip((currentPage - 1) * pageSize)
                .limit(pageSize);

            // One lookup for the page's requests: their courses and term, for the description.
            const requestIds = transactions.flatMap((entry) =>
                entry.requestId ? [entry.requestId] : [],
            );
            const requestDocs = requestIds.length
                ? await ExtraHoursRequest.find({ _id: { $in: requestIds }, student: viewer._id })
                      .select("courses term")
                      .populate<{
                          courses: { course: { courseCode: string } | null; hours: number }[];
                      }>("courses.course", "courseCode")
                      .populate<{ term: { name: string } | null }>("term", "name")
                : [];
            const requests = new Map<string, RequestSummary>(
                requestDocs.map((doc) => [
                    String(doc._id),
                    {
                        courses: doc.courses
                            .map((line) =>
                                line.course ? `${line.course.courseCode} (${line.hours} h)` : null,
                            )
                            .filter(Boolean)
                            .join(", "),
                        termName: doc.term?.name ?? null,
                    },
                ]),
            );

            res.json({
                balance: viewer.student.walletBalance ?? 0,
                currency: "EGP",
                transactions: transactions.map((entry) => presentTransaction(entry, requests)),
                pagination: {
                    page: currentPage,
                    pageSize,
                    total,
                    totalPages,
                },
            });
        } catch (error) {
            next(error);
        }
    },
);
