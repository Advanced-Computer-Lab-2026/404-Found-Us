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

function presentTransaction(entry: InstanceType<typeof WalletTransaction>) {
    const isCredit = entry.source === "refund";
    return {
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

            res.json({
                balance: viewer.student.walletBalance ?? 0,
                currency: "EGP",
                transactions: transactions.map(presentTransaction),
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
