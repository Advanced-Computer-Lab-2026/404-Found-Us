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

/**
 * Req 132: a posting is open while its sign-up deadline is no more than a day
 * behind `now`. Deadlines are dates (stored at 00:00 UTC), so the whole
 * deadline day counts as open.
 */
export function signUpCutoff(now = new Date()) {
    return new Date(now.getTime() - DAY);
}

/** Checks the dates and duration agree; returns a message, or null when they do. */
export function postingDateProblem(
    d: PostingInput,
    now = new Date(),
    /** On an update, a deadline that already passed may stay as it is. */
    unchangedDeadline?: Date,
): string | null {
    if (d.endDate <= d.startDate) return "The end date must be after the start date";
    if (d.signUpDeadline > d.startDate)
        return "The sign-up deadline must be on or before the start date";
    const kept = unchangedDeadline?.getTime() === d.signUpDeadline.getTime();
    if (!kept && d.signUpDeadline < new Date(now.getTime() - DAY))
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

    await notifyNewlyEligible(studentIds, posting);
    return { posting, eligibleCount: studentIds.length };
}

// The event key is per posting, and notify() dedupes per student, so a student
// linked again by an update is never told twice.
async function notifyNewlyEligible(
    studentIds: mongoose.Types.ObjectId[],
    posting: { _id: mongoose.Types.ObjectId; title: string; signUpDeadline: Date },
) {
    await notify(studentIds, {
        type: "SYSTEM",
        title: "New internship posting",
        body: `"${posting.title}" is open to you. Sign up before ${posting.signUpDeadline.toDateString()}.`,
        link: { kind: "internship", id: posting._id.toString() },
        event: `internship-posted:${posting._id.toString()}`,
    });
}

/**
 * Req 131: updates a posting. Capacity cannot go below the number of students
 * who signed up. If the eligible majors or semesters change, the posting is
 * linked to students who now match, and unlinked from students who no longer
 * match and have not signed up (a signed-up student keeps their place).
 */
export async function updatePosting(id: string, input: PostingInput) {
    const majors = [...new Set(input.eligibleMajors)];
    const semesters = [...new Set(input.eligibleSemesters)].sort((a, b) => a - b);

    const { posting, added } = await mongoose.connection.transaction(async (session) => {
        const current = await InternshipPosting.findById(id).session(session);
        if (!current) throw new InternshipError(404, "Internship posting not found");
        const problem = postingDateProblem(input, new Date(), current.signUpDeadline);
        if (problem) throw new InternshipError(400, problem);

        const signedUp = await InternshipStudent.countDocuments({
            posting: current._id,
            status: "Signed Up",
        }).session(session);
        if (input.capacity < signedUp)
            throw new InternshipError(
                409,
                `Capacity cannot be lower than the ${signedUp} student(s) already signed up`,
            );

        current.set({ ...input, eligibleMajors: majors, eligibleSemesters: semesters });
        await current.save({ session });

        // Re-link students to match the (possibly new) eligibility.
        const matching = await User.find(eligibleStudentFilter(majors, semesters))
            .session(session)
            .distinct("_id");
        const linked = await InternshipStudent.find({ posting: current._id })
            .session(session)
            .select("student status")
            .lean();
        const linkedIds = new Set(linked.map((l) => String(l.student)));
        const matchingIds = new Set(matching.map(String));
        const toAdd = matching.filter((s) => !linkedIds.has(String(s)));
        const toRemove = linked
            .filter((l) => l.status === "Eligible" && !matchingIds.has(String(l.student)))
            .map((l) => l._id);
        if (toAdd.length > 0)
            await InternshipStudent.insertMany(
                toAdd.map((student) => ({ posting: current._id, student })),
                { session },
            );
        if (toRemove.length > 0)
            await InternshipStudent.deleteMany({ _id: { $in: toRemove } }, { session });
        return { posting: current, added: toAdd };
    });

    await notifyNewlyEligible(added, posting);
    return posting;
}

/** Req 131: deletes a posting and its student links, unless someone signed up. */
export async function deletePosting(id: string) {
    await mongoose.connection.transaction(async (session) => {
        const posting = await InternshipPosting.findById(id).session(session);
        if (!posting) throw new InternshipError(404, "Internship posting not found");
        const signedUp = await InternshipStudent.countDocuments({
            posting: posting._id,
            status: "Signed Up",
        }).session(session);
        if (signedUp > 0)
            throw new InternshipError(
                409,
                `This posting cannot be deleted: ${signedUp} student(s) have signed up`,
            );
        await InternshipStudent.deleteMany({ posting: posting._id }, { session });
        await posting.deleteOne({ session });
    });
}

/**
 * Req 133: the reasons a student is not eligible for a posting (wrong major,
 * wrong semester, or both); an empty list means they are eligible. Uses the
 * student's current major and semester, the same rule as eligibleStudentFilter.
 */
export function eligibilityReasons(
    posting: { eligibleMajors: readonly string[]; eligibleSemesters: readonly number[] },
    student: { major?: string; currentSemester?: number } | undefined,
): string[] {
    const reasons: string[] = [];
    const major = student?.major;
    const semester = student?.currentSemester;
    if (!major || !posting.eligibleMajors.includes(major))
        reasons.push(
            `Wrong major: this internship is for ${posting.eligibleMajors.join(", ")} students, and your major is ${major ?? "not set"}.`,
        );
    if (semester === undefined || !posting.eligibleSemesters.includes(semester))
        reasons.push(
            `Wrong semester: this internship is for semester ${posting.eligibleSemesters.join(", ")}, and you are in semester ${semester ?? "not set"}.`,
        );
    return reasons;
}
