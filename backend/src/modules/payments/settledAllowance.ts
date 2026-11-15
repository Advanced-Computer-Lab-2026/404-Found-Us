import type { Types } from "mongoose";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";

export async function settledExtraHours(studentId: Types.ObjectId, termId: Types.ObjectId) {
    const requests = await ExtraHoursRequest.find({
        student: studentId,
        term: termId,
        status: "Approved",
        activatedAt: { $exists: true },
        settlementStatus: { $in: ["Paid", "Deferred to Next Installment"] },
    }).select("totalHours");
    return requests.reduce((sum, request) => sum + request.totalHours, 0);
}

export async function hasUnsettledApproval(studentId: Types.ObjectId, termId: Types.ObjectId) {
    return Boolean(
        await ExtraHoursRequest.exists({
            student: studentId,
            term: termId,
            status: "Approved",
            activatedAt: { $exists: false },
            settlementStatus: { $nin: ["Paid", "Deferred to Next Installment"] },
        }),
    );
}
