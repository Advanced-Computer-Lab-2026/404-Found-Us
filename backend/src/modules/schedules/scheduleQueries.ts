import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { isStudentRole, type UserDocument } from "../users/User.js";
import { hiddenScheduleMessage, studentCanViewSchedule } from "./scheduleAccess.js";
import { StudentSchedule, type StudentScheduleDocument } from "./StudentSchedule.js";

export type ScheduleLookup =
    | { ok: true; term: AcademicTermDocument; schedule: StudentScheduleDocument }
    | { ok: false; status: number; error: string };

/**
 * The current-term schedule the signed-in student is allowed to see. Applies the
 * same Req 31 visibility rules as GET /schedules/me, so an incomplete advising
 * draft stays hidden from the student here too.
 */
export async function loadOwnVisibleSchedule(viewer: UserDocument): Promise<ScheduleLookup> {
    if (!isStudentRole(viewer.role) || !viewer.student) {
        return { ok: false, status: 403, error: "Only students can view their own courses" };
    }

    const term = await AcademicTerm.findOne({ isCurrent: true });
    if (!term) {
        return { ok: false, status: 404, error: "No current academic term is configured" };
    }

    const schedule = await StudentSchedule.findOne({
        studentId: viewer._id,
        termId: term._id,
    });

    if (!schedule || !studentCanViewSchedule(viewer.role, schedule)) {
        return { ok: false, status: 404, error: hiddenScheduleMessage(viewer.role) };
    }

    return { ok: true, term, schedule };
}
