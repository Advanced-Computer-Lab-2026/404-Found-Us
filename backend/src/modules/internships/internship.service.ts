import mongoose from "mongoose";
import { User, STUDENT_ROLES } from "../users/User.js";
import { notify } from "../notifications/notify.js";
import { InternshipPosting, InternshipStudent, type InternshipMajor } from "./InternshipPosting.js";

export class InternshipError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

export interface PostingInput {
    title: string;
    description: string;
    supervisorName: string;
    durationWeeks: number;
    startDate: Date;
    endDate: Date;
    capacity: number;
    signUpDeadline: Date;
    eligibleMajors: InternshipMajor[];
    eligibleSemesters: number[];
}

const DAY = 24 * 60 * 60 * 1000;

/** Checks the dates and duration agree; returns a message, or null when they do. */
export function postingDateProblem(d: PostingInput, now = new Date()): string | null {
    if (d.endDate <= d.startDate) return "The end date must be after the start date";
    if (d.signUpDeadline > d.startDate)
        return "The sign-up deadline must be on or before the start date";
    if (d.signUpDeadline < new Date(now.getTime() - DAY))
        return "The sign-up deadline cannot be in the past";
    const spanWeeks = Math.ceil((d.endDate.getTime() - d.startDate.getTime()) / (7 * DAY));
    if (d.durationWeeks > spanWeeks)
        return `A duration of ${d.durationWeeks} weeks does not fit between the start and end dates (${spanWeeks} weeks)`;
    return null;
}

/** Active students the posting applies to, by major and current semester. */
export function eligibleStudentFilter(majors: InternshipMajor[], semesters: number[]) {
    return {
        role: { $in: [...STUDENT_ROLES] },
        isActive: true,
        "student.major": { $in: majors },
        "student.currentSemester": { $in: semesters },
    };
}

/**
 * Req 129: creates the posting and links it to every eligible student in one
 * transaction, so the posting is visible to them as soon as it exists. Each
 * linked student is then notified.
 */
export async function createPosting(input: PostingInput, coordinatorId: mongoose.Types.ObjectId) {
    const problem = postingDateProblem(input);
    if (problem) throw new InternshipError(400, problem);
    const majors = [...new Set(input.eligibleMajors)];
    const semesters = [...new Set(input.eligibleSemesters)].sort((a, b) => a - b);

    const { posting, studentIds } = await mongoose.connection.transaction(async (session) => {
        const [created] = await InternshipPosting.create(
            [{ ...input, eligibleMajors: majors, eligibleSemesters: semesters, createdBy: coordinatorId }],
            { session },
        );
        const ids = await User.find(eligibleStudentFilter(majors, semesters))
            .session(session)
            .distinct("_id");
        if (ids.length > 0)
            await InternshipStudent.insertMany(
                ids.map((student) => ({ posting: created!._id, student })),
                { session },
            );
        return { posting: created!, studentIds: ids };
    });

    await notify(studentIds, {
        type: "SYSTEM",
        title: "New internship posting",
        body: `"${posting.title}" is open to you. Sign up before ${posting.signUpDeadline.toDateString()}.`,
        link: { kind: "internship", id: posting._id.toString() },
        event: `internship-posted:${posting._id.toString()}`,
    });
    return { posting, eligibleCount: studentIds.length };
}
