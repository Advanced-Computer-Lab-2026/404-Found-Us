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
import { exportDateFormat, renderTablePdf } from "../advising_schedule/scheduleHistoryPdf.js";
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

// Req 98: the transaction reference, or for a deferred settlement the deferred-charge ID.
// One place, so the list, the export and the details always agree.
function referenceOf(
    record: Pick<PopulatedRecord, "method" | "reference" | "gatewayTransactionId">,
    chargeId: string | undefined,
) {
    const deferred = record.method === "Deferred";
    return {
        settlementOption: deferred ? "Next Installment" : "Pay Now",
        referenceKind: deferred ? "Deferred charge" : "Transaction",
        reference: deferred
            ? (chargeId ?? record.reference)
            : (record.gatewayTransactionId ?? record.reference),
    } as const;
}

/** A valid IANA zone, or undefined; an unknown zone would make Intl throw. */
function knownTimeZone(timeZone: string | undefined) {
    if (!timeZone) return undefined;
    try {
        new Intl.DateTimeFormat("en-GB", { timeZone });
        return timeZone;
    } catch {
        return undefined;
    }
}

/**
 * The instant a calendar day starts in a time zone. Req 100's date filter is the day
 * the viewer sees in the table; reading it as a UTC day put records near midnight
 * on the wrong day (Cairo is UTC+2/+3).
 */
function dayStartIn(day: string, timeZone: string | undefined): Date {
    const utcMidnight = new Date(`${day}T00:00:00.000Z`);
    if (!timeZone) return utcMidnight;
    // How far the zone's clock is ahead of UTC at that moment.
    const zoneOffset = (at: Date) => {
        const parts = Object.fromEntries(
            new Intl.DateTimeFormat("en-US", {
                timeZone,
                hourCycle: "h23",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
            })
                .formatToParts(at)
                .map((part) => [part.type, part.value]),
        );
        const asUtc = Date.UTC(
            Number(parts.year),
            Number(parts.month) - 1,
            Number(parts.day),
            Number(parts.hour),
            Number(parts.minute),
            Number(parts.second),
        );
        return asUtc - at.getTime();
    };
    const guess = new Date(utcMidnight.getTime() - zoneOffset(utcMidnight));
    // Checked again at the guess, in case a daylight-saving change falls in between.
    return new Date(utcMidnight.getTime() - zoneOffset(guess));
}

function addDays(day: string, days: number) {
    const date = new Date(`${day}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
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
    timeZone?: string;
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

    if (q.settlementOption === "Pay Now") clauses.push({ method: { $in: ["Wallet", "Paymob"] } });
    if (q.settlementOption === "Next Installment") clauses.push({ method: "Deferred" });

    // Same date the table shows: settledAt, falling back to createdAt, as whole days
    // in the viewer's time zone.
    if (q.from || q.to) {
        const date = { $ifNull: ["$settledAt", "$createdAt"] };
        const zone = knownTimeZone(q.timeZone);
        const range: Record<string, unknown>[] = [];
        if (q.from) range.push({ $gte: [date, dayStartIn(q.from, zone)] });
        if (q.to) range.push({ $lt: [date, dayStartIn(addDays(q.to, 1), zone)] });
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
                timeZone: z.string().trim().max(64).optional(),
            })
            .safeParse(req.query);
        if (!query.success) throw new PaymentError(400, "Invalid financial records page");
        const clauses = optionFilters(query.data);
        if (query.data.search) clauses.push(await searchFilter(query.data.search));
        const filter = clauses.length ? { $and: clauses } : {};
        const total = await PaymentRecord.countDocuments(filter);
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
                    ...referenceOf(record, chargeByPayment.get(String(record._id))),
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

// Req 127: as many records as Req 126 exports.
const EXPORT_LIMIT = 2000;

// Widths add up to the landscape A4 content width (770pt).
const EXPORT_COLUMNS = [
    { label: "Date", width: 76 },
    { label: "Student ID", width: 66 },
    { label: "Student", width: 130 },
    { label: "Request ID", width: 140 },
    { label: "Amount", width: 76 },
    { label: "Settlement", width: 80 },
    { label: "Reference", width: 132 },
    { label: "Status", width: 70 },
] as const;

// Req 127: every record matching the search and filters (Req 99-100) as a PDF.
// Declared before "/:id" so "export" is not read as a record ID.
financialRecordRouter.get("/export", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators and administrators can export financial records",
            });
            return;
        }

        const query = z
            .object({
                search: z.string().trim().max(100).optional(),
                status: z
                    .enum(["Pending", "Paid", "Deferred", "Failed", "Cancelled", "Refunded", "Deferred Charge Cancelled"])
                    .optional(),
                settlementOption: z.enum(["Pay Now", "Next Installment"]).optional(),
                from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
                to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
                timeZone: z.string().trim().max(64).optional(),
            })
            .safeParse(req.query);
        if (!query.success) throw new PaymentError(400, "Invalid financial records export");

        const clauses = optionFilters(query.data);
        if (query.data.search) clauses.push(await searchFilter(query.data.search));
        const filter = clauses.length ? { $and: clauses } : {};

        const [total, records] = await Promise.all([
            PaymentRecord.countDocuments(filter),
            PaymentRecord.find(filter)
                .populate("student", "fullName student.studentId")
                .sort({ createdAt: -1, _id: -1 })
                .limit(EXPORT_LIMIT)
                .lean() as unknown as Promise<PopulatedRecord[]>,
        ]);
        const charges = await DeferredCharge.find({
            payment: { $in: records.map((record) => record._id) },
        })
            .select("payment")
            .lean();
        const chargeByPayment = new Map(charges.map((c) => [String(c.payment), String(c._id)]));

        // An unknown zone falls back to the server's zone.
        const timeZone = knownTimeZone(query.data.timeZone);
        const formatDate = exportDateFormat(timeZone, false);
        const { search, settlementOption, status, from, to } = query.data;

        const pdf = await renderTablePdf({
            title: "Financial records",
            subtitle: "Extra-hours payments, deferred charges and reversals",
            columns: EXPORT_COLUMNS,
            // Same values the table shows (see GET /).
            rows: records.map((record) => {
                const { settlementOption, referenceKind, reference } = referenceOf(
                    record,
                    chargeByPayment.get(String(record._id)),
                );
                return [
                    formatDate.format(record.settledAt ?? record.createdAt),
                    record.student?.student?.studentId ?? "-",
                    record.student?.fullName ?? "-",
                    String(record.request),
                    `EGP ${(record.amountCents / 100).toFixed(2)}`,
                    settlementOption,
                    `${referenceKind}: ${reference}`,
                    displayStatus(record),
                ];
            }),
            total,
            unit: ["record", "records"],
            filters: [
                ...(search ? [`Search: "${search}"`] : []),
                ...(settlementOption ? [`Settlement: ${settlementOption}`] : []),
                ...(status ? [`Status: ${status}`] : []),
                // The page's date filter sends the same day as from and to.
                ...(from && from === to ? [`Date: ${from}`] : []),
                ...(from && from !== to ? [`From ${from}`] : []),
                ...(to && from !== to ? [`To ${to}`] : []),
            ],
            emptyText: "No financial records match.",
            timeZone,
        });

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="financial-records-${new Date().toISOString().slice(0, 10)}.pdf"`,
        );
        res.send(pdf);
    } catch (error) {
        next(error);
    }
});

interface DetailRecord extends Omit<PopulatedRecord, "student" | "reversal"> {
    student: { fullName: string; email: string; student?: { studentId?: string } } | null;
    installment?: Types.ObjectId;
    reviewIssue?: string;
    active?: boolean;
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

        // Req 102: whether this settlement can be refunded (paid) or cancelled (deferred).
        // The same checks the reversal makes first; it checks everything again,
        // processed schedules included, when it runs.
        const reversed = Boolean(payment.reversal?.reversedAt);
        const reversalBlock = reversed
            ? null
            : !request
              ? "The extra-hours request no longer exists."
              : !["Approved", "Cancelled"].includes(request.status)
                ? "Only an approved or cancelled request can be reversed."
                : payment.active === false || !["Paid", "Deferred"].includes(payment.status)
                  ? "Only a paid charge or an unpaid deferred charge can be reversed."
                  : payment.reviewIssue
                    ? "Reconcile the payment review issue before reversing it."
                    : request.normalScheduleTemplate && request.activatedAt
                      ? "The bachelor schedule is already applied, so this is not eligible."
                      : null;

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
                method: payment.method,
                amountCents: payment.amountCents,
                ...referenceOf(payment, charge ? String(charge._id) : undefined),
                paymentReference: payment.reference,
                requestStatus: request?.status ?? null,
                reversible: !reversed && !reversalBlock,
                reversalBlock,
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