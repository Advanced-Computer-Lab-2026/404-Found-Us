import { AcademicTerm } from "./AcademicTerm.js";
import { isStudentRole, type UserDocument } from "../users/User.js";

export class DeadlineExceededError extends Error {}

export async function checkDeadline(user: UserDocument): Promise<void> {
    if (!isStudentRole(user.role)) return; // Administrator, Coordinator, Advisor bypass

    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new DeadlineExceededError("No active term; this action is currently unavailable");

    const isNormal = user.role === "Normal Student";
    const deadline = isNormal ? term.swapDeadline : term.advisingDeadline;

    const endOfDeadlineDay = new Date(deadline);
    endOfDeadlineDay.setHours(23, 59, 59, 999);

    if (new Date() > endOfDeadlineDay) {
        throw new DeadlineExceededError(
            isNormal
                ? "The schedule swap deadline has passed for normal students"
                : "The advising deadline has passed"
        );
    }
}
