import { Router, type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, isStudentRole } from "../users/User.js";
import {
    INTERNSHIP_MAJORS,
    INTERNSHIP_STUDENT_STATUSES,
    InternshipPosting,
    InternshipStudent,
} from "./InternshipPosting.js";
import {
    createPosting,
    deletePosting,
    eligibilityReasons,
    InternshipError,
    SUPERVISOR_ROLES,
    signUpCutoff,
    signUpForPosting,
    withdrawFromPosting,
    updatePosting,
} from "./internship.service.js";
// Req 136: sign-up and withdrawal notifications.
import { notify, notifyCoordinators, studentLabel } from "../notifications/notify.js";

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
// supervise and who signed up, read-only.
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
    signedUp: number;
}

/** Per posting: students linked to it (any status) and those signed up. */
async function linkCounts(ids: mongoose.Types.ObjectId[]) {
    const rows = await InternshipStudent.aggregate<{ _id: mongoose.Types.ObjectId } & LinkCount>([
        { $match: { posting: { $in: ids } } },
        {
            $group: {
                _id: "$posting",
                eligible: { $sum: 1 },
                signedUp: { $sum: { $cond: [{ $eq: ["$status", "Signed Up"] }, 1, 0] } },
            },
        },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
}

// Req 130: capacity, signed-up students and remaining seats.
function withSeats<T extends { _id: mongoose.Types.ObjectId; capacity: number }>(
    posting: T,
    counts: Map<string, LinkCount>,
) {
    const c = counts.get(String(posting._id)) ?? { eligible: 0, signedUp: 0 };
    // Req 137: the application limit (older postings: the capacity). Until
    // applying replaces signing up (Req 138), a sign-up counts as an application.
    const applicationLimit =
        (posting as { applicationLimit?: number | null }).applicationLimit ?? posting.capacity;
    return {
        ...posting,
        eligibleCount: c.eligible,
        signedUpCount: c.signedUp,
        remainingSeats: Math.max(0, posting.capacity - c.signedUp),
        applicationLimit,
        remainingApplications: Math.max(0, applicationLimit - c.signedUp),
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
            signedUpCount: 0,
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

// The students a posting is linked to; `?status=Signed Up` gives only those
// who signed up (Req 130), earliest first.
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
                "fullName email student.studentId student.major student.currentSemester",
            )
            .sort(status === "Signed Up" ? { signedUpAt: 1, createdAt: 1 } : { createdAt: 1 })
            .lean();
        res.json(links);
    } catch (error) {
        next(error);
    }
});

// Req 131: update a posting; capacity cannot go below the signed-up count.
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

// Req 131: delete a posting that nobody has signed up for.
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
        signedUpAt: l.signedUpAt,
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
            .select("status")
            .lean();
        const reasons = eligibilityReasons(posting, viewer.student);
        res.json({
            posting: withSeats(posting, await linkCounts([posting._id])),
            // "Eligible", "Signed Up", or null when the posting is not linked to them.
            status: link?.status ?? null,
            eligible: reasons.length === 0,
            reasons,
        });
    } catch (error) {
        next(error);
    }
});

// Req 134: a student signs up for an internship. The rules (eligibility,
// deadline, seats, one internship per period) are checked in signUpForPosting.
internshipRouter.post("/:id/signup", async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role))
            throw new InternshipError(403, "Only students can sign up for internships");
        const { posting, signedUpAt } = await signUpForPosting(postingId(req.params.id), viewer);
        // Req 136: a confirmation to the student, and a notice to Coordinators.
        // The event key includes the time, so signing up again after a
        // withdrawal is notified again (notify() skips repeated event keys).
        const link = { kind: "internship", id: posting._id.toString() };
        const signUpEvent = `internship-signup:${posting._id.toString()}:${signedUpAt.getTime()}`;
        await notify(viewer._id, {
            type: "SYSTEM",
            title: "Internship sign-up confirmed",
            body: `You signed up for "${posting.title}" (${posting.startDate.toDateString()} to ${posting.endDate.toDateString()}). You can withdraw until ${posting.signUpDeadline.toDateString()}.`,
            link,
            event: signUpEvent,
        });
        await notifyCoordinators({
            type: "SYSTEM",
            title: "New internship sign-up",
            body: `${await studentLabel(viewer._id)} signed up for "${posting.title}".`,
            link,
            event: signUpEvent,
        });
        res.json({
            message: `You signed up for "${posting.title}"`,
            status: "Signed Up",
            signedUpAt,
        });
    } catch (error) {
        next(error);
    }
});

// Req 135: the signed-in student's internship sign-ups, including those whose
// deadline has passed (they can still see them, but no longer withdraw).
internshipRouter.get("/mine/signups", async (req, res, next) => {
    try {
        if (!isStudentRole(req.user!.role))
            throw new InternshipError(403, "Only students have internship sign-ups");
        const items = await linkedPostings(req.user!._id);
        res.json(items.filter((item) => item.status === "Signed Up"));
    } catch (error) {
        next(error);
    }
});

// Req 135: withdraw a sign-up before the deadline; this frees the seat.
internshipRouter.post("/:id/withdraw", async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role))
            throw new InternshipError(403, "Only students can withdraw from internships");
        const posting = await withdrawFromPosting(postingId(req.params.id), viewer._id);
        // Req 136: a confirmation to the student, and a notice to Coordinators.
        const link = { kind: "internship", id: posting._id.toString() };
        const withdrawEvent = `internship-withdraw:${posting._id.toString()}:${Date.now()}`;
        await notify(viewer._id, {
            type: "SYSTEM",
            title: "Internship withdrawal confirmed",
            body: `You withdrew from "${posting.title}". Your seat has been freed.`,
            link,
            event: withdrawEvent,
        });
        await notifyCoordinators({
            type: "SYSTEM",
            title: "Internship withdrawal",
            body: `${await studentLabel(viewer._id)} withdrew from "${posting.title}". One seat is free again.`,
            link,
            event: withdrawEvent,
        });
        res.json({ message: `You withdrew from "${posting.title}"`, status: "Eligible" });
    } catch (error) {
        next(error);
    }
});

internshipRouter.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (error instanceof InternshipError)
        return void res.status(error.status).json({ error: error.message });
    next(error);
});
