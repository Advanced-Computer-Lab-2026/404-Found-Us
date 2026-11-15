import { Router } from "express";
import { z } from "zod";
import type { Types } from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, DeferredCharge, StudentInstallment } from "./PaymentRecord.js";
import { PaymentError } from "./payment.service.js";
import { isValidObjectId } from "mongoose";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
export const financialRecordRouter = Router();

interface PopulatedRecord {
    _id: Types.ObjectId;
    student: {
        _id: Types.ObjectId;
        fullName: string;
        student?: { studentId?: string };
    } | null;
    request: Types.ObjectId;
    method: "Wallet" | "Stripe" | "Deferred";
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

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const ID_TAIL = /^[0-9a-f]{8}$/i;

// Req 99: search across student ID, request ID, transaction / payment / deferred-charge / refund references.
async function searchFilter(term: string) {
    const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const or: Record<string, unknown>[] = [
        { reference: pattern },
        { gatewayTransactionId: pattern },
    ];

    const students = await User.find({ "student.studentId": pattern }).select("_id").lean();
    if (students.length) or.push({ student: { $in: students.map((s) => s._id) } });

    if (OBJECT_ID.test(term)) {
        or.push({ request: term }, { _id: term });
        const charges = await DeferredCharge.find({ _id: term }).select("payment").lean();
        if (charges.length) or.push({ _id: { $in: charges.map((c) => c.payment) } });
    }

    // The table shows only the last 8 characters of the request ID.
    if (ID_TAIL.test(term)) {
        const requests = await ExtraHoursRequest.find({
            $expr: {
                $regexMatch: { input: { $toString: "$_id" }, regex: `${term}$`, options: "i" },
            },
        })
            .select("_id")
            .lean();
        if (requests.length) or.push({ request: { $in: requests.map((r) => r._id) } });
    }

    // Refund reference: REV-<payment ID>
    if (/^REV-/i.test(term) && OBJECT_ID.test(term.slice(4))) or.push({ _id: term.slice(4) });

    return { $or: or };
}

// Req 100: status, settlement option and date range.
function optionFilters(q: {
    status?: string;
    settlementOption?: string;
    from?: string;
    to?: string;
}) {
    const clauses: Record<string, unknown>[] = [];

    // A reversed payment keeps its old status, so Refunded / Cancelled come from `reversal`.
    if (q.status === "Refunded")
        clauses.push({ "reversal.kind": "Wallet Refund", "reversal.reversedAt": { $ne: null } });
    else if (q.status === "Deferred Charge Cancelled")
        clauses.push({
            "reversal.kind": "Deferred Cancellation",
            "reversal.reversedAt": { $ne: null },
        });
    else if (q.status) clauses.push({ status: q.status, "reversal.reversedAt": null });

    if (q.settlementOption === "Pay Now") clauses.push({ method: { $in: ["Wallet", "Stripe"] } });
    if (q.settlementOption === "Next Installment") clauses.push({ method: "Deferred" });

    // Same date the table shows: settledAt, falling back to createdAt.
    if (q.from || q.to) {
        const date = { $ifNull: ["$settledAt", "$createdAt"] };
        const range: Record<string, unknown>[] = [];
        if (q.from) range.push({ $gte: [date, new Date(`${q.from}T00:00:00.000Z`)] });
        if (q.to) range.push({ $lte: [date, new Date(`${q.to}T23:59:59.999Z`)] });
        clauses.push({ $expr: { $and: range } });
    }
    return clauses;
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
                search: z.string().trim().max(100).optional(),
                status: z
                    .enum(["Pending", "Paid", "Deferred", "Failed", "Cancelled", "Refunded", "Deferred Charge Cancelled"])
                    .optional(),
                settlementOption: z.enum(["Pay Now", "Next Installment"]).optional(),
                from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
                to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
            })
            .safeParse(req.query);
        if (!query.success) throw new PaymentError(400, "Invalid financial records page");
        const clauses = optionFilters(query.data);
        if (query.data.search) clauses.push(await searchFilter(query.data.search));
        const filter = clauses.length ? { $and: clauses } : {};        const total = await PaymentRecord.countDocuments(filter);
        const totalPages = Math.max(1, Math.ceil(total / query.data.pageSize));
        const page = Math.min(query.data.page, totalPages);

        const records = (await PaymentRecord.find(filter)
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
interface DetailRecord extends Omit<PopulatedRecord, "student" | "reversal"> {
    student: { fullName: string; email: string; student?: { studentId?: string } } | null;
    installment?: Types.ObjectId;
    reviewIssue?: string;
    reversal?: { kind?: string; amountCents?: number; reason?: string; reversedAt?: Date };
}

// Req 101: one financial record opened from the results.
financialRecordRouter.get("/:id", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators and administrators can view financial records",
            });
            return;
        }
        const id = String(req.params.id);
        if (!isValidObjectId(id)) throw new PaymentError(400, "Invalid record ID");

        const payment = (await PaymentRecord.findById(id)
            .populate("student", "fullName email student.studentId")
            .lean()) as unknown as DetailRecord | null;
        if (!payment) throw new PaymentError(404, "Financial record not found");

        const [request, charge] = await Promise.all([
            ExtraHoursRequest.findById(payment.request).lean(),
            DeferredCharge.findOne({ payment: payment._id }).lean(),
        ]);
        const [term, installment, courses] = await Promise.all([
            request ? AcademicTerm.findById(request.term).lean() : null,
            payment.installment ? StudentInstallment.findById(payment.installment).lean() : null,
            request
                ? Course.find({ _id: { $in: request.courses.map((line) => line.course) } }).lean()
                : [],
        ]);

        const deferred = payment.method === "Deferred";
        res.json({
            record: {
                _id: String(payment._id),
                student: payment.student
                    ? {
                          fullName: payment.student.fullName,
                          email: payment.student.email,
                          studentId: payment.student.student?.studentId ?? null,
                      }
                    : null,
                requestId: String(payment.request),
                status: displayStatus(payment as unknown as PopulatedRecord),
                settlementOption: deferred ? "Next Installment" : "Pay Now",
                method: payment.method,
                amountCents: payment.amountCents,
                referenceKind: deferred ? "Deferred charge" : "Transaction",
                reference: deferred
                    ? charge
                        ? String(charge._id)
                        : payment.reference
                    : (payment.gatewayTransactionId ?? payment.reference),
                paymentReference: payment.reference,
                relevantDate: payment.settledAt ?? payment.createdAt,
                term: term?.name ?? null,
                installment: installment
                    ? { label: installment.label, dueAt: installment.dueAt }
                    : null,
                deferredChargeStatus: charge?.status ?? null,
                reviewIssue: payment.reviewIssue ?? null,
                reversal: payment.reversal?.reversedAt
                    ? {
                          kind: payment.reversal.kind ?? null,
                          amountCents: payment.reversal.amountCents ?? null,
                          reason: payment.reversal.reason ?? null,
                          reversedAt: payment.reversal.reversedAt,
                      }
                    : null,
                courses: (request?.courses ?? []).map((line) => {
                    const course = courses.find((c) => String(c._id) === String(line.course));
                    return {
                        code: course?.courseCode ?? "Unavailable",
                        name: course?.courseName ?? "Course no longer in catalogue",
                        extraHours: line.hours,
                        rate: line.pricePerHour,
                        subtotal: line.subtotal,
                    };
                }),
            },
        });
    } catch (error) {
        next(error);
    }
});