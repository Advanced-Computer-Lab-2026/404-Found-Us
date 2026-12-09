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
    /** The supervising Instructor or Advisor. */
    supervisorId: string;
    startDate: Date;
    endDate: Date;
    capacity: number;
    /** Req 137: the most students who can apply; defaults to the capacity. */
    applicationLimit?: number;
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

/**
 * Whole weeks from start to end; a part week counts as a week. The span is
 * rounded to whole days first, so a few stray milliseconds or an hour of
 * daylight saving never add a week.
 */
export function durationWeeksBetween(startDate: Date, endDate: Date) {
    const days = Math.round((endDate.getTime() - startDate.getTime()) / DAY);
    return Math.max(1, Math.ceil(days / 7));
}

/** Teaching staff who may supervise an internship. */
export const SUPERVISOR_ROLES = ["Instructor", "Advisor"] as const;

/**
 * The posting fields saved from the input: the supervisor's name is copied
 * from their account and the duration is worked out from the dates.
 */
async function postingFields(input: PostingInput, session: mongoose.ClientSession) {
    const { supervisorId, ...rest } = input;
    const supervisor = mongoose.isValidObjectId(supervisorId)
        ? await User.findOne({
              _id: supervisorId,
              role: { $in: [...SUPERVISOR_ROLES] },
              isActive: true,
          })
              .session(session)
              .select("fullName")
        : null;
    if (!supervisor)
        throw new InternshipError(400, "Choose an active instructor or advisor as the supervisor");
    // Req 137: the application limit defaults to the capacity (the acceptance
    // limit), and cannot be lower than it.
    const applicationLimit = input.applicationLimit ?? input.capacity;
    if (applicationLimit < input.capacity)
        throw new InternshipError(
            400,
            "The application limit cannot be lower than the acceptance limit (capacity)",
        );
    return {
        ...rest,
        eligibleMajors: [...new Set(input.eligibleMajors)],
        eligibleSemesters: [...new Set(input.eligibleSemesters)].sort((a, b) => a - b),
        supervisor: supervisor._id,
        supervisorName: supervisor.fullName,
        durationWeeks: durationWeeksBetween(input.startDate, input.endDate),
        applicationLimit,
    };
}

/** Checks the dates agree; returns a message, or null when they do. */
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

    const { posting, studentIds } = await mongoose.connection.transaction(async (session) => {
        const fields = await postingFields(input, session);
        const [created] = await InternshipPosting.create(
            [{ ...fields, createdBy: coordinatorId }],
            {
                session,
            },
        );
        const ids = await User.find(
            eligibleStudentFilter(fields.eligibleMajors, fields.eligibleSemesters),
        )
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
        // Req 137: the application limit cannot go below the students who already
        // applied (until Req 138, a sign-up counts as an application).
        if ((input.applicationLimit ?? input.capacity) < signedUp)
            throw new InternshipError(
                409,
                `The application limit cannot be lower than the ${signedUp} student(s) who already applied`,
            );

        const fields = await postingFields(input, session);
        const majors = fields.eligibleMajors;
        const semesters = fields.eligibleSemesters;
        current.set(fields);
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

/**
 * Req 134: signs a student up for a posting. Allowed only when their major and
 * current semester match, the sign-up deadline has not passed (the deadline day
 * still counts, as in Req 132), a seat remains, and they have no other sign-up
 * whose dates overlap this posting's dates.
 *
 * The seat check is atomic: the transaction first writes to the posting itself,
 * so two sign-ups for the same posting cannot both commit. The second one hits
 * a write conflict, is retried by the transaction, and then counts the first
 * one's seat, so the last seat cannot be taken twice.
 */
export async function signUpForPosting(
    id: string,
    student: {
        _id: mongoose.Types.ObjectId;
        student?: { major?: string; currentSemester?: number };
    },
) {
    return mongoose.connection.transaction(async (session) => {
        // Claim the posting first; this write is what serialises sign-ups.
        const touched = await InternshipPosting.updateOne(
            { _id: id, isActive: true },
            { $set: { updatedAt: new Date() } },
            { session },
        );
        if (touched.matchedCount === 0)
            throw new InternshipError(404, "Internship posting not found");
        const posting = await InternshipPosting.findById(id).session(session);
        if (!posting) throw new InternshipError(404, "Internship posting not found");

        const reasons = eligibilityReasons(posting, student.student);
        if (reasons.length > 0) throw new InternshipError(409, reasons.join(" "));

        if (posting.signUpDeadline < signUpCutoff())
            throw new InternshipError(409, "The sign-up deadline for this internship has passed");

        const existing = await InternshipStudent.findOne({
            posting: posting._id,
            student: student._id,
        }).session(session);
        if (existing?.status === "Signed Up")
            throw new InternshipError(409, "You have already signed up for this internship");

        const signedUp = await InternshipStudent.countDocuments({
            posting: posting._id,
            status: "Signed Up",
        }).session(session);
        if (signedUp >= posting.capacity)
            throw new InternshipError(409, "No seats are left in this internship");

        // One active internship per period: overlapping dates count as the same period.
        const mine = await InternshipStudent.find({
            student: student._id,
            status: "Signed Up",
            posting: { $ne: posting._id },
        })
            .session(session)
            .select("posting")
            .lean();
        const clash = await InternshipPosting.findOne({
            _id: { $in: mine.map((l) => l.posting) },
            isActive: true,
            startDate: { $lte: posting.endDate },
            endDate: { $gte: posting.startDate },
        })
            .session(session)
            .select("title");
        if (clash)
            throw new InternshipError(
                409,
                `You are already signed up for "${clash.title}", which overlaps these dates`,
            );

        // The link may be missing if the student became eligible after the
        // posting was made (for example, they moved up a semester).
        const signedUpAt = new Date();
        await InternshipStudent.updateOne(
            { posting: posting._id, student: student._id },
            { $set: { status: "Signed Up", signedUpAt } },
            { upsert: true, session },
        );
        return { posting, signedUpAt };
    });
}

/**
 * Req 135: withdraws a student's sign-up before the sign-up deadline (the
 * deadline day still counts, as in Req 132). The link goes back to "Eligible",
 * which frees the seat, since seats are counted from "Signed Up" links. The
 * update only matches a "Signed Up" link, so withdrawing twice cannot happen.
 */
export async function withdrawFromPosting(id: string, studentId: mongoose.Types.ObjectId) {
    const posting = await InternshipPosting.findOne({ _id: id, isActive: true });
    if (!posting) throw new InternshipError(404, "Internship posting not found");
    if (posting.signUpDeadline < signUpCutoff())
        throw new InternshipError(
            409,
            "The sign-up deadline has passed, so you can no longer withdraw",
        );
    const result = await InternshipStudent.updateOne(
        { posting: posting._id, student: studentId, status: "Signed Up" },
        { $set: { status: "Eligible" }, $unset: { signedUpAt: 1 } },
    );
    if (result.modifiedCount === 0)
        throw new InternshipError(409, "You are not signed up for this internship");
    return posting;
}
