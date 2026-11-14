import type mongoose from "mongoose";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import type { UserDocument } from "../users/User.js";

export async function findUnresolvedApprovalOrPaymentBlocker(
    student: UserDocument,
    session?: mongoose.ClientSession,
): Promise<string | undefined> {
    const workflow = student.student?.workflow;
    const pendingRequestTypes = workflow?.pendingRequestTypes ?? [];

    if (pendingRequestTypes.includes("Extra Hours")) {
        return "An extra-hours approval is still pending";
    }

    if (workflow?.status === "Pending Approval") {
        return "A required approval is still pending";
    }

    if (workflow?.status === "Awaiting Payment Choice") {
        return "Choose a payment option before processing the schedule";
    }

    const pendingRemoval = await MandatoryCourseRemovalRequest.exists({
        student: student._id,
        status: "Pending",
    }).session(session ?? null);
    if (pendingRemoval) {
        return "A mandatory-course approval is still pending";
    }

    return undefined;
}
