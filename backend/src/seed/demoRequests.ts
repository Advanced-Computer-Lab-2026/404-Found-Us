import type mongoose from "mongoose";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import {
    historyEntry,
    type ExtraHoursHistoryEntry,
} from "../modules/advising_requests/extraHoursHistory.js";
import { getStandardAllowance, priceLine } from "../modules/advising_requests/extraHours.helpers.js";

// Demo data for the Wallet & payments page (Req 95), added by
// `npm run revert -- 95`. Expects an open mongoose connection.
// A handful of finished requests, one of every end state, each obeying the Req 83
// rules: repeated-course hours cost EGP 1,000 and new-course hours EGP 800, and a
// student not graduating within a year gets at most 3 hours above the allowance.
export const DEMO_REQUEST_COUNT = 6;
const MARKER = "(demo)";

const DAY = 24 * 60 * 60_000;

// The finished states, repeated in turn so every list has a mix.
const KINDS = ["Paid", "Rejected", "Deferred", "Refunded", "Deferred charge cancelled"] as const;
type Kind = (typeof KINDS)[number];

export async function addDemoRequests(email: string, requested: number): Promise<number> {
    const count = Math.min(Math.max(requested, 1), 50);
    const student = await User.findOne({ email, role: "Advising Student" });
    if (!student?.student) throw new Error(`No advising student with the email ${email}`);
    const advisorId = student.student.assignedAdvisorId;
    if (!advisorId) throw new Error("That student has no assigned advisor");
    const coordinator = await User.findOne({ role: "Coordinator" });
    if (!coordinator) throw new Error("No Coordinator exists; run the main seed first");
    
    const terms = await AcademicTerm.find({ isActive: false }).sort({ createdAt: -1 });
    if (terms.length === 0)
        throw new Error("No past (inactive) term exists to hold the requests");
    const courses = await Course.find().limit(12);
    if (courses.length < 2)
        throw new Error("Not enough courses exist; run the main seed first");
    
    const money = (amount: number) =>
        `EGP ${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
    const approvedNotes = [
        "Approved. Eligibility confirmed.",
        "Approved: within the credit-hour allowance for a graduating student.",
        "Approved after reviewing the student's record.",
    ];
    const rejectedNotes = [
        "Rejected: a newer request covers this course.",
        "Rejected: the student is over the allowed hours.",
        "Rejected: the course is not offered this term.",
    ];
    
    for (let i = 0; i < count; i++) {
        const kind: Kind = KINDS[i % KINDS.length]!;
        // Mostly one 3-hour course. Every fourth request is a graduating student's
        // 4 hours over two courses (one repeated, one new): 3,600 EGP, itemized.
        const graduating = i % 4 === 3;
        const hours = graduating ? 4 : 3;
        const lineHours = graduating ? [2, 2] : [3];
        const lines = lineHours.map((lineHoursEach, n) => {
            const isRepeated = n === 0 && i % 3 === 0;
            return {
                course: courses[(i + n * 5) % courses.length]!._id,
                hours: lineHoursEach,
                isRepeated,
                ...priceLine(lineHoursEach, isRepeated),
            };
        });
        const totalCost = lines.reduce((sum, line) => sum + line.subtotal, 0);
        const allowance = getStandardAllowance(student.student.currentSemester);
    
        // Newest first: one request about every four days, going back.
        const submitted = Date.now() - (i + 1) * 4 * DAY;
        const at = (days: number) => new Date(submitted + days * DAY);
        const entry = (
            days: number,
            event: Parameters<typeof historyEntry>[0],
            by?: mongoose.Types.ObjectId | null,
            note?: string,
        ): ExtraHoursHistoryEntry => ({ ...historyEntry(event, by, note), at: at(days) });
    
        const approvedNote = `${approvedNotes[i % approvedNotes.length]!} ${MARKER}`;
        const history: ExtraHoursHistoryEntry[] = [];
        const fields: Record<string, unknown> = {};
    
        if (kind === "Rejected") {
            const note = `${rejectedNotes[i % rejectedNotes.length]!} ${MARKER}`;
            history.push(entry(1, "Rejected", coordinator._id, note));
            Object.assign(fields, { status: "Rejected", responseNote: note, decidedAt: at(1) });
        } else {
            // Every other kind starts with an approval.
            history.push(
                entry(1, "Approved", coordinator._id, approvedNote),
                entry(1, "Awaiting Payment Choice"),
            );
            Object.assign(fields, {
                status: "Approved",
                responseNote: approvedNote,
                decidedAt: at(1),
            });
    
            if (kind === "Paid" || kind === "Refunded") {
                history.push(
                    entry(2, "Paid", student._id, `${money(totalCost)} paid from the wallet.`),
                );
                Object.assign(fields, {
                    settlementOption: "Pay Now",
                    settlementStatus: "Paid",
                    activatedAt: at(2),
                });
                if (kind === "Refunded") {
                    history.push(
                        entry(
                            5,
                            "Refunded",
                            coordinator._id,
                            `Request cancelled and ${money(totalCost)} refunded to the wallet. Reason: Student dropped the course`,
                        ),
                    );
                    Object.assign(fields, {
                        status: "Cancelled",
                        settlementStatus: "Refunded to Wallet",
                        activatedAt: undefined,
                    });
                }
            } else {
                history.push(
                    entry(
                        2,
                        "Deferred to Next Installment",
                        student._id,
                        `${money(totalCost)} added to the installment "University installment 2".`,
                    ),
                );
                Object.assign(fields, {
                    settlementOption: "Next Installment",
                    settlementStatus: "Deferred to Next Installment",
                    activatedAt: at(2),
                });
                if (kind === "Deferred charge cancelled") {
                    history.push(
                        entry(
                            5,
                            "Cancelled",
                            coordinator._id,
                            `Request cancelled and the ${money(totalCost)} deferred charge removed. Reason: Charge withdrawn`,
                        ),
                    );
                    Object.assign(fields, {
                        status: "Cancelled",
                        settlementStatus: "Deferred Charge Cancelled",
                        activatedAt: undefined,
                    });
                }
            }
        }
    
        await ExtraHoursRequest.create({
            student: student._id,
            advisor: advisorId,
            term: terms[i % terms.length]!._id,
            courses: lines,
            totalHours: hours,
            totalCost,
            eligibilityChecks: {
                allowance,
                totalAfterRequest: allowance + hours,
                graduatingWithinYear: graduating,
                passed: true,
            },
            createdAt: at(0),
            ...fields,
            history,
        });
    }
    return count;
}
