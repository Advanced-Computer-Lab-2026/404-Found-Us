import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { env } from "../../config/env.js";
import { User } from "../users/User.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, DeferredCharge, StudentInstallment } from "./PaymentRecord.js";
import {
    PaymentError,
    finishGatewayPayment,
    settleWithoutGateway,
    startGatewayPayment,
    retryPaidActivation,
} from "./payment.service.js";
import { paymobConfigured, verifyPaymobCallback } from "./paymob.js";
import { reconcileStudentPayment } from "./payment.reconciliation.js";
import mongoose from "mongoose";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { renderPaymentDocument } from "./paymentReceipt.js";

export const paymentRouter = Router();
// No user session is required: authenticate the provider using its transaction HMAC.
paymentRouter.post("/paymob/callback", async (req, res, next) => {
    try {
        const transaction: unknown = req.body?.obj;
        if (
            req.body?.type !== "TRANSACTION" ||
            !transaction ||
            typeof transaction !== "object" ||
            !verifyPaymobCallback(transaction as Record<string, unknown>, req.query.hmac)
        )
            throw new PaymentError(401, "Invalid Paymob callback signature");
        const parsed = z
            .object({
                id: z.number().int().positive(),
                amount_cents: z.number().int().positive(),
                currency: z.literal("EGP"),
                integration_id: z.number().int(),
                pending: z.boolean(),
                success: z.boolean(),
                error_occured: z.boolean(),
                is_auth: z.boolean(),
                is_refunded: z.boolean(),
                is_voided: z.boolean(),
                is_live: z.literal(false),
                order: z.object({ id: z.number().int().positive() }),
            })
            .safeParse(transaction);
        if (!parsed.success || parsed.data.integration_id !== env.PAYMOB_INTEGRATION_ID)
            throw new PaymentError(400, "Unexpected Paymob transaction");
        const tx = parsed.data;
        if (tx.pending || tx.is_auth || tx.is_refunded) {
            res.json({ received: true });
            return;
        }
        await finishGatewayPayment(
            String(tx.order.id),
            String(tx.id),
            tx.amount_cents,
            tx.is_voided ? "Cancelled" : tx.success && !tx.error_occured ? "Paid" : "Failed",
        );
        res.json({ received: true });
    } catch (error) {
        next(error);
    }
});

paymentRouter.use(requireAuth, async (req, res, next) => {
    if (!req.user || !["Advising Student", "Normal Student"].includes(req.user.role)) {
        res.status(403).json({ error: "Extra-hours settlement is for advising students" });
        return;
    }
    if (
        req.user.role === "Normal Student" &&
        !(await ExtraHoursRequest.exists({
            student: req.user._id,
            normalScheduleTemplate: { $exists: true },
        }))
    ) {
        res.status(403).json({
            error: "No bachelor-course payment records are available for this account",
        });
        return;
    }
    next();
});

paymentRouter.get("/me", async (req, res, next) => {
    try {
        const query = z
            .object({
                page: z.coerce.number().int().min(1).default(1),
                pageSize: z.coerce.number().int().min(1).max(50).default(8),
            })
            .safeParse(req.query);
        if (!query.success) throw new PaymentError(400, "Invalid payment history page");
        const owner = req.user!._id;
        const total = await PaymentRecord.countDocuments({ student: owner });
        const totalPages = Math.max(1, Math.ceil(total / query.data.pageSize));
        const page = Math.min(query.data.page, totalPages);
        const [requests, records, installment, student, charges, openGateway] = await Promise.all([
            ExtraHoursRequest.find({ student: owner, status: "Approved" })
                .populate("courses.course", "courseCode courseName creditHours")
                .populate("term", "name")
                .sort({ createdAt: -1 })
                .lean(),
            PaymentRecord.find({ student: owner })
                .populate("installment", "label dueAt")
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * query.data.pageSize)
                .limit(query.data.pageSize)
                .lean(),
            StudentInstallment.findOne({
                student: owner,
                status: "Unpaid",
                dueAt: { $gt: new Date() },
            })
                .sort({ dueAt: 1 })
                .select("label dueAt")
                .lean(),
            User.findById(owner).select("student.walletBalance").lean(),
            DeferredCharge.find({ student: owner })
                .select("payment installment amountCents status")
                .lean(),
            PaymentRecord.find({
                student: owner,
                method: "Paymob",
                active: true,
                status: { $in: ["Pending", "Failed"] },
            })
                .select("request")
                .lean(),
        ]);
        res.json({
            requests,
            records,
            deferredCharges: charges,
            openGatewayRequestIds: openGateway.map((record) => String(record.request)),
            walletBalance: student?.student?.walletBalance ?? 0,
            nextInstallment: installment
                ? {
                      ...installment,
                      outstandingExtraHoursCents: charges
                          .filter(
                              (charge) =>
                                  String(charge.installment) === String(installment._id) &&
                                  charge.status === "Outstanding",
                          )
                          .reduce((sum, charge) => sum + charge.amountCents, 0),
                      confirmedExtraHoursCharges: charges.filter(
                          (charge) =>
                              String(charge.installment) === String(installment._id) &&
                              charge.status !== "Cancelled",
                      ).length,
                  }
                : null,
            paymobAvailable: paymobConfigured(),
            currency: "EGP",
            pagination: { page, pageSize: query.data.pageSize, total, totalPages },
        });
    } catch (error) {
        next(error);
    }
});

paymentRouter.post("/reconcile", async (req, res, next) => {
    try {
        res.json(await reconcileStudentPayment(String(req.user!._id)));
    } catch (error) {
        next(error);
    }
});

paymentRouter.get("/:paymentId/document", async (req, res, next) => {
    try {
        const paymentId = String(req.params.paymentId);
        if (!mongoose.isValidObjectId(paymentId)) throw new PaymentError(400, "Invalid payment ID");
        const payment = await PaymentRecord.findOne({ _id: paymentId, student: req.user!._id });
        if (!payment) throw new PaymentError(404, "Payment record not found");
        if (payment.status === "Deferred" && payment.reversal?.reversedAt)
            throw new PaymentError(
                409,
                "This deferred charge was cancelled. Its reversal remains in payment history.",
            );
        if (!["Paid", "Deferred"].includes(payment.status))
            throw new PaymentError(
                409,
                "A document is available only after successful payment or confirmed deferral",
            );
        const request = await ExtraHoursRequest.findOne({
            _id: payment.request,
            student: req.user!._id,
        });
        if (!request) throw new PaymentError(404, "Related request not found");
        const [courses, term, installment] = await Promise.all([
            Course.find({ _id: { $in: request.courses.map((c) => c.course) } }),
            AcademicTerm.findById(request.term),
            payment.installment
                ? StudentInstallment.findById(payment.installment)
                : Promise.resolve(null),
        ]);
        if (payment.method === "Deferred" && !installment)
            throw new PaymentError(
                409,
                "The related installment must be available before downloading the confirmation",
            );
        const student = req.user!;
        const buffer = await renderPaymentDocument({
            reference: payment.reference,
            method: payment.method,
            amountCents: payment.amountCents,
            confirmedAt: payment.settledAt ?? payment.createdAt,
            student: {
                name: student.fullName,
                id: student.student!.studentId,
                email: student.email,
            },
            term: term?.name ?? "Unavailable",
            transactionReference: payment.gatewayTransactionId ?? payment.reference,
            installment: installment
                ? { label: installment.label, dueAt: installment.dueAt }
                : undefined,
            reviewIssue: payment.reviewIssue || request.activationIssue || undefined,
            courses: request.courses.map((line) => {
                const course = courses.find((c) => String(c._id) === String(line.course));
                return {
                    code: course?.courseCode ?? "Unavailable",
                    name: course?.courseName ?? "Course no longer in catalogue",
                    creditHours: course?.creditHours ?? line.hours,
                    extraHours: line.hours,
                    rate: line.pricePerHour,
                    subtotal: line.subtotal,
                };
            }),
        });
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="extra-hours-${payment.method === "Deferred" ? "deferred-confirmation" : "receipt"}-${paymentId}.pdf"`,
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.send(buffer);
    } catch (error) {
        next(error);
    }
});

paymentRouter.post("/:requestId/activate", async (req, res, next) => {
    try {
        await retryPaidActivation(String(req.params.requestId), String(req.user!._id));
        res.json({
            message: "The paid request's courses are now active. No additional payment was taken.",
        });
    } catch (error) {
        next(error);
    }
});

paymentRouter.post("/:requestId/settle", async (req, res, next) => {
    try {
        const body = z
            .discriminatedUnion("method", [
                z.object({ method: z.literal("Wallet") }),
                z.object({ method: z.literal("Deferred"), confirm: z.literal(true) }),
                z.object({
                    method: z.literal("Paymob"),
                    phone: z.string().regex(/^\+?[0-9]{10,15}$/),
                }),
            ])
            .safeParse(req.body);
        if (!body.success)
            throw new PaymentError(
                400,
                "Choose a payment method; Paymob needs a valid phone number and deferral requires confirmation",
            );
        const requestId = String(req.params.requestId);
        if (body.data.method === "Paymob") {
            const checkoutUrl = await startGatewayPayment(
                requestId,
                String(req.user!._id),
                body.data.phone,
            );
            res.json({ checkoutUrl });
            return;
        }
        const payment = await settleWithoutGateway(
            requestId,
            String(req.user!._id),
            body.data.method,
        );
        res.json({
            payment,
            message:
                body.data.method === "Wallet"
                    ? req.user!.role === "Normal Student"
                        ? "Wallet payment completed. The bachelor standard schedule is now assigned."
                        : "Wallet payment completed. Approved courses are now active in the draft."
                    : req.user!.role === "Normal Student"
                      ? "Deferred charge confirmed. The bachelor standard schedule is now assigned."
                      : "Deferred charge confirmed. Approved courses are now active in the draft.",
        });
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
            res.status(409).json({
                error: "A payment already exists for this request. Refresh its status.",
            });
            return;
        }
        next(error);
    }
});
