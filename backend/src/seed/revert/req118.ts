import { User } from "../../modules/users/User.js";

// Req 118: probation warning email after two consecutive probation semesters.
// Each warning is sent once: `student.probationWarningSentAt` marks it as sent, and
// the backend only looks for students to warn when it starts. This clears that mark
// on every Advising Student, so the next start sends the warning again to each
// student whose seeded semesters qualify (see PROBATION_SEMESTERS in
// probationStandings.seed.ts). It touches no other data.
export async function revertReq118(): Promise<string[]> {
    const result = await User.updateMany(
        { role: "Advising Student", "student.probationWarningSentAt": { $exists: true } },
        { $unset: { "student.probationWarningSentAt": 1 } },
    );
    return [
        `cleared the warning mark on ${result.modifiedCount} student(s)`,
        "restart the backend to send the warning",
    ];
}
