import type { Types } from "mongoose";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { seedCourseCatalogue } from "./courses.eval.js";
import { seedAcademicRecords } from "./records.eval.js";
import { applyProbationStandings } from "./probationStandings.eval.js";
import { seedCurrentTerm, seedStudentSchedules } from "./schedule.eval.js";
import { seedStandardSchedules } from "./standardSchedule.eval.js";

/**
 * Everything after the users: the current term, the course catalogue, academic
 * records, standings and standard schedules. Advising drafts, timetables and
 * requests are built later by scenarios.eval.ts through the real API.
 *
 * Wallets: no history is seeded. advising3 starts at 1,000 and advising9 at
 * 10,000 (users.eval.ts); every wallet entry comes from the app's own payment
 * and refund code in scenarios.eval.ts or from a live test.
 */
export async function seedEvalBaseData(input: {
    advisingStudents: UserDocument[];
    normal1: UserDocument;
    inactive1: UserDocument;
    instructorIds: Map<string, Types.ObjectId>;
}): Promise<void> {
    const { advisingStudents, normal1, inactive1, instructorIds } = input;
    const [
        advising1, advising2, advising3, advising4, advising5,
        advising6, advising7, advising8, advising9, advising10,
    ] = advisingStudents as [
        UserDocument, UserDocument, UserDocument, UserDocument, UserDocument,
        UserDocument, UserDocument, UserDocument, UserDocument, UserDocument,
    ];

    const termId = await seedCurrentTerm();

    await User.updateMany(
        {
            _id: {
                $in: [
                    ...advisingStudents.map((student) => student._id),
                    normal1._id,
                    inactive1._id,
                ],
            },
        },
        { $set: { "student.workflow.termId": termId } },
    );

    const currentTerm = await AcademicTerm.findById(termId);
    if (!currentTerm) {
        throw new Error("Current academic term not found.");
    }

    // The Summer before graduation (Req 103). A term with published offerings offers
    // ONLY those courses. CSEN 701 is left out on purpose: it is only offered in
    // Winter, Winter is full, so advising5's failed CSEN 701 fits no plan term and
    // the exit exam is the way out (F14, Req 108).
    const summerTerm = await AcademicTerm.findOneAndUpdate(
        { academicYear: "2026/2027", season: "Summer" },
        {
            name: "Summer 2026",
            academicYear: "2026/2027",
            season: "Summer",
            isActive: false,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    const courses = await seedCourseCatalogue();

    for (const code of ["CSEN 703", "CSEN 704", "DMET 902"]) {
        const course = courses.get(code);
        if (!course) throw new Error(`Summer offering: course ${code} is not in the catalogue`);
        await CourseOffering.findOneAndUpdate(
            { course: course._id, term: summerTerm!._id },
            {
                course: course._id,
                term: summerTerm!._id,
                eligibleGroups: [["MET", 3]],
                isPublished: true,
                slots: [],
            },
            { upsert: true, setDefaultsOnInsert: true },
        );
    }

    // normal1's timetable (the advising ones are replaced in scenarios.eval.ts).
    await seedStudentSchedules({
        termId,
        normalStudentId: normal1._id,
        advisingReadyId: advising1._id,
        advisingDraftId: advising2._id,
        advisingCompleteDraftId: advising3._id,
    });

    // Every course of semesters 1..N-1 is passed unless listed. Each failed or
    // unattended course is a Winter course (so it is a mandatory candidate this
    // term) with no dependants, unless noted.
    await seedAcademicRecords(currentTerm, courses, [
        // S1: one failed and one unattended course, both mandatory (F08.06, F10).
        { student: advising1, failed: ["PHYSp 301"], unattended: ["EDPT 201"] },
        // S2: nothing open.
        { student: advising2 },
        // S3: 4 + 4 + 6 + 3 = 17 h mandatory; CSEN 604 stays remaining (needs CSEN 501).
        { student: advising3, failed: ["CSEN 501", "MATH 501", "CSEN 605", "EDPT 201"] },
        // S4/S6: probation by GPA, nothing failed.
        { student: advising4 },
        // S5: semesters 1-6 and all English passed; only CSEN 701 failed.
        { student: advising5, failed: ["CSEN 701"] },
        { student: advising6, failed: ["DMET 703"], unattended: ["DMET 706"] },
        { student: advising7 },
        {
            student: advising8,
            failed: ["MATH 501", "CSEN 503"],
            unattended: ["CSEN 501"],
            failedThenPassed: ["DMET 501"],
            // With DMET 501 above, 2025/2026 shows Winter, Spring, Summer and both makeups (Req 55).
            passedInSummer: ["CSEN 605"],
            passedInSecondMakeup: ["DMET 502"],
        },
        { student: advising9 },
        // Three unresolved failures: not eligible for the bachelor project (Req 59).
        { student: advising10, failed: ["ENGD 301", "EDPT 201", "MNGT 601"] },
        { student: normal1, current: ["CSEN 301", "MATH 301", "ELCT 301"] },
        { student: inactive1 },
    ]);

    // Req 118: each finished semester's standing, for the probation warning.
    await applyProbationStandings();

    await seedStandardSchedules(termId, instructorIds);
}
