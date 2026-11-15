import type { Types } from "mongoose";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { getStandardAllowance, priceLine } from "../modules/advising_requests/extraHours.helpers.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { DeferredCharge, PaymentRecord, StudentInstallment } from "../modules/payments/PaymentRecord.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { User } from "../modules/users/User.js";
import { WalletTransaction } from "../modules/wallet/WalletTransaction.js";

type CourseDoc = InstanceType<typeof Course>;

// Picks courses whose hours add up to exactly `target`, preferring the earlier ones in the list.
function pickExactHours(pool: CourseDoc[], target: number): CourseDoc[] {
    const reachable: boolean[][] = Array.from({ length: pool.length + 1 }, () =>
        new Array<boolean>(target + 1).fill(false),
    );
    reachable[pool.length]![0] = true;
    for (let i = pool.length - 1; i >= 0; i -= 1)
        for (let r = 0; r <= target; r += 1)
            reachable[i]![r] =
                reachable[i + 1]![r]! ||
                (pool[i]!.creditHours <= r && reachable[i + 1]![r - pool[i]!.creditHours]!);
    if (!reachable[0]![target]) throw new Error(`No set of courses adds up to ${target} hours`);
    const picked: CourseDoc[] = [];
    let remaining = target;
    for (let i = 0; i < pool.length && remaining > 0; i += 1) {
        const hours = pool[i]!.creditHours;
        if (hours <= remaining && reachable[i + 1]![remaining - hours]!) {
            picked.push(pool[i]!);
            remaining -= hours;
        }
    }
    return picked;
}

// Gives advising1 the starting state the extra-hours payment flow needs (Req 88-97):
//  - an editable course-selection draft in the active term, sized so the approved request
//    lands exactly 3 hours over the credit allowance (payment re-checks this),
//  - a published offering for the requested course so activation can succeed,
//  - an upcoming unpaid installment so deferral is possible,
//  - one Approved request ("Awaiting Payment Choice"), one Pending and one Rejected,
//  - wallet funds, since the ledger seed leaves only a few pounds.
// Only this student's extra-hours, payment and draft data is reset, so reseeding is safe.
export async function seedExtraHoursPayments(input: {
    studentId: Types.ObjectId;
    advisorId: Types.ObjectId;
    termId: Types.ObjectId;
}): Promise<void> {
    const { studentId, advisorId, termId } = input;
    const [student, term] = await Promise.all([User.findById(studentId), AcademicTerm.findById(termId)]);
    if (!student?.student || !term) throw new Error("Extra-hours payment seed needs the student and term");
    const { major, currentSemester } = student.student;
    const allowance = getStandardAllowance(currentSemester);

    await DeferredCharge.deleteMany({ student: studentId });
    await PaymentRecord.deleteMany({ student: studentId });
    await StudentInstallment.deleteMany({ student: studentId });
    await ExtraHoursRequest.deleteMany({ student: studentId });
    await AdvisingSchedule.deleteMany({ studentId, termId });

    const [courses, records] = await Promise.all([
        Course.find({}).sort({ courseCode: 1 }),
        AcademicRecord.find({ student: studentId }),
    ]);
    const recordIds = new Set(records.map((r) => String(r.course)));
    const currentIds = new Set(records.filter((r) => r.status === "current").map((r) => String(r.course)));
    const completedCodes = new Set(
        courses.filter((c) => records.some((r) => r.status === "completed" && String(r.course) === String(c._id))).map((c) => c.courseCode),
    );

    // Courses the student could legitimately add: right season, no record, prerequisites passed.
    const eligible = courses.filter(
        (c) =>
            c.offeringSeason === term.season &&
            c.creditHours >= 1 &&
            !recordIds.has(String(c._id)) &&
            c.prerequisites.every((code) => completedCodes.has(code)),
    );
    const [approvedCourse, pendingCourse] = [...eligible].sort(
        (a, b) => a.creditHours - b.creditHours || a.courseCode.localeCompare(b.courseCode),
    );
    if (!approvedCourse || !pendingCourse) throw new Error("No eligible courses to build extra-hours requests");

    // Only hours above the allowance are billed, and a student who is not graduating may go at
    // most 3 over. So a 4-hour course is requested as 3 extra hours, and the draft is sized so
    // that draft + course = allowance + 3 exactly (payment re-checks this).
    const extraHoursFor = (course: CourseDoc) => Math.min(3, course.creditHours);
    const draftTarget = allowance + extraHoursFor(approvedCourse) - approvedCourse.creditHours;

    // The draft holds everything except the two requested courses.
    const reserved = new Set([String(approvedCourse._id), String(pendingCourse._id)]);
    const pool = courses
        .filter((c) => c.creditHours >= 1 && c.creditHours <= 7 && !reserved.has(String(c._id)))
        .sort((a, b) => Number(currentIds.has(String(b._id))) - Number(currentIds.has(String(a._id))));
    const draftCourses = pickExactHours(pool, draftTarget);
    await AdvisingSchedule.create({
        studentId,
        termId,
        createdBy: advisorId,
        status: "draft",
        additionalCourses: draftCourses.map((c) => ({
            course: c._id,
            courseCode: c.courseCode,
            courseName: c.courseName,
            creditHours: c.creditHours,
            addedBy: advisorId,
            addedAt: new Date(),
        })),
    });

    await CourseOffering.updateOne(
        { term: termId, course: approvedCourse._id },
        {
            $set: { isPublished: true },
            $addToSet: { eligibleGroups: [major, currentSemester] },
            $setOnInsert: { slots: [] },
        },
        { upsert: true },
    );

    await StudentInstallment.create({
        student: studentId,
        label: "University installment 2",
        dueAt: new Date(Date.now() + 30 * 86400000),
        status: "Unpaid",
    });

    const line = (course: CourseDoc, isRepeated: boolean) => ({
        course: course._id,
        hours: extraHoursFor(course),
        isRepeated,
        ...priceLine(extraHoursFor(course), isRepeated),
    });
    const request = (course: CourseDoc, passed: boolean, extra: Record<string, unknown>) => {
        const lines = [line(course, false)];
        const totalHours = lines.reduce((sum, l) => sum + l.hours, 0);
        return {
            student: studentId,
            advisor: advisorId,
            term: termId,
            courses: lines,
            totalHours,
            totalCost: lines.reduce((sum, l) => sum + l.subtotal, 0),
            eligibilityChecks: {
                allowance,
                totalAfterRequest: allowance + totalHours,
                graduatingWithinYear: false,
                passed,
            },
            ...extra,
        };
    };
    await ExtraHoursRequest.create([
        request(approvedCourse, true, {
            status: "Approved",
            // Exactly what the Coordinator's approval writes.
            settlementStatus: "Awaiting Payment Choice",
            responseNote: "Approved. Eligibility confirmed.",
            decidedAt: new Date("2026-11-10T09:00:00.000Z"),
        }),
        request(pendingCourse, true, { status: "Pending" }),
        request(approvedCourse, false, {
            status: "Rejected",
            responseNote: "Rejected: a newer request covers this course.",
            decidedAt: new Date("2026-11-05T08:45:00.000Z"),
        }),
    ]);
    await User.updateOne(
        { _id: studentId },
        {
            $set: {
                "student.workflow.status": "Awaiting Payment Choice",
                "student.workflow.termId": termId,
                "student.workflow.updatedAt": new Date(),
            },
        },
    );

    // Wallet payment needs funds. seedWallets resets this student's ledger first, so this adds once per seed.
    const CREDIT = 5000;
    const current = await User.findById(studentId);
    const balanceAfter = (current?.student?.walletBalance ?? 0) + CREDIT;
    await WalletTransaction.create({
        userId: studentId,
        source: "refund",
        amount: CREDIT,
        occurredAt: new Date("2026-11-08T10:00:00.000Z"),
        reference: "REQ-EH-SEED-REFUND",
        referenceKind: "request",
        balanceAfter,
    });
    await User.updateOne({ _id: studentId }, { $set: { "student.walletBalance": balanceAfter } });
}
