import mongoose from "mongoose";
import { User, STUDENT_ROLES } from "../users/User.js";
import { notify } from "../notifications/notify.js";
import {
    APPLICATION_STATUSES,
    InternshipPosting,
    InternshipStudent,
    type InternshipMajor,
} from "./InternshipPosting.js";

/** Matches every application, decided or not (Req 137, 141). */
const ANY_APPLICATION = { $in: [...APPLICATION_STATUSES] };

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
        return "The application deadline must be on or before the start date";
    const kept = unchangedDeadline?.getTime() === d.signUpDeadline.getTime();
    if (!kept && d.signUpDeadline < new Date(now.getTime() - DAY))
        return "The application deadline cannot be in the past";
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
        body: `"${posting.title}" is open to you. Apply before ${posting.signUpDeadline.toDateString()}.`,
        link: { kind: "internship", id: posting._id.toString() },
        event: `internship-posted:${posting._id.toString()}`,
    });
}

/**
 * Req 131: updates a posting. The application limit cannot go below the number
 * of students who applied, and the capacity cannot go below the number accepted
 * (Req 137, 141). If the eligible majors or semesters
 * change, the posting is linked to students who now match, and unlinked from
 * students who no longer match and have not applied (an applicant keeps their
 * place).
 */
export async function updatePosting(id: string, input: PostingInput) {
    const { posting, added } = await mongoose.connection.transaction(async (session) => {
        const current = await InternshipPosting.findById(id).session(session);
        if (!current) throw new InternshipError(404, "Internship posting not found");
        const problem = postingDateProblem(input, new Date(), current.signUpDeadline);
        if (problem) throw new InternshipError(400, problem);

        // Req 137-138: the application limit cannot go below the students who
        // already applied (decided or not). Req 141: the capacity, the
        // acceptance limit, cannot go below the students already accepted.
        const applied = await InternshipStudent.countDocuments({
            posting: current._id,
            status: ANY_APPLICATION,
        }).session(session);
        if ((input.applicationLimit ?? input.capacity) < applied)
            throw new InternshipError(
                409,
                `The application limit cannot be lower than the ${applied} student(s) who already applied`,
            );
        const accepted = await InternshipStudent.countDocuments({
            posting: current._id,
            status: "Accepted",
        }).session(session);
        if (input.capacity < accepted)
            throw new InternshipError(
                409,
                `The acceptance limit cannot be lower than the ${accepted} student(s) already accepted`,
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

/** Req 131: deletes a posting and its student links, unless someone applied. */
export async function deletePosting(id: string) {
    await mongoose.connection.transaction(async (session) => {
        const posting = await InternshipPosting.findById(id).session(session);
        if (!posting) throw new InternshipError(404, "Internship posting not found");
        const applied = await InternshipStudent.countDocuments({
            posting: posting._id,
            status: ANY_APPLICATION,
        }).session(session);
        if (applied > 0)
            throw new InternshipError(
                409,
                `This posting cannot be deleted: ${applied} student(s) have applied`,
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
 * Req 138: a student applies for a posting; their status becomes "Applied"
 * until the supervisor decides (Req 141). Allowed only when their major and
 * current semester match, the deadline has not passed (the deadline day still
 * counts, as in Req 132), and an application slot remains (the posting's
 * application limit, Req 137). The "one internship per period" rule is checked
 * when a student is accepted (Req 141), so applying to overlapping
 * internships is allowed.
 *
 * The slot check is atomic: the transaction first writes to the posting itself,
 * so two applications for the same posting cannot both commit. The second one
 * hits a write conflict, is retried by the transaction, and then counts the
 * first one, so the last slot cannot be taken twice.
 */
export async function applyForPosting(
    id: string,
    student: {
        _id: mongoose.Types.ObjectId;
        student?: { major?: string; currentSemester?: number };
    },
) {
    return mongoose.connection.transaction(async (session) => {
        // Claim the posting first; this write is what serialises applications.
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
            throw new InternshipError(
                409,
                "The application deadline for this internship has passed",
            );

        const existing = await InternshipStudent.findOne({
            posting: posting._id,
            student: student._id,
        }).session(session);
        if (existing?.status === "Applied")
            throw new InternshipError(409, "You have already applied for this internship");
        // Req 141: a decision is final, so a decided student cannot apply again.
        if (existing?.status === "Accepted" || existing?.status === "Rejected")
            throw new InternshipError(
                409,
                `Your application was already ${existing.status.toLowerCase()}`,
            );

        // Every application counts, decided or not (Req 137, 141).
        const applied = await InternshipStudent.countDocuments({
            posting: posting._id,
            status: ANY_APPLICATION,
        }).session(session);
        if (applied >= (posting.applicationLimit ?? posting.capacity))
            throw new InternshipError(409, "No application slots are left for this internship");

        // The link may be missing if the student became eligible after the
        // posting was made (for example, they moved up a semester).
        const appliedAt = new Date();
        await InternshipStudent.updateOne(
            { posting: posting._id, student: student._id },
            {
                $set: { status: "Applied", appliedAt },
                // Req 143: applying again after withdrawing starts a fresh application.
                $unset: { decidedAt: 1, decidedBy: 1, decisionNote: 1, withdrawnAt: 1 },
            },
            { upsert: true, session },
        );
        return { posting, appliedAt };
    });
}

/**
 * Req 135, 138 and 143: withdraws a student's pending application before the
 * deadline (the deadline day still counts, as in Req 132). The link becomes
 * "Withdrawn", which frees its application slot. An accepted or rejected
 * application cannot be withdrawn: the decision is final. The update only
 * matches a pending link, so withdrawing twice cannot happen.
 */
export async function withdrawFromPosting(id: string, studentId: mongoose.Types.ObjectId) {
    const posting = await InternshipPosting.findOne({ _id: id, isActive: true });
    if (!posting) throw new InternshipError(404, "Internship posting not found");
    if (posting.signUpDeadline < signUpCutoff())
        throw new InternshipError(
            409,
            "The application deadline has passed, so you can no longer withdraw",
        );
    const result = await InternshipStudent.updateOne(
        { posting: posting._id, student: studentId, status: "Applied" },
        { $set: { status: "Withdrawn", withdrawnAt: new Date() } },
    );
    if (result.modifiedCount === 0) {
        const link = await InternshipStudent.findOne({ posting: posting._id, student: studentId })
            .select("status")
            .lean();
        throw new InternshipError(
            409,
            link?.status === "Accepted"
                ? "An accepted application cannot be withdrawn"
                : link?.status === "Rejected"
                  ? "A rejected application cannot be withdrawn"
                  : link?.status === "Withdrawn"
                  ? "You have already withdrawn this application"
                  : "You have not applied for this internship",
        );
    }
    return posting;
}

/**
 * Req 141: the posting's supervisor accepts or rejects an applicant. Only a
 * pending ("Applied") application can be decided, and the decision is final.
 * Accepting needs a free seat (accepted < capacity) and fails if the student is
 * already accepted into another internship whose dates overlap (one internship
 * per period). Like applying, the transaction first writes to the posting, so
 * two acceptances for the same posting cannot both commit and the last seat is
 * given once.
 */
export async function decideApplication(
    postingId: string,
    linkId: string,
    supervisorId: mongoose.Types.ObjectId,
    decision: "accept" | "reject",
    note?: string,
) {
    return mongoose.connection.transaction(async (session) => {
        // Only the posting's own supervisor; anyone else gets "not found".
        const touched = await InternshipPosting.updateOne(
            { _id: postingId, supervisor: supervisorId },
            { $set: { updatedAt: new Date() } },
            { session },
        );
        if (touched.matchedCount === 0)
            throw new InternshipError(404, "Internship posting not found");
        const posting = await InternshipPosting.findById(postingId).session(session);
        if (!posting) throw new InternshipError(404, "Internship posting not found");

        const link = await InternshipStudent.findOne({ _id: linkId, posting: posting._id }).session(
            session,
        );
        if (!link) throw new InternshipError(404, "Applicant not found");
        if (link.status === "Accepted" || link.status === "Rejected")
            throw new InternshipError(
                409,
                `This application was already ${link.status.toLowerCase()}`,
            );
        if (link.status !== "Applied")
            throw new InternshipError(409, "This student has not applied for this internship");

        if (decision === "accept") {
            const accepted = await InternshipStudent.countDocuments({
                posting: posting._id,
                status: "Accepted",
            }).session(session);
            if (accepted >= posting.capacity)
                throw new InternshipError(
                    409,
                    "No seats are left: the acceptance limit has been reached",
                );

            // One active internship per period: overlapping dates count as the same period.
            const others = await InternshipStudent.find({
                student: link.student,
                status: "Accepted",
                posting: { $ne: posting._id },
            })
                .session(session)
                .select("posting")
                .lean();
            const clash = await InternshipPosting.findOne({
                _id: { $in: others.map((l) => l.posting) },
                isActive: true,
                startDate: { $lte: posting.endDate },
                endDate: { $gte: posting.startDate },
            })
                .session(session)
                .select("title");
            if (clash)
                throw new InternshipError(
                    409,
                    `This student is already accepted into "${clash.title}", which overlaps these dates`,
                );
        }

        link.set({
            status: decision === "accept" ? "Accepted" : "Rejected",
            decidedAt: new Date(),
            decidedBy: supervisorId,
            decisionNote: note?.trim() || undefined,
        });
        await link.save({ session });
        return { posting, link };
    });
}
