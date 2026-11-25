import { connectDB, disconnectDB } from "../config/db.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { DeferredCharge, PaymentRecord } from "../modules/payments/PaymentRecord.js";
import { reverseExtraHours } from "../modules/payments/paymentReversal.js";
import { User } from "../modules/users/User.js";
import { WalletTransaction } from "../modules/wallet/WalletTransaction.js";

interface ResetSummary {
    requests: number;
    revokedActivations: number;
    paymentsDeleted: number;
    deferredChargesDeleted: number;
    skipped: string[];
}

// Testing helper: makes every Approved extra-hours request payable again.
// Run with `npm run reset:payments`. For requests that were already paid or deferred it
// first revokes the activated hours and courses (the same reversal the Coordinator uses),
// then removes the payment and deferred-charge records and their wallet ledger entries,
// and finally puts the request back to "Awaiting Payment Choice", the status approval gives it.
// Gateway (card) sandbox charges cannot be refunded here; the wallet credit the reversal gives
// is taken back so the balance ends where it would be if the card payment never happened.
export async function resetApprovedPayments(
    only: { student?: unknown } = {},
): Promise<ResetSummary> {
    const summary: ResetSummary = {
        requests: 0,
        revokedActivations: 0,
        paymentsDeleted: 0,
        deferredChargesDeleted: 0,
        skipped: [],
    };
    const requests = await ExtraHoursRequest.find({
        ...(only.student ? { student: only.student } : {}),
        status: { $in: ["Approved", "Cancelled"] },
        $or: [
            { paymentId: { $exists: true } },
            { settlementStatus: { $exists: true, $nin: ["", null] } },
        ],
    });

    for (const request of requests) {
        const payments = await PaymentRecord.find({ request: request._id });
        const settled = payments.find(
            (p) => p.active && ["Paid", "Deferred"].includes(p.status) && !p.reversal?.reversedAt,
        );

        if (settled) {
            try {
                await reverseExtraHours(
                    String(request._id),
                    String(request.student),
                    "Test reset",
                );
                summary.revokedActivations += 1;
            } catch (error) {
                summary.skipped.push(
                    `${request._id}: ${error instanceof Error ? error.message : String(error)}`,
                );
                continue;
            }
            // The reversal credited the wallet for a paid amount; a gateway payment never
            // came from the wallet, so take that credit back.
            if (settled.status === "Paid" && settled.method !== "Wallet")
                await User.updateOne(
                    { _id: request.student },
                    { $inc: { "student.walletBalance": -settled.amountCents / 100 } },
                );
        }

        const paymentIds = payments.map((p) => p._id);
        await WalletTransaction.deleteMany({ paymentId: { $in: paymentIds } });
        summary.deferredChargesDeleted += (
            await DeferredCharge.deleteMany({ request: request._id })
        ).deletedCount;
        summary.paymentsDeleted += (
            await PaymentRecord.deleteMany({ request: request._id })
        ).deletedCount;
        // Req 95: the history goes back to the point where the request was
        // approved and waiting for a payment choice. (Reload it: the reversal
        // above added a step to the stored history.)
        const stored = (await ExtraHoursRequest.findById(request._id))?.history ?? [];
        const awaiting = stored.findIndex((entry) => entry.event === "Awaiting Payment Choice");
        const history = awaiting >= 0 ? stored.slice(0, awaiting + 1) : [];
        await ExtraHoursRequest.updateOne(
            { _id: request._id },
            {
                $set: {
                    status: "Approved",
                    settlementStatus: "Awaiting Payment Choice",
                    history,
                },
                $unset: { settlementOption: "", paymentId: "", activatedAt: "", activationIssue: "" },
            },
        );
        summary.requests += 1;
    }
    return summary;
}

async function main(): Promise<void> {
    await connectDB();
    try {
        console.log("Approved extra-hours requests are payable again:", await resetApprovedPayments());
    } finally {
        await disconnectDB();
    }
}

// Only run as a script; the Req 95 revert imports resetApprovedPayments.
if (process.argv[1]?.endsWith("resetExtraHoursPayments.ts"))
    main().catch((error) => {
        console.error(error);
        process.exit(1);
    });
