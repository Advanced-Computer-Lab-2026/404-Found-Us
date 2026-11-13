import { Router } from "express";
import { z } from "zod";
import type { Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { PaymentRecord, DeferredCharge } from "./PaymentRecord.js";
import { PaymentError } from "./payment.service.js";

export const financialRecordRouter = Router();

interface PopulatedRecord {
    _id: Types.ObjectId;
    student: {
        _id: Types.ObjectId;
        fullName: string;
        student?: { studentId?: string };
    } | null;
    request: Types.ObjectId;
    method: "Wallet" | "Paymob" | "Deferred";
    status: "Pending" | "Paid" | "Deferred" | "Failed" | "Cancelled";
    amountCents: number;
    reference: string;
    gatewayTransactionId?: string;
    settledAt?: Date;
    createdAt: Date;
    reversal?: { kind?: "Wallet Refund" | "Deferred Cancellation"; reversedAt?: Date };
}

// Req 98: a reversed payment keeps its old status, so the list shows the reversal instead.
function displayStatus(record: PopulatedRecord) {
    if (record.reversal?.reversedAt)
        return record.reversal.kind === "Wallet Refund" ? "Refunded" : "Deferred Charge Cancelled";
    return record.status;
}

// Req 98: Coordinator / Administrator view a list of extra-hours financial records.
financialRecordRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators and administrators can view financial records",
            });
            return;
        }

        const query = z
            .object({
                page: z.coerce.number().int().min(1).default(1),
                pageSize: z.coerce.number().int().min(1).max(50).default(10),
            })
            .safeParse(req.query);
        if (!query.success) throw new PaymentError(400, "Invalid financial records page");

        const total = await PaymentRecord.countDocuments({});
        const totalPages = Math.max(1, Math.ceil(total / query.data.pageSize));
        const page = Math.min(query.data.page, totalPages);

        const records = (await PaymentRecord.find({})
            .populate("student", "fullName student.studentId")
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * query.data.pageSize)
            .limit(query.data.pageSize)
            .lean()) as unknown as PopulatedRecord[];

        const charges = await DeferredCharge.find({
            payment: { $in: records.map((record) => record._id) },
        })
            .select("payment")
            .lean();
        const chargeByPayment = new Map(charges.map((c) => [String(c.payment), String(c._id)]));

        res.json({
            records: records.map((record) => {
                const chargeId = chargeByPayment.get(String(record._id));
                const deferred = record.method === "Deferred";
                return {
                    _id: String(record._id),
                    student: record.student
                        ? {
                              _id: String(record.student._id),
                              fullName: record.student.fullName,
                              studentId: record.student.student?.studentId ?? null,
                          }
                        : null,
                    requestId: String(record.request),
                    amountCents: record.amountCents,
                    method: record.method,
                    settlementOption: deferred ? "Next Installment" : "Pay Now",
                    referenceKind: deferred ? "Deferred charge" : "Transaction",
                    reference: deferred
                        ? (chargeId ?? record.reference)
                        : (record.gatewayTransactionId ?? record.reference),
                    paymentReference: record.reference,
                    relevantDate: record.settledAt ?? record.createdAt,
                    status: displayStatus(record),
                };
            }),
            pagination: { page, pageSize: query.data.pageSize, total, totalPages },
        });
    } catch (error) {
        next(error);
    }
});