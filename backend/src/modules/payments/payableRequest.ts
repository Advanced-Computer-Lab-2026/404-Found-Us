import mongoose from "mongoose";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import type { PaymentDocument } from "./Payment.js";

export interface PayableRequest {
    id: mongoose.Types.ObjectId;
    amount: number;
    currency: string;
    description: string;
}

// The request model leaves settlementOption/settlementStatus as free strings
// ("filled in later by the payment requirements"); these are the values we write.
export const SETTLEMENT_STATUS = { paid: "Paid" } as const;

// A request can be paid only by its own student, once the Coordinator approved it
// and nothing has settled it yet. The amount always comes from the stored request,
// never from the client.
export async function resolvePayableRequest(
    requestId: string,
    userId: mongoose.Types.ObjectId,
): Promise<PayableRequest | null> {
    if (!mongoose.isValidObjectId(requestId)) return null;

    const request = await ExtraHoursRequest.findOne({
        _id: requestId,
        student: userId,
        status: "Approved",
        settlementStatus: { $in: [null, ""] },
    });
    if (!request || request.totalCost <= 0) return null;

    return {
        id: request._id,
        amount: request.totalCost,
        currency: "EGP",
        description: `Extra credit hours (${request.totalHours} h)`,
    };
}

// Req 91: the approved hours are applied only after a successful payment.
// Recording the settlement is done here; activating the hours in the student's
// schedule is still to be connected (INTEGRATION POINT).
export async function onPaymentSucceeded(payment: PaymentDocument): Promise<void> {
    await ExtraHoursRequest.updateOne(
        { _id: payment.requestId, settlementStatus: { $in: [null, ""] } },
        {
            settlementOption: payment.method === "wallet" ? "Wallet" : "Gateway",
            settlementStatus: SETTLEMENT_STATUS.paid,
        },
    );
}
