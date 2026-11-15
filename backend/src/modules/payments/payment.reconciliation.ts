import { PaymentRecord } from "./PaymentRecord.js";
import { finishGatewayPayment } from "./payment.service.js";
import { getStripe, sessionOutcome, stripeConfigured } from "./stripe.js";

// Fallback for a missed webhook: asks Stripe for the real session state and settles from it.
export async function reconcileStudentPayment(studentId: string) {
    if (!stripeConfigured())
        return { checked: false, message: "Stripe sandbox checkout is not configured." };
    const payment = await PaymentRecord.findOneAndUpdate(
        {
            student: studentId,
            method: "Stripe",
            active: true,
            status: "Pending",
            gatewayOrderId: { $exists: true },
            $or: [{ nextInquiryAt: { $exists: false } }, { nextInquiryAt: { $lte: new Date() } }],
        },
        { $set: { nextInquiryAt: new Date(Date.now() + 10000) } },
        { returnDocument: "after", sort: { createdAt: 1 } },
    );
    if (!payment?.gatewayOrderId) return { checked: false };
    try {
        const session = await getStripe().checkout.sessions.retrieve(payment.gatewayOrderId);
        const result = sessionOutcome(session);
        if (result.pending) return { checked: true, pending: true };
        await finishGatewayPayment(
            session.id,
            result.transactionId,
            result.amountCents,
            result.outcome,
        );
        return { checked: true };
    } catch {
        return {
            checked: false,
            message: "Stripe has not confirmed the payment status yet. It remains pending; do not pay again.",
        };
    }
}
