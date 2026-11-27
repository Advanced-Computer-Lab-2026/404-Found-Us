import type { Types } from "mongoose";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { CourseOffering } from "../../modules/offerings/CourseOffering.js";
import { SchedulingPreference } from "../../modules/preferences/SchedulingPreference.js";
import { User, type UserDocument } from "../../modules/users/User.js";
import { seedCourseCatalogue } from "./courses.eval.js";
import { seedAcademicRecords } from "./records.eval.js";
import { applyProbationStandings } from "./probationStandings.eval.js";
import {
    clearSchedules,
    seedAdvisingSchedule,
    seedCurrentTerm,
    seedStudentSchedules,
} from "./schedule.eval.js";
import { seedStandardSchedules } from "./standardSchedule.eval.js";
import { seedWallets } from "./wallet.eval.js";

/**
 * Everything the main seed builds after the users: the current term, the course
 * catalogue, schedules, academic records, standings, wallets, standard
 * schedules and preferences. Copied from seed.ts so the evaluation data can
 * change on its own.
 */
export async function seedEvalBaseData(input: {
    advisingStudents: UserDocument[];
    normal1: UserDocument;
    inactive1: UserDocument;
    instructorIds: Map<string, Types.ObjectId>;
}): Promise<void> {
    const { advisingStudents, normal1, inactive1, instructorIds } = input;
    const [
        advising1, advising2, advising3, advising4, advising5, advising6, advising7,
        advising8, advising9, advising10, advising11, advising12, advising13,
    ] = advisingStudents as [
        UserDocument, UserDocument, UserDocument, UserDocument, UserDocument,
        UserDocument, UserDocument, UserDocument, UserDocument, UserDocument,
        UserDocument, UserDocument, UserDocument,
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
        {
            $set: {
                "student.workflow.termId": termId,
            },
        },
    );

    const currentTerm = await AcademicTerm.findById(termId);
    if (!currentTerm) {
        throw new Error("Current academic term not found.");
    }

    // The Summer before graduation (Req 103). Without this term the planner treats
    // Summer as offering nothing, and Winter 2026/2027 is already full of the
    // 8th-semester students' regular courses (20 of 24 h), so a failed
    // Winter-only course (advising11: CSEN 703 + 704) had nowhere to go. A term with
    // no published offerings uses the catalogue rule: Summer repeats the Winter and
    // Spring courses, in a term with no regular load.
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

    // Summer 2026/2027 publishes offerings, and a term with published offerings
    // offers ONLY those courses (the catalogue-season rule no longer applies).
    // CSEN 701 is left out on purpose: it is only offered in Winter, Winter is
    // full, and no regular course can move to Summer to make room. That makes
    // Shady Khaled Nabil (advising12, whose only failed course is CSEN 701) a
    // genuine exit-exam candidate (Req 108). The others are the failed courses
    // advising11 and advising13 need to place in Summer (advising13's DMET 902
    // waits for DMET 703).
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

    // Schedules: advising1 (ready for review), advising5 and advising6
    // (processed); drafts for advising2-4; none for advising7-10.
    await seedStudentSchedules({
        termId,
        normalStudentId: normal1._id,
        advisingReadyId: advising1._id,
        advisingDraftId: advising2._id,
        advisingCompleteDraftId: advising3._id,
    });

    await seedAdvisingSchedule({
        studentId: advising4._id,
        termId,
        status: "draft",
        courseCodes: ["CSEN 701", "DMET 702", "DMET 704", "CSEN 605"],
    });

    await seedAdvisingSchedule({
        studentId: advising5._id,
        termId,
        status: "processed",
        courseCodes: ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II"],
    });

    await seedAdvisingSchedule({
        studentId: advising6._id,
        termId,
        status: "processed",
        courseCodes: ["MATH 203", "PHYS 202", "CSEN 202", "ENGD 301", "ELCT 201", "SM 101"],
    });

    await clearSchedules(
        [
            advising7._id,
            advising8._id,
            advising9._id,
            advising10._id,
            advising11._id,
            advising12._id,
            advising13._id,
        ],
        termId,
    );

    // Current courses match each student's schedule; failed and
    // unattended courses feed the mandatory-course candidates.
    await seedAcademicRecords(currentTerm, courses, [
        {
            student: advising1,
            unattended: ["CSEN 403"],
            current: ["CSEN 501", "MATH 501", "CSEN 503"],
        },
        {
            student: advising2,
            failed: ["MATH 501", "CSEN 503"],
            unattended: ["CSEN 501"],
            failedThenPassed: ["DMET 501"],
            current: ["CSEN 501", "MATH 501", "CSEN 503"],
        },
        {
            student: advising3,
            failed: ["MATH 401"],
            failedThenPassed: ["CSEN 403"],
            unattended: ["ELCT 401"],
            current: ["CSEN 501", "MATH 501", "CSEN 503"],
        },
        {
            student: advising4,
            failed: ["DMET 603"],
            failedThenPassed: ["COMM 401"],
            unattended: ["CSEN 605"],
            current: ["CSEN 701", "DMET 702", "DMET 704", "CSEN 605"],
        },
        {
            student: advising5,
            failedThenPassed: ["CSEN 702"],
            // With CSEN 702 above, 2025/2026 shows Winter, Spring, Summer and both makeups (Req 55).
            passedInSummer: ["CSEN 701"],
            passedInSecondMakeup: ["CSEN 704"],
            unattended: ["CSEN 703"],
            current: ["CSEN 901", "CSEN 903", "ELEC 9-I", "ELEC 9-II"],
        },
        {
            student: advising6,
            current: ["MATH 203", "PHYS 202", "CSEN 202", "ENGD 301", "ELCT 201", "SM 101"],
        },
        {
            student: advising7,
            failed: ["MATH 301", "PHYSt 301"],
        },
        {
            student: advising8,
            failed: ["DMET 703"],
            unattended: ["DMET 706"],
        },
        // Graduation-plan students: two failed courses and one.
        {
            student: advising11,
            failed: ["CSEN 703", "CSEN 704"],
        },
        {
            student: advising12,
            failed: ["CSEN 701"],
        },
        {
            student: advising13,
            failed: ["DMET 703"],
        },
        {
            student: advising9,
            failed: ["CSEN 501", "CSEN 503"],
        },
        {
            student: advising10,
            unattended: ["DMET 904"],
        },
        {
            student: normal1,
            current: ["CSEN 301", "MATH 301", "ELCT 301"],
        },
        { student: inactive1 },
    ]);

    // Req 118: each finished semester's standing, for the probation warning.
    await applyProbationStandings();

    await seedWallets({
        advisingStudentId: advising1._id,
        extraUserIds: [normal1._id, advising2._id, advising3._id],
    });

    await seedStandardSchedules(termId, instructorIds);

    await SchedulingPreference.findOneAndUpdate(
        { student: advising1._id, term: termId },
        {
            preferredDays: ["Sunday", "Monday", "Tuesday"],
            avoidedDays: ["Wednesday"],
            avoidedTimeRanges: ["Early Morning"],
            preferredTimeRanges: ["Afternoon"],
            preferredGroups: ["G2"],
            desiredDaysOff: ["Thursday", "Saturday"],
            priorityOrder: ["desiredDaysOff", "preferredTimeRanges", "avoidedDays"],
            notes: "I commute from New Cairo and would like to avoid 8:30 labs.",
        },
        { upsert: true },
    );
}
