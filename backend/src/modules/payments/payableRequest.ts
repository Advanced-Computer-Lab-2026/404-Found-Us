import type mongoose from "mongoose";
import type { PaymentDocument } from "./Payment.js";

export interface PayableRequest {
    id: mongoose.Types.ObjectId;
    amount: number;
    currency: string;
    description: string;
}

// INTEGRATION POINT: the extra-hours request model (Req 83/87) does not exist yet.
// Once it does, load the student's own Coordinator-approved request in
// "Awaiting Payment Choice" and return its server-computed total. The amount must
// always come from the stored request, never from the client.
export async function resolvePayableRequest(
    _requestId: string,
    _userId: mongoose.Types.ObjectId,
): Promise<PayableRequest | null> {
    return null;
}

// INTEGRATION POINT: called once a payment is confirmed as paid. Activate the
// approved hours and courses here (Req 91: only after successful payment).
export async function onPaymentSucceeded(_payment: PaymentDocument): Promise<void> {}
