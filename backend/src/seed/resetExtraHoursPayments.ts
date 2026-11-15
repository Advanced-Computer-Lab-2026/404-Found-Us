import { connectDB, disconnectDB } from "../config/db.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { DeferredCharge } from "../modules/payments/DeferredCharge.js";
import { Payment } from "../modules/payments/Payment.js";
import { User } from "../modules/users/User.js";
import { WalletTransaction } from "../modules/wallet/WalletTransaction.js";

// Testing helper: makes every Approved extra-hours request payable again.
// Run with `npm run reset:payments`. Clears the settlement fields, deletes the payment
// and deferred-charge records for those requests, and gives back any wallet money that
// was spent on them (removing the wallet ledger entry), so the wallet stays consistent.
export async function resetApprovedPayments(): Promise<{
    requests: number;
    payments: number;
    deferred: number;
    refunded: number;
}> {
    const approved = await ExtraHoursRequest.find({ status: "Approved" }).select("_id").lean();
    const ids = approved.map((r) => r._id);

    const payments = await Payment.find({ requestId: { $in: ids } });
    let refunded = 0;
    for (const p of payments) {
        if (p.method !== "wallet" || p.status !== "succeeded") continue;
        const entry = await WalletTransaction.findOneAndDelete({ paymentId: p._id });
        if (!entry) continue;
        await User.updateOne({ _id: p.userId }, { $inc: { "student.walletBalance": p.amount } });
        refunded += p.amount;
    }

    const paymentResult = await Payment.deleteMany({ requestId: { $in: ids } });
    const deferredResult = await DeferredCharge.deleteMany({ requestId: { $in: ids } });
    await ExtraHoursRequest.updateMany(
        { _id: { $in: ids } },
        { $set: { settlementOption: "", settlementStatus: "" } },
    );

    return {
        requests: ids.length,
        payments: paymentResult.deletedCount,
        deferred: deferredResult.deletedCount,
        refunded,
    };
}

async function main(): Promise<void> {
    await connectDB();
    try {
        const result = await resetApprovedPayments();
        console.log("Approved extra-hours requests are payable again:", result);
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
