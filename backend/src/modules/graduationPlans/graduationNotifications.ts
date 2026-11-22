import type { Types } from "mongoose";
import { Notification } from "../notifications/Notification.js";
import { User } from "../users/User.js";

/**
 * Tells the other side when a graduation plan or an exit-exam request needs
 * them (Req 107-113): Coordinators hear about new submissions and requests,
 * the Advisor hears about every decision. A failed notification never undoes
 * or fails the action it reports on.
 */

interface Party {
    _id: Types.ObjectId;
    fullName: string;
    student?: { studentId: string } | null;
}

function studentLabel(student: Party): string {
    return `${student.fullName} (${student.student?.studentId ?? "unknown ID"})`;
}

async function safely(action: () => Promise<unknown>): Promise<void> {
    try {
        await action();
    } catch (error) {
        console.error("Graduation-plan notification failed:", error);
    }
}

async function notifyCoordinators(title: string, body: string, kind: string, id: string, key: string) {
    const coordinators = await User.find({ role: "Coordinator", isActive: { $ne: false } }, "_id");
    if (coordinators.length === 0) return;
    await Notification.insertMany(
        coordinators.map((coordinator) => ({
            userId: coordinator._id,
            type: "REQUEST" as const,
            title,
            body,
            link: { kind, id },
            dedupeKey: `${key}:${coordinator._id.toString()}`,
        })),
    );
}

/** Req 107: a plan now awaits the Coordinator's decision. */
export function notifyPlanSubmitted(planId: Types.ObjectId, student: Party, advisor: Party, submittedAt: Date) {
    return safely(() =>
        notifyCoordinators(
            "Graduation plan submitted",
            `${advisor.fullName} submitted the graduation plan of ${studentLabel(student)} for your decision.`,
            "graduation-plan",
            planId.toString(),
            `graduation-plan-submitted:${planId.toString()}:${submittedAt.getTime()}`,
        ),
    );
}

/** Req 113: the Advisor learns the Coordinator's decision and note. */
export function notifyPlanDecided(
    planId: Types.ObjectId,
    advisorId: Types.ObjectId,
    student: Party,
    outcome: "accepted" | "rejected",
    note: string,
    reviewedAt: Date,
) {
    return safely(() =>
        Notification.create({
            userId: advisorId,
            type: "REQUEST",
            title: outcome === "accepted" ? "Graduation plan accepted" : "Graduation plan returned",
            body:
                outcome === "accepted"
                    ? `The graduation plan of ${studentLabel(student)} was accepted. Note: ${note}`
                    : `The graduation plan of ${studentLabel(student)} was returned to you as a draft. Note: ${note}`,
            link: { kind: "graduation-plan", id: planId.toString() },
            dedupeKey: `graduation-plan-decided:${planId.toString()}:${reviewedAt.getTime()}`,
        }),
    );
}

/** Req 108: an exit-exam request awaits the Coordinator. */
export function notifyExitExamRequested(requestId: Types.ObjectId, student: Party, advisor: Party, courseCode: string) {
    return safely(() =>
        notifyCoordinators(
            "Exit-exam request",
            `${advisor.fullName} requested an exit exam in ${courseCode} for ${studentLabel(student)}.`,
            "exit-exam-request",
            requestId.toString(),
            `exit-exam-requested:${requestId.toString()}`,
        ),
    );
}

/** Req 109: the Advisor learns whether the exit exam was approved. */
export function notifyExitExamDecided(
    requestId: Types.ObjectId,
    advisorId: Types.ObjectId,
    student: Party,
    courseCode: string,
    decision: "approved" | "rejected",
    note: string,
) {
    return safely(() =>
        Notification.create({
            userId: advisorId,
            type: "REQUEST",
            title: decision === "approved" ? "Exit exam approved" : "Exit exam rejected",
            body:
                decision === "approved"
                    ? `The exit exam in ${courseCode} for ${studentLabel(student)} was approved. Note: ${note}`
                    : `The exit exam in ${courseCode} for ${studentLabel(student)} was rejected; place the course in a valid term before submitting. Note: ${note}`,
            link: { kind: "exit-exam-request", id: requestId.toString() },
            dedupeKey: `exit-exam-decided:${requestId.toString()}`,
        }),
    );
}
