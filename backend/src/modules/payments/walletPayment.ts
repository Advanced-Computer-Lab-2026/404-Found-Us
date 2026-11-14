import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { User } from "../users/User.js";
import { WalletTransaction } from "../wallet/WalletTransaction.js";
import { Payment, type PaymentDocument } from "./Payment.js";

export class WalletPaymentError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.name = "WalletPaymentError";
        this.status = status;
    }
}

// Req 91 (wallet): settle an approved request from the student's wallet. Everything
// happens in one transaction so a request is never marked paid without the debit, the
// payment record and the ledger entry (and the wallet is never debited for nothing).
// Wallet payment must cover the full amount; split payments are not required.
export async function payWithWallet(
    userId: mongoose.Types.ObjectId,
    requestId: string,
): Promise<{ payment: PaymentDocument; balanceAfter: number }> {
    if (!mongoose.isValidObjectId(requestId)) {
        throw new WalletPaymentError(404, "No payable extra-hours request found");
    }

    const session = await mongoose.startSession();
    try {
        let outcome: { payment: PaymentDocument; balanceAfter: number } | null = null;

        await session.withTransaction(async () => {
            // Claim first: only one caller can move an unsettled request to paid.
            const request = await ExtraHoursRequest.findOneAndUpdate(
                {
                    _id: requestId,
                    student: userId,
                    status: "Approved",
                    settlementStatus: { $in: [null, ""] },
                },
                { settlementOption: "Wallet", settlementStatus: "Paid" },
                { session, new: true },
            );
            if (!request) {
                throw new WalletPaymentError(409, "This request is not awaiting a payment choice");
            }
            const amount = request.totalCost;

            // Conditional debit: it matches only if the balance covers the amount.
            const student = await User.findOneAndUpdate(
                { _id: userId, "student.walletBalance": { $gte: amount } },
                { $inc: { "student.walletBalance": -amount } },
                { session, new: true },
            );
            if (!student) {
                throw new WalletPaymentError(402, "Your wallet balance does not cover this amount");
            }
            const balanceAfter = student.student?.walletBalance ?? 0;
            const reference = `PAY-${randomUUID()}`;

            const [payment] = await Payment.create(
                [
                    {
                        userId,
                        requestId: request._id,
                        method: "wallet",
                        amount,
                        currency: "EGP",
                        status: "succeeded",
                        transactionReference: reference,
                        paidAt: new Date(),
                    },
                ],
                { session },
            );
            if (!payment) throw new Error("Payment was not created");

            await WalletTransaction.create(
                [
                    {
                        userId,
                        source: "payment",
                        amount,
                        reference,
                        referenceKind: "payment",
                        requestId: request._id,
                        paymentId: payment._id,
                        balanceAfter,
                    },
                ],
                { session },
            );

            outcome = { payment, balanceAfter };
        });

        if (!outcome) throw new Error("Wallet payment did not complete");
        return outcome;
    } finally {
        await session.endSession();
    }
}
