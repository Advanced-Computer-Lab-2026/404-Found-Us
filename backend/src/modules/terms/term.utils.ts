import { AcademicTerm, type AcademicTermDocument } from "./AcademicTerm.js";
import { isStudentRole, type UserDocument } from "../users/User.js";

export class DeadlineExceededError extends Error {}

export async function getActiveTerm(): Promise<AcademicTermDocument | null> {
    return AcademicTerm.findOne({ isActive: true });
}

// A deadline stays open until the end of its day. A missing deadline is closed.
export function isBeforeDeadline(deadline: Date | undefined | null): boolean {
    if (!deadline) return false;

    const endOfDeadlineDay = new Date(deadline);
    endOfDeadlineDay.setHours(23, 59, 59, 999);

    return new Date() <= endOfDeadlineDay;
}

export async function checkDeadline(user: UserDocument): Promise<void> {
    if (!isStudentRole(user.role)) return; // Administrator, Coordinator, Advisor bypass

    const term = await getActiveTerm();
    if (!term) throw new DeadlineExceededError("No active term; this action is currently unavailable");

    const isNormal = user.role === "Normal Student";
    const deadline = isNormal ? term.swapDeadline : term.advisingDeadline;

    if (!isBeforeDeadline(deadline)) {
        throw new DeadlineExceededError(
            isNormal
                ? "The schedule swap deadline has passed for normal students"
                : "The advising deadline has passed"
        );
    }
}
