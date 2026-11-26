import ExtraHoursRequest from "../../modules/advising_requests/ExtraHoursRequest.js";
import { DeferredCharge, PaymentRecord } from "../../modules/payments/PaymentRecord.js";
import { User } from "../../modules/users/User.js";
import { WalletTransaction } from "../../modules/wallet/WalletTransaction.js";
import { addDemoRequests, DEMO_REQUEST_COUNT } from "../demoRequests.js";
import { resetApprovedPayments } from "../resetExtraHoursPayments.js";
import { seedWallets } from "../wallet.seed.js";

// Req 95: status and decision history of extra-hours requests, Wallet & payments.
// Puts the demo student (advising1) back to the state just after `npm run seed`
// plus a full history to show:
//   1. revokes hours activated by paid/deferred requests (the Coordinator's reversal),
//   2. deletes that student's requests, payments, deferred charges and wallet entries,
//   3. restores the seeded wallet history and balance,
//   4. adds a few finished demo requests (one of every end state) to show.
// Only this student's records are touched.
export const DEMO_STUDENT = "advising1@student.guc.edu.eg";

export async function revertReq95(): Promise<string[]> {
    const student = await User.findOne({ email: DEMO_STUDENT, role: "Advising Student" });
    if (!student) throw new Error(`${DEMO_STUDENT} not found; run \`npm run seed\` first`);

    const log: string[] = [];
    // Revoking only acts on this student's settled requests.
    const reset = await resetApprovedPayments({ student: student._id });
    log.push(`revoked ${reset.revokedActivations} activation(s)`);
    if (reset.skipped.length) log.push(`could not revoke: ${reset.skipped.join("; ")}`);

    const payments = await PaymentRecord.deleteMany({ student: student._id });
    const charges = await DeferredCharge.deleteMany({ student: student._id });
    const requests = await ExtraHoursRequest.deleteMany({ student: student._id });
    await WalletTransaction.deleteMany({ userId: student._id });
    log.push(
        `deleted ${requests.deletedCount} request(s), ${payments.deletedCount} payment(s), ${charges.deletedCount} deferred charge(s)`,
    );

    await seedWallets({ advisingStudentId: student._id });
    log.push("wallet history and balance restored (60 EGP)");

    const added = await addDemoRequests(DEMO_STUDENT, DEMO_REQUEST_COUNT);
    log.push(`added ${added} demo requests`);
    return log;
}
