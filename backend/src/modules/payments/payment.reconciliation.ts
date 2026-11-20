import { env } from "../../config/env.js";
import { PaymentRecord } from "./PaymentRecord.js";
import { inquirePaymobOrder } from "./paymob.js";
import { finishGatewayPayment } from "./payment.service.js";

export async function reconcileStudentPayment(studentId: string) {
    if (!env.PAYMOB_API_KEY)
        return {
            checked: false,
            message: "Automatic verification needs the Paymob API Key or a working callback URL.",
        };
    const payment = await PaymentRecord.findOneAndUpdate(
        {
            student: studentId,
            method: "Paymob",
            active: true,
            status: "Pending",
            gatewayOrderId: { $exists: true },
            $or: [{ nextInquiryAt: { $exists: false } }, { nextInquiryAt: { $lte: new Date() } }],
        },
        { $set: { nextInquiryAt: new Date(Date.now() + 30000) } },
        { returnDocument: "after", sort: { createdAt: 1 } },
    );
    if (!payment?.gatewayOrderId) return { checked: false };
    try {
        const tx = await inquirePaymobOrder(payment.gatewayOrderId);
        if (!tx || tx.pending || tx.is_auth || tx.is_refunded)
            return { checked: true, pending: true };
        await finishGatewayPayment(
            String(tx.order.id),
            String(tx.id),
            tx.amount_cents,
            tx.is_voided ? "Cancelled" : tx.success && !tx.error_occured ? "Paid" : "Failed",
        );
        return { checked: true };
    } catch {
        return {
            checked: false,
            message:
                "Paymob has not confirmed the payment status yet. It remains pending; do not pay again.",
        };
    }
}
