import { AcademicTerm, type AcademicTermDocument } from "./AcademicTerm.js";
import { isStudentRole, type UserDocument } from "../users/User.js";

export class DeadlineExceededError extends Error {}

export async function getActiveTerm(): Promise<AcademicTermDocument | null> {
    return AcademicTerm.findOne({ isActive: true });
}

// Deadlines follow university time, whatever timezone the server runs in.
export const UNIVERSITY_TIME_ZONE = "Africa/Cairo";

// UTC offset of the university timezone at a given instant, e.g. "+03:00".
function offsetAt(instant: Date): string {
    const name = new Intl.DateTimeFormat("en-US", {
        timeZone: UNIVERSITY_TIME_ZONE,
        timeZoneName: "longOffset",
    })
        .formatToParts(instant)
        .find((part) => part.type === "timeZoneName")?.value;

    // "GMT+03:00", or plain "GMT" when the offset is zero
    return name && name !== "GMT" ? name.slice(3) : "+00:00";
}

// 23:59:59.999 university time on the deadline's calendar day.
export function endOfDeadlineDay(deadline: Date): Date {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: UNIVERSITY_TIME_ZONE }).format(deadline);
    const approximate = new Date(`${day}T23:59:59.999Z`);
    return new Date(`${day}T23:59:59.999${offsetAt(approximate)}`);
}

// A deadline stays open until the end of its day. A missing deadline is closed.
export function isBeforeDeadline(deadline: Date | undefined | null): boolean {
    if (!deadline) return false;

    return new Date() <= endOfDeadlineDay(deadline);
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
