import { AcademicRecord } from "./AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User } from "../users/User.js";
import { sendProbationWarningEmail } from "../../utils/mailer.js";

/**
 * Req 118: a student who stays on probation for two consecutive semesters gets
 * a warning email. The student's standing for each finished semester is stored
 * on the semester's academic records (`standing`).
 */

/**
 * Where a term falls in the run of semesters: Winter then Spring of one
 * academic year, then the next year's Winter. Terms that are not a regular
 * semester (Summer, makeup exams) have no place and return null.
 */
export function semesterIndex(term: { academicYear?: string; season?: string }): number | null {
    const startYear = Number(term.academicYear?.slice(0, 4));
    if (!Number.isInteger(startYear)) return null;
    if (term.season === "Winter") return startYear * 2;
    if (term.season === "Spring") return startYear * 2 + 1;
    return null;
}

/** Whether a student's two most recent finished semesters were both probation, back to back. */
export function stayedOnProbation(semesters: { index: number; standing: string }[]): boolean {
    const [latest, previous] = [...semesters].sort((a, b) => b.index - a.index);
    return (
        latest !== undefined &&
        previous !== undefined &&
        latest.standing === "probation" &&
        previous.standing === "probation" &&
        latest.index - previous.index === 1
    );
}

/**
 * Sends the warning to every Advising Student whose two latest finished
 * semesters were both probation, once. A student who no longer qualifies has
 * the "already warned" mark cleared, so a later streak is warned again.
 * Returns how many warnings were sent.
 */
export async function sendProbationWarnings(): Promise<number> {
    // One row per student and semester: the standing recorded for it.
    const rows = await AcademicRecord.aggregate<{
        _id: { student: string; term: string };
        standing: string;
    }>([
        { $match: { standing: { $exists: true } } },
        // "probation" sorts after "good", so one probation record makes the semester probation.
        {
            $group: {
                _id: { student: "$student", term: "$term" },
                standing: { $max: "$standing" },
            },
        },
    ]);

    const terms = await AcademicTerm.find({
        _id: { $in: [...new Set(rows.map((row) => String(row._id.term)))] },
    });
    const indexOfTerm = new Map(terms.map((term) => [String(term._id), semesterIndex(term)]));

    const semestersByStudent = new Map<string, { index: number; standing: string }[]>();
    for (const row of rows) {
        const index = indexOfTerm.get(String(row._id.term));
        if (index === null || index === undefined) continue;
        const key = String(row._id.student);
        semestersByStudent.set(key, [
            ...(semestersByStudent.get(key) ?? []),
            { index, standing: row.standing },
        ]);
    }

    const students = await User.find({ role: "Advising Student", isActive: true });
    let sent = 0;

    for (const student of students) {
        const qualifies = stayedOnProbation(semestersByStudent.get(String(student._id)) ?? []);

        if (!qualifies) {
            if (student.student?.probationWarningSentAt) {
                await User.updateOne(
                    { _id: student._id },
                    { $unset: { "student.probationWarningSentAt": 1 } },
                );
            }
            continue;
        }

        // Claim the warning before sending, so it never goes out twice.
        const claimed = await User.updateOne(
            { _id: student._id, "student.probationWarningSentAt": { $exists: false } },
            { $set: { "student.probationWarningSentAt": new Date() } },
        );
        if (claimed.modifiedCount === 0) continue;

        try {
            await sendProbationWarningEmail({ to: student.email, fullName: student.fullName });
            sent += 1;
        } catch (error) {
            console.error(`[probation] Warning email to ${student.email} failed`, error);
            // Release the claim so the next start tries again.
            await User.updateOne(
                { _id: student._id },
                { $unset: { "student.probationWarningSentAt": 1 } },
            );
        }
    }

    return sent;
}
