import { AcademicRecord } from "../../modules/records/AcademicRecord.js";
import { semesterIndex } from "../../modules/records/probationWarning.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User } from "../../modules/users/User.js";

/**
 * Req 118 demo data: the standing for each finished semester of every Advising
 * Student, stored on that semester's academic records.
 *
 * A student currently on probation was on probation in their last finished
 * semester; everyone else was in good standing throughout. Listed here are the
 * students whose probation goes further back.
 *   salma.mahran (S4/S6, Salma Mahran) - probation for the last TWO semesters: gets the warning email.
 *   advising10 - probation for one semester only: no email yet.
 */
export const PROBATION_SEMESTERS: Record<string, number> = {
    "salma.mahran@student.guc.edu.eg": 2,
};

/**
 * Marks the finished regular semesters (Winter and Spring) of each student's
 * records. Works on records that already exist, so it can be run again on a
 * database that is already seeded, and it changes nothing else.
 */
export async function applyProbationStandings(): Promise<void> {
    const students = await User.find({ role: "Advising Student" });
    let marked = 0;

    for (const student of students) {
        const records = await AcademicRecord.find({
            student: student._id,
            status: { $ne: "current" },
        })
            .select("term")
            .lean();
        const terms = await AcademicTerm.find({
            _id: { $in: [...new Set(records.map((record) => String(record.term)))] },
        });

        // The student's finished semesters, oldest first.
        const semesters = terms
            .map((term) => ({ id: term._id, index: semesterIndex(term) }))
            .filter(
                (semester): semester is { id: typeof semester.id; index: number } =>
                    semester.index !== null,
            )
            .sort((a, b) => a.index - b.index);

        const probationCount =
            PROBATION_SEMESTERS[student.email] ??
            (student.student?.academicStanding === "Probation" ? 1 : 0);
        const firstProbation = semesters.length - probationCount;

        for (const [position, semester] of semesters.entries()) {
            const standing = position >= firstProbation ? "probation" : "good";
            await AcademicRecord.updateMany(
                { student: student._id, term: semester.id },
                { $set: { standing } },
            );
            marked += 1;
        }
    }

    console.log(`Marked the standing of ${marked} student semesters.`);
}
