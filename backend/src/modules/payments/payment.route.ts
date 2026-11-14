import { randomUUID } from "node:crypto";
import express, { Router } from "express";
import type Stripe from "stripe";
import { z } from "zod";
import { env } from "../../config/env.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { Payment } from "./Payment.js";
import { getStripe } from "./stripe.js";
import { onPaymentSucceeded, resolvePayableRequest } from "./payableRequest.js";
import { payWithWallet, WalletPaymentError } from "./walletPayment.js";

export const paymentRouter = Router();

const clientUrl = () => env.CLIENT_URL ?? "http://localhost:5173";

async function startGatewayPayment(userId: Parameters<typeof resolvePayableRequest>[1], requestId: string) {
    const payable = await resolvePayableRequest(requestId, userId);
    if (!payable) return null;

    const payment = await Payment.create({
        userId,
        requestId: payable.id,
        method: "gateway",
        amount: payable.amount,
        currency: payable.currency,
        transactionReference: `PAY-${randomUUID()}`,
    });

    const session = await getStripe().checkout.sessions.create({
        mode: "payment",
        line_items: [
            {
                quantity: 1,
                price_data: {
                    currency: payable.currency.toLowerCase(),
                    unit_amount: Math.round(payable.amount * 100),
                    product_data: { name: payable.description },
                },
            },
        ],
        client_reference_id: String(payment._id),
        metadata: { paymentId: String(payment._id) },
        success_url: `${clientUrl()}/extra-hours/${payable.id}?payment=success`,
        cancel_url: `${clientUrl()}/extra-hours/${payable.id}?payment=cancelled`,
    });

    payment.stripeSessionId = session.id;
    await payment.save();
    return { payment, checkoutUrl: session.url };
}

const checkoutBody = z.object({ requestId: z.string().min(1) });

// Req 91: start a gateway payment. Req 93: calling it again after a failed or
// cancelled attempt creates a fresh attempt for the same request.
paymentRouter.post("/checkout", requireAuth, validate({ body: checkoutBody }), async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can pay extra-hours requests" });
            return;
        }
        const { requestId } = req.body as z.infer<typeof checkoutBody>;

        const alreadyPaid = await Payment.exists({ userId: viewer._id, requestId, status: "succeeded" });
        if (alreadyPaid) {
            res.status(409).json({ error: "This request has already been paid" });
            return;
        }

        const started = await startGatewayPayment(viewer._id, requestId);
        if (!started) {
            res.status(404).json({ error: "No payable extra-hours request found" });
            return;
        }
        res.status(201).json({
            paymentId: started.payment._id,
            transactionReference: started.payment.transactionReference,
            checkoutUrl: started.checkoutUrl,
        });
    } catch (error) {
        next(error);
    }
});

// Req 91: pay the approved amount from the wallet (full amount only, no split payments).
paymentRouter.post("/wallet", requireAuth, validate({ body: checkoutBody }), async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can pay extra-hours requests" });
            return;
        }
        const { requestId } = req.body as z.infer<typeof checkoutBody>;
        const { payment, balanceAfter } = await payWithWallet(viewer._id, requestId);
        // INTEGRATION POINT: activates the approved hours once that is connected.
        await onPaymentSucceeded(payment);
        res.status(201).json({
            paymentId: payment._id,
            transactionReference: payment.transactionReference,
            balanceAfter,
        });
    } catch (error) {
        if (error instanceof WalletPaymentError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        next(error);
    }
});

const historyQuery = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

// Req 97: the student's own payment history, newest first.
paymentRouter.get("/", requireAuth, validate({ query: historyQuery }), async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can view payments" });
            return;
        }
        const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
        const filter = { userId: viewer._id };
        const total = await Payment.countDocuments(filter);
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const currentPage = Math.min(page, totalPages);
        const payments = await Payment.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize);

        res.json({
            payments: payments.map((p) => ({
                id: p._id,
                requestId: p.requestId,
                method: p.method,
                amount: p.amount,
                currency: p.currency,
                status: p.status,
                transactionReference: p.transactionReference,
                paidAt: p.paidAt ?? null,
                createdAt: (p as unknown as { createdAt: Date }).createdAt,
            })),
            pagination: { page: currentPage, pageSize, total, totalPages },
        });
    } catch (error) {
        next(error);
    }
});

// Stripe calls this with the raw body; it is mounted before express.json() in app.ts.
export const paymentWebhookHandler = [
    express.raw({ type: "application/json" }),
    async (req: express.Request, res: express.Response) => {
        if (!env.STRIPE_WEBHOOK_SECRET) {
            res.status(503).json({ error: "Webhook is not configured" });
            return;
        }
        let event: Stripe.Event;
        try {
            event = getStripe().webhooks.constructEvent(
                req.body as Buffer,
                req.header("stripe-signature") ?? "",
                env.STRIPE_WEBHOOK_SECRET,
            );
        } catch {
            res.status(400).json({ error: "Invalid signature" });
            return;
        }

        try {
            const object = event.data.object as { metadata?: Record<string, string> | null; id: string };
            const paymentId = object.metadata?.paymentId;
            const payment = paymentId ? await Payment.findById(paymentId) : null;

            if (payment && payment.status === "pending") {
                if (event.type === "checkout.session.completed") {
                    const session = event.data.object as Stripe.Checkout.Session;
                    if (session.payment_status === "paid") {
                        payment.status = "succeeded";
                        payment.paidAt = new Date();
                        payment.stripePaymentIntentId =
                            typeof session.payment_intent === "string" ? session.payment_intent : undefined;
                        await payment.save();
                        await onPaymentSucceeded(payment);
                    }
                } else if (event.type === "checkout.session.expired") {
                    payment.status = "cancelled";
                    await payment.save();
                } else if (event.type === "checkout.session.async_payment_failed") {
                    payment.status = "failed";
                    payment.failureReason = "Payment failed";
                    await payment.save();
                }
            }
            res.json({ received: true });
        } catch (error) {
            console.error("Stripe webhook handling failed", error);
            res.status(500).json({ error: "Webhook handling failed" });
        }
    },
];
