import { Router, type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, isStudentRole } from "../users/User.js";
import {
    APPLICATION_STATUSES,
    INTERNSHIP_MAJORS,
    INTERNSHIP_STUDENT_STATUSES,
    InternshipPosting,
    InternshipStudent,
} from "./InternshipPosting.js";
import {
    createPosting,
    decideApplication,
    deletePosting,
    eligibilityReasons,
    InternshipError,
    SUPERVISOR_ROLES,
    signUpCutoff,
    applyForPosting,
    withdrawFromPosting,
    updatePosting,
} from "./internship.service.js";
// Req 136 and 144: application and withdrawal notifications.
import { notify, studentLabel } from "../notifications/notify.js";

/**
 * Req 144: notifies the posting's supervisor (not the Coordinators) of an
 * application or a withdrawal. Postings saved before the supervisor was chosen
 * from a list have no supervisor account, so nobody is notified for those.
 */
async function notifySupervisor(
    posting: { supervisor?: mongoose.Types.ObjectId | null },
    message: Parameters<typeof notify>[1],
) {
    if (posting.supervisor) await notify(posting.supervisor, message);
}

// Req 129: Coordinators create internal internship postings; each posting is
// linked to every eligible student, who sees it straight away.
export const internshipRouter = Router();
internshipRouter.use(requireAuth);

const date = z.coerce.date({ error: "A valid date is required" });
const postingInput = z.object({
    title: z.string().trim().min(1, "Title is required").max(160),
    description: z.string().trim().min(1, "Description is required").max(4000),
    // The supervisor is chosen from the instructors and advisors; the duration
    // is worked out from the dates, so neither is typed in.
    supervisorId: z.string({ error: "Choose a supervisor" }).trim().min(1, "Choose a supervisor"),
    startDate: date,
    endDate: date,
    capacity: z.number().int().min(1, "Capacity must be at least 1").max(1000),
    // Req 137: optional; defaults to the capacity (checked >= capacity in the service).
    applicationLimit: z
        .number()
        .int()
        .min(1, "The application limit must be at least 1")
        .max(1000)
        .optional(),
    signUpDeadline: date,
    eligibleMajors: z.array(z.enum(INTERNSHIP_MAJORS)).min(1, "Choose at least one major"),
    eligibleSemesters: z
        .array(z.number().int().min(1).max(10))
        .min(1, "Choose at least one semester"),
});

// Administrators may view every posting and its students, but only
// Coordinators create postings (Req 129).
function staffViewer(role: string) {
    return role === "Coordinator" || role === "Administrator";
}
// Instructors and Advisors supervise internships: they see the postings they
// supervise and who applied, read-only.
function supervisorRole(role: string) {
    return SUPERVISOR_ROLES.some((r) => r === role);
}
/** The postings this staff member may read: every posting, or the ones they supervise. */
function staffPostingFilter(viewer: { _id: mongoose.Types.ObjectId; role: string }) {
    if (staffViewer(viewer.role)) return {};
    if (supervisorRole(viewer.role)) return { supervisor: viewer._id };
    throw new InternshipError(403, "Only staff may view internship postings");
}
function coordinatorOnly(role: string) {
    if (role !== "Coordinator")
        throw new InternshipError(403, "Only coordinators may manage internship postings");
}
function postingId(value: unknown) {
    const id = String(value);
    if (!mongoose.isValidObjectId(id)) throw new InternshipError(400, "Invalid posting ID");
    return id;
}

interface LinkCount {
    eligible: number;
    /** Every application, decided or not (Req 137-138). */
    applied: number;
    /** Req 141. */
    accepted: number;
    rejected: number;
}

/** Per posting: students linked to it (any status), who applied, and the decisions. */
async function linkCounts(ids: mongoose.Types.ObjectId[]) {
    const rows = await InternshipStudent.aggregate<{ _id: mongoose.Types.ObjectId } & LinkCount>([
        { $match: { posting: { $in: ids } } },
        {
            $group: {
                _id: "$posting",
                eligible: { $sum: 1 },
                applied: {
                    $sum: { $cond: [{ $in: ["$status", [...APPLICATION_STATUSES]] }, 1, 0] },
                },
                accepted: { $sum: { $cond: [{ $eq: ["$status", "Accepted"] }, 1, 0] } },
                rejected: { $sum: { $cond: [{ $eq: ["$status", "Rejected"] }, 1, 0] } },
            },
        },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
}

// Req 130 and 137-138: capacity (the acceptance limit) and the seats left, the
// application limit and the application slots left, and who applied.
function withSeats<T extends { _id: mongoose.Types.ObjectId; capacity: number }>(
    posting: T,
    counts: Map<string, LinkCount>,
) {
    const c = counts.get(String(posting._id)) ?? {
        eligible: 0,
        applied: 0,
        accepted: 0,
        rejected: 0,
    };
    // Req 137: the application limit (older postings: the capacity).
    const applicationLimit =
        (posting as { applicationLimit?: number | null }).applicationLimit ?? posting.capacity;
    return {
        ...posting,
        eligibleCount: c.eligible,
        appliedCount: c.applied,
        // Req 141: seats are taken by accepted students.
        acceptedCount: c.accepted,
        rejectedCount: c.rejected,
        remainingSeats: Math.max(0, posting.capacity - c.accepted),
        applicationLimit,
        remainingApplications: Math.max(0, applicationLimit - c.applied),
    };
}

internshipRouter.post("/", async (req, res, next) => {
    try {
        coordinatorOnly(req.user!.role);
        const parsed = postingInput.safeParse(req.body);
        if (!parsed.success)
            throw new InternshipError(400, parsed.error.issues.map((i) => i.message).join(". "));
        const { posting, eligibleCount } = await createPosting(parsed.data, req.user!._id);
        res.status(201).json({
            ...posting.toObject(),
            eligibleCount,
            appliedCount: 0,
            acceptedCount: 0,
            rejectedCount: 0,
            remainingSeats: posting.capacity,
            // Req 137: nobody has applied yet.
            remainingApplications: posting.applicationLimit ?? posting.capacity,
        });
    } catch (error) {
        next(error);
    }
});

internshipRouter.get("/", async (req, res, next) => {
    try {
        // Coordinators and Administrators see every posting; supervisors their own.
        const postings = await InternshipPosting.find(staffPostingFilter(req.user!))
            .sort({ createdAt: -1 })
            .lean();
        const counts = await linkCounts(postings.map((p) => p._id));
        res.json(postings.map((p) => withSeats(p, counts)));
    } catch (error) {
        next(error);
    }
});

// The signed-in student's postings: the ones linked to them.
internshipRouter.get("/mine", async (req, res, next) => {
    try {
        if (!isStudentRole(req.user!.role))
            throw new InternshipError(403, "Only students have internship postings");
        // Req 132: only postings still open for sign-up.
        res.json(await linkedPostings(req.user!._id, true));
    } catch (error) {
        next(error);
    }
});

// A student's postings, for the student details page.
internshipRouter.get("/students/:studentId", async (req, res, next) => {
    try {
        const viewer = req.user!;
        const student = await User.findOne({
            "student.studentId": String(req.params.studentId),
        }).select("student.assignedAdvisorId role");
        if (!student || !isStudentRole(student.role))
            throw new InternshipError(404, "Student not found");
        const allowed =
            viewer.role === "Coordinator" ||
            viewer.role === "Administrator" ||
            String(viewer._id) === String(student._id) ||
            (viewer.role === "Advisor" &&
                String(student.student?.assignedAdvisorId) === String(viewer._id));
        if (!allowed) throw new InternshipError(403, "Forbidden");
        res.json(await linkedPostings(student._id));
    } catch (error) {
        next(error);
    }
});

internshipRouter.get("/:id", async (req, res, next) => {
    try {
        const id = postingId(req.params.id);
        const viewer = req.user!;
        // Students need a link to the posting; supervisors read only their own.
        if (!staffViewer(viewer.role) && !supervisorRole(viewer.role)) {
            const link = await InternshipStudent.findOne({ posting: id, student: viewer._id });
            if (!link) throw new InternshipError(404, "Internship posting not found");
        }
        const posting = await InternshipPosting.findOne({
            _id: id,
            ...(supervisorRole(viewer.role) ? { supervisor: viewer._id } : {}),
        }).lean();
        if (!posting) throw new InternshipError(404, "Internship posting not found");
        res.json(withSeats(posting, await linkCounts([posting._id])));
    } catch (error) {
        next(error);
    }
});

/**
 * Req 140: applicants in priority order, so a supervisor sees who to consider
 * first: advising students before normal students, then the higher semester
 * first. Ties keep the order they come in (earliest application first), since
 * Array.prototype.sort is stable.
 */
type PopulatedStudent = { student?: { studentType?: string; currentSemester?: number } } | null;
function byPriority<T extends { student: unknown }>(links: T[]) {
    const rank = (link: T) => {
        const profile = (link.student as PopulatedStudent)?.student;
        return {
            advising: profile?.studentType === "Advising" ? 0 : 1,
            semester: profile?.currentSemester ?? 0,
        };
    };
    return [...links].sort((a, b) => {
        const x = rank(a);
        const y = rank(b);
        return x.advising - y.advising || y.semester - x.semester;
    });
}

// The students a posting is linked to; `?status=Applied` gives only those
// who applied (Req 130, 138), in priority order (Req 140).
internshipRouter.get("/:id/students", async (req, res, next) => {
    try {
        const id = postingId(req.params.id);
        // A supervisor sees the students of the postings they supervise.
        const filter = staffPostingFilter(req.user!);
        const raw = req.query.status === undefined ? undefined : String(req.query.status);
        const status = INTERNSHIP_STUDENT_STATUSES.find((s) => s === raw);
        if (raw !== undefined && !status) throw new InternshipError(400, "Unknown status");
        if (!(await InternshipPosting.exists({ _id: id, ...filter })))
            throw new InternshipError(404, "Internship posting not found");
        const links = await InternshipStudent.find({ posting: id, ...(status ? { status } : {}) })
            .populate(
                "student",
                // Req 140: the student type, for the Advising / Normal tag and the priority.
                // Req 141: GPA, standing and completed hours, for the supervisor's decision.
                "fullName email student.studentId student.major student.currentSemester student.studentType student.gpa student.academicStanding student.completedHours",
            )
            .sort(status === "Applied" ? { appliedAt: 1, createdAt: 1 } : { createdAt: 1 })
            .lean();
        const weeks = await internshipWeeksOf(
            links.flatMap((l) =>
                l.student ? [(l.student as { _id: mongoose.Types.ObjectId })._id] : [],
            ),
        );
        // Each applicant's internship weeks so far, for the supervisor's decision.
        const rows = links.map((l) => ({
            ...l,
            internshipWeeks: weeks.get(String((l.student as { _id?: unknown } | null)?._id)) ?? {
                completed: 0,
                inProgress: 0,
            },
        }));
        res.json(status === "Applied" ? byPriority(rows) : rows);
    } catch (error) {
        next(error);
    }
});

/**
 * Internship weeks per student, from the internships they were accepted to:
 * completed once the end date has passed, in progress until then. Applied,
 * rejected and withdrawn ones add nothing.
 */
async function internshipWeeksOf(studentIds: mongoose.Types.ObjectId[]) {
    const weeks = new Map<string, { completed: number; inProgress: number }>();
    if (studentIds.length === 0) return weeks;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const accepted = await InternshipStudent.find({
        student: { $in: studentIds },
        status: "Accepted",
    })
        .populate<{ posting: { durationWeeks: number; endDate: Date; isActive: boolean } | null }>(
            "posting",
            "durationWeeks endDate isActive",
        )
        .lean();
    for (const a of accepted) {
        if (!a.posting?.isActive) continue;
        const key = String(a.student);
        const w = weeks.get(key) ?? { completed: 0, inProgress: 0 };
        if (a.posting.endDate < startOfToday) w.completed += a.posting.durationWeeks;
        else w.inProgress += a.posting.durationWeeks;
        weeks.set(key, w);
    }
    return weeks;
}

// Req 131: update a posting; the application limit cannot go below the applicants.
internshipRouter.put("/:id", async (req, res, next) => {
    try {
        coordinatorOnly(req.user!.role);
        const id = postingId(req.params.id);
        const parsed = postingInput.safeParse(req.body);
        if (!parsed.success)
            throw new InternshipError(400, parsed.error.issues.map((i) => i.message).join(". "));
        const posting = await updatePosting(id, parsed.data);
        res.json(withSeats(posting.toObject(), await linkCounts([posting._id])));
    } catch (error) {
        next(error);
    }
});

// Req 131: delete a posting that nobody has applied for.
internshipRouter.delete("/:id", async (req, res, next) => {
    try {
        coordinatorOnly(req.user!.role);
        await deletePosting(postingId(req.params.id));
        res.json({ message: "Internship posting deleted" });
    } catch (error) {
        next(error);
    }
});

/**
 * The postings linked to a student, newest first, each with its seats.
 * `openOnly` (Req 132) hides postings whose sign-up deadline has passed; the
 * deadline day itself still counts as open.
 */
async function linkedPostings(studentId: mongoose.Types.ObjectId, openOnly = false) {
    const match: Record<string, unknown> = { isActive: true };
    if (openOnly) match.signUpDeadline = { $gte: signUpCutoff() };
    const links = await InternshipStudent.find({ student: studentId })
        .populate<{ posting: PostingDoc | null }>({ path: "posting", match })
        .sort({ createdAt: -1 })
        .lean();
    const shown = links.filter((l): l is typeof l & { posting: PostingDoc } => l.posting !== null);
    const counts = await linkCounts(shown.map((l) => l.posting._id));
    return shown.map((l) => ({
        status: l.status,
        linkedAt: l.createdAt,
        appliedAt: l.appliedAt,
        // Req 141 and 143: the decision and the withdrawal, for "My applications".
        decidedAt: l.decidedAt,
        decisionNote: l.decisionNote,
        withdrawnAt: l.withdrawnAt,
        posting: withSeats(l.posting, counts),
    }));
}
type PostingDoc = { _id: mongoose.Types.ObjectId; capacity: number } & Record<string, unknown>;

// Req 133: a student opens one internship and sees its full details, and
// whether they are eligible, with the reason when they are not (wrong major
// or semester). Any active posting can be opened, so the reason can be shown.
// Placed above the error handler below so InternshipError keeps its status.
internshipRouter.get("/:id/view", async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role))
            throw new InternshipError(403, "Only students can view internships this way");
        const id = postingId(req.params.id);
        const posting = await InternshipPosting.findOne({ _id: id, isActive: true }).lean();
        if (!posting) throw new InternshipError(404, "Internship posting not found");
        const link = await InternshipStudent.findOne({ posting: id, student: viewer._id })
            .select("status decisionNote")
            .lean();
        const reasons = eligibilityReasons(posting, viewer.student);
        res.json({
            posting: withSeats(posting, await linkCounts([posting._id])),
            // "Eligible", "Applied", "Accepted", "Rejected", "Withdrawn", or null
            // when the posting is not linked to them.
            status: link?.status ?? null,
            // Req 141: the supervisor's note on the decision, if any.
            decisionNote: link?.decisionNote ?? null,
            eligible: reasons.length === 0,
            reasons,
        });
    } catch (error) {
        next(error);
    }
});

// Req 138: a student applies for an internship. The rules (eligibility,
// deadline, application slots) are checked in applyForPosting.
internshipRouter.post("/:id/apply", async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role))
            throw new InternshipError(403, "Only students can apply for internships");
        const { posting, appliedAt } = await applyForPosting(postingId(req.params.id), viewer);
        // Req 136: a confirmation to the student, and (Req 144) a notice to the
        // posting's supervisor. The event key includes the time, so applying
        // again after a withdrawal is notified again (notify() skips repeated
        // event keys).
        const link = { kind: "internship", id: posting._id.toString() };
        const applyEvent = `internship-apply:${posting._id.toString()}:${appliedAt.getTime()}`;
        await notify(viewer._id, {
            type: "SYSTEM",
            title: "Internship application submitted",
            body: `You applied for "${posting.title}" (${posting.startDate.toDateString()} to ${posting.endDate.toDateString()}). The supervisor will accept or reject your application. You can withdraw until ${posting.signUpDeadline.toDateString()}.`,
            link,
            event: applyEvent,
        });
        await notifySupervisor(posting, {
            type: "SYSTEM",
            title: "New internship application",
            body: `${await studentLabel(viewer._id)} applied for "${posting.title}".`,
            link,
            event: applyEvent,
        });
        res.json({
            message: `You applied for "${posting.title}"`,
            status: "Applied",
            appliedAt,
        });
    } catch (error) {
        next(error);
    }
});

// Req 135 and 138: the signed-in student's internship applications, including
// those whose deadline has passed (they can still see them, but no longer
// withdraw).
internshipRouter.get("/mine/applications", async (req, res, next) => {
    try {
        if (!isStudentRole(req.user!.role))
            throw new InternshipError(403, "Only students have internship applications");
        const items = await linkedPostings(req.user!._id);
        // Req 143: Applied, Accepted and Rejected. A withdrawn application is
        // left out: the posting is simply open to the student again.
        res.json(
            items.filter(
                (item) =>
                    item.status === "Applied" ||
                    item.status === "Accepted" ||
                    item.status === "Rejected",
            ),
        );
    } catch (error) {
        next(error);
    }
});

// Req 135, 138 and 143: withdraw a pending application before the deadline;
// this frees its application slot. Accepted and rejected ones are final.
internshipRouter.post("/:id/withdraw", async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role))
            throw new InternshipError(403, "Only students can withdraw from internships");
        const posting = await withdrawFromPosting(postingId(req.params.id), viewer._id);
        // Req 136: a confirmation to the student, and (Req 144) a notice to the supervisor.
        const link = { kind: "internship", id: posting._id.toString() };
        const withdrawEvent = `internship-withdraw:${posting._id.toString()}:${Date.now()}`;
        await notify(viewer._id, {
            type: "SYSTEM",
            title: "Internship withdrawal confirmed",
            body: `You withdrew your application for "${posting.title}".`,
            link,
            event: withdrawEvent,
        });
        await notifySupervisor(posting, {
            type: "SYSTEM",
            title: "Internship withdrawal",
            body: `${await studentLabel(viewer._id)} withdrew their application for "${posting.title}". One application slot is free again.`,
            link,
            event: withdrawEvent,
        });
        res.json({
            message: `You withdrew your application for "${posting.title}"`,
            status: "Withdrawn",
        });
    } catch (error) {
        next(error);
    }
});

// Req 141: the posting's supervisor (an Advisor) accepts or rejects an
// applicant, by the applicant's link id (the `_id` of a row from
// `/:id/students`). Rejecting takes an optional note. The rules (a free seat,
// one internship per period, a final decision) are checked in decideApplication.
const decisionInput = z.object({
    note: z.string().trim().max(1000, "The note can be at most 1000 characters").optional(),
});
for (const decision of ["accept", "reject"] as const) {
    internshipRouter.post(`/:id/applicants/:linkId/${decision}`, async (req, res, next) => {
        try {
            const viewer = req.user!;
            if (!supervisorRole(viewer.role))
                throw new InternshipError(
                    403,
                    "Only the internship's supervisor may accept or reject applicants",
                );
            const linkId = String(req.params.linkId);
            if (!mongoose.isValidObjectId(linkId))
                throw new InternshipError(400, "Invalid applicant ID");
            const parsed = decisionInput.safeParse(req.body ?? {});
            if (!parsed.success)
                throw new InternshipError(
                    400,
                    parsed.error.issues.map((i) => i.message).join(". "),
                );
            const { posting, link } = await decideApplication(
                postingId(req.params.id),
                linkId,
                viewer._id,
                decision,
                parsed.data.note,
            );
            // Req 142: tell the student the decision, with the supervisor's note.
            // A decision is final, so one notification per application.
            const accepted = link.status === "Accepted";
            await notify(link.student, {
                type: "SYSTEM",
                title: accepted
                    ? "Internship application accepted"
                    : "Internship application rejected",
                body:
                    (accepted
                        ? `Your application for "${posting.title}" was accepted. It runs from ${posting.startDate.toDateString()} to ${posting.endDate.toDateString()}.`
                        : `Your application for "${posting.title}" was rejected.`) +
                    (link.decisionNote
                        ? ` Note from ${posting.supervisorName}: ${link.decisionNote}`
                        : ""),
                link: { kind: "internship", id: posting._id.toString() },
                event: `internship-decision:${link._id.toString()}`,
            });
            res.json({
                message:
                    decision === "accept"
                        ? `Accepted for "${posting.title}"`
                        : `Rejected for "${posting.title}"`,
                status: link.status,
                decidedAt: link.decidedAt,
                decisionNote: link.decisionNote ?? null,
            });
        } catch (error) {
            next(error);
        }
    });
}

internshipRouter.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (error instanceof InternshipError)
        return void res.status(error.status).json({ error: error.message });
    next(error);
});
