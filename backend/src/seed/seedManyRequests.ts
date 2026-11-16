import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import {
    historyEntry,
    type ExtraHoursHistoryEntry,
} from "../modules/advising_requests/extraHoursHistory.js";

/**
 * Demo data for the Wallet & payments page (Req 95): many extra-hours requests
 * for one student, so every list has several pages, in every state a request
 * can end up in.
 *
 *   npm run seed:requests                       25 requests for advising1
 *   npm run seed:requests -- --count 40         another number
 *   npm run seed:requests -- --email x@y.edu.eg another student
 *   npm run seed:requests -- --clean            remove what this script added
 *
 * Safe for the rest of the app: every request goes into an inactive (past)
 * term, and only finished states are created (never Pending, Failed or
 * awaiting payment), so nothing here blocks a new request, changes a credit
 * allowance or appears as something to pay or decide. No payment or wallet
 * records are created. The Coordinator's response on each ends in "(demo)",
 * which is how --clean finds exactly these requests.
 */
const MARKER = "(demo)";

function readArg(name: string): string | undefined {
    const index = process.argv.indexOf(`--${name}`);
    return index >= 0 ? process.argv[index + 1] : undefined;
}

const DAY = 24 * 60 * 60_000;

// The finished states, repeated in turn so every list has a mix.
const KINDS = ["Paid", "Rejected", "Deferred", "Refunded", "Deferred charge cancelled"] as const;
type Kind = (typeof KINDS)[number];

await mongoose.connect(env.MONGODB_URI);
try {
    if (process.argv.includes("--clean")) {
        const removed = await ExtraHoursRequest.deleteMany({
            responseNote: { $regex: "\\(demo\\)$" },
        });
        console.log(`Removed ${removed.deletedCount} demo requests.`);
    } else {
        const email = readArg("email") ?? "advising1@student.guc.edu.eg";
        const count = Math.min(Math.max(Number(readArg("count") ?? 25), 1), 200);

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
            const hours = i % 4 === 3 ? 6 : 3;
            const line = courses[i % courses.length]!;
            const lines = [
                {
                    course: line._id,
                    hours: 3,
                    isRepeated: i % 3 === 0,
                    pricePerHour: 800,
                    subtotal: 2400,
                },
                ...(hours === 6
                    ? [
                          {
                              course: courses[(i + 5) % courses.length]!._id,
                              hours: 3,
                              isRepeated: false,
                              pricePerHour: 800,
                              subtotal: 2400,
                          },
                      ]
                    : []),
            ];
            const totalCost = hours * 800;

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
                    allowance: 28,
                    totalAfterRequest: 28 + hours,
                    graduatingWithinYear: false,
                    passed: true,
                },
                createdAt: at(0),
                ...fields,
                history,
            });
        }
        console.log(`Added ${count} demo requests for ${email} across ${terms.length} past terms.`);
        console.log("Remove them with: npm run seed:requests -- --clean");
    }
} finally {
    await mongoose.disconnect();
}
