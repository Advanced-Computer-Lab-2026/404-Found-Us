import mongoose from "mongoose";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { Course } from "../courses/Course.js";
import { getStandardAllowance, MAX_TOTAL_HOURS } from "../advising_requests/extraHours.helpers.js";
import { notify, studentLabel } from "../notifications/notify.js";
import { User, type UserDocument } from "../users/User.js";
import {
    ElectiveSelection,
    type ElectiveSelectionDocument,
    type ElectiveSelectionStatus,
    type IElectiveChoice,
    type IElectiveCreditCheck,
} from "./ElectiveSelection.js";
import {
    ElectiveRefusal,
    loadElectiveContext,
    type ElectiveContext,
    type EligibleElective,
} from "./electiveEligibility.js";

/** Ranked extra alternatives a student may add after the required electives. */
export const MAX_ALTERNATIVES = 3;

/** The choices as sent: offering ids in order of preference, checked for shape only. */
export function readChoiceIds(body: unknown): string[] {
    const raw = (body as { choices?: unknown } | null)?.choices;
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new ElectiveRefusal(400, "Send your elective choices in order of preference.");
    }
    const ids = raw.map((value) => (typeof value === "string" ? value.trim() : ""));
    if (ids.some((id) => !mongoose.isValidObjectId(id))) {
        throw new ElectiveRefusal(400, "Each choice must be an elective offering id.");
    }
    if (new Set(ids).size !== ids.length) {
        throw new ElectiveRefusal(400, "Each elective can be ranked only once.");
    }
    return ids;
}

// --- Checks shared by submitting, changing and withdrawing -----------------

/** Elective selection is open for this student now: their season and the window. */
function assertOpen(context: ElectiveContext, user: UserDocument): void {
    if (!context.seasonMatches) {
        const semester = user.student!.currentSemester;
        throw new ElectiveRefusal(
            409,
            `Students in semester ${semester} choose electives in the ${semester === 9 ? "Winter" : "Spring"} term.`,
        );
    }
    if (context.windowState !== "open") {
        throw new ElectiveRefusal(
            409,
            context.windowState === "not-open"
                ? "Elective selection has not opened yet."
                : context.windowState === "closed"
                  ? "Elective selection has closed for this term."
                  : "Elective selection is not set up for this term.",
        );
    }
}

function assertChoiceCount(choiceIds: string[], electiveCount: number): void {
    if (choiceIds.length < electiveCount) {
        throw new ElectiveRefusal(400, `Choose ${electiveCount} electives in order of preference.`);
    }
    if (choiceIds.length > electiveCount + MAX_ALTERNATIVES) {
        throw new ElectiveRefusal(
            400,
            `Rank at most ${MAX_ALTERNATIVES} alternatives after your ${electiveCount} electives.`,
        );
    }
}

/** Each chosen offering, as an elective this student may take now. */
function resolveChoices(context: ElectiveContext, choiceIds: string[]): EligibleElective[] {
    const byOffering = new Map(context.electives.map((elective) => [elective.offeringId, elective]));
    return choiceIds.map((id) => {
        const elective = byOffering.get(id);
        if (!elective) {
            throw new ElectiveRefusal(409, "One of your choices is not an elective you can take this term.");
        }
        return elective;
    });
}

function fullRefusal(elective: EligibleElective): ElectiveRefusal {
    return new ElectiveRefusal(
        409,
        `${elective.courseCode} ${elective.courseName} has no seats left. Choose another elective.`,
    );
}

/**
 * Hours already in an Advising Student's draft for the term. The curriculum's
 * elective placeholders (ELEC 9-I and so on) are left out: the chosen electives
 * take their place, so counting both would count the same hours twice.
 */
async function draftHours(user: UserDocument, termId: mongoose.Types.ObjectId, session: mongoose.ClientSession) {
    const draft = await AdvisingSchedule.findOne({ studentId: user._id, termId }).session(session);
    if (!draft) return 0;
    const courses = [
        ...draft.mandatoryCourses,
        ...draft.additionalCourses,
        ...(draft.bachelorProject ? [draft.bachelorProject] : []),
    ];
    const placeholders = new Set(
        (
            await Course.find({
                _id: { $in: courses.map((course) => course.course) },
                courseType: "elective",
            })
                .select("_id")
                .session(session)
        ).map((course) => course._id.toString()),
    );
    return courses
        .filter((course) => !placeholders.has(String(course.course)))
        .reduce((sum, course) => sum + course.creditHours, 0);
}

/** Req 83: the electives' hours against an Advising Student's allowance; refused above the maximum. */
async function creditCheckFor(
    user: UserDocument,
    termId: mongoose.Types.ObjectId,
    electives: { creditHours: number }[],
    session: mongoose.ClientSession,
): Promise<IElectiveCreditCheck> {
    const electiveHours = electives.reduce((sum, elective) => sum + elective.creditHours, 0);
    const hours = await draftHours(user, termId, session);
    const allowance = getStandardAllowance(user.student!.currentSemester);
    if (hours + electiveHours > MAX_TOTAL_HOURS) {
        throw new ElectiveRefusal(
            409,
            `These electives bring you to ${hours + electiveHours} credit hours, above the ${MAX_TOTAL_HOURS}-hour maximum.`,
        );
    }
    return {
        draftHours: hours,
        electiveHours,
        allowance,
        maximum: MAX_TOTAL_HOURS,
        needsExtraHours: hours + electiveHours > allowance,
    };
}

/**
 * Takes one seat if one is left: the check and the count are one database
 * operation. The first seat ever taken starts the offering's own count from
 * what offeringSeats read off the tutorials; only an offering without a count
 * gets one, so two first takers cannot both start it.
 */
export async function takeSeat(elective: EligibleElective, session: mongoose.ClientSession): Promise<boolean> {
    await CourseOffering.updateOne(
        { _id: elective.offeringId, electiveSeats: { $exists: false } },
        { $set: { electiveSeats: { capacity: elective.capacity, taken: elective.taken } } },
        { session },
    );
    const updated = await CourseOffering.findOneAndUpdate(
        {
            _id: elective.offeringId,
            "electiveSeats.capacity": { $exists: true },
            $expr: { $lt: ["$electiveSeats.taken", "$electiveSeats.capacity"] },
        },
        { $inc: { "electiveSeats.taken": 1 } },
        { session, returnDocument: "after" },
    );
    return updated !== null;
}

/** Gives one seat back (Req 137). Never below zero. */
async function releaseSeat(offeringId: string, session: mongoose.ClientSession): Promise<void> {
    await CourseOffering.updateOne(
        { _id: offeringId, "electiveSeats.taken": { $gt: 0 } },
        { $inc: { "electiveSeats.taken": -1 } },
        { session },
    );
}

/** Whether this choice holds a seat in its elective. */
function holdsSeat(choice: IElectiveChoice): boolean {
    return choice.status === "confirmed" || choice.status === "approved";
}

/** Runs the work in one transaction and returns what it saved. */
export async function inTransaction(
    work: (session: mongoose.ClientSession) => Promise<ElectiveSelectionDocument>,
): Promise<ElectiveSelectionDocument> {
    const session = await mongoose.startSession();
    let saved: ElectiveSelectionDocument | null = null;
    try {
        await session.withTransaction(async () => {
            saved = await work(session);
        });
    } catch (error) {
        // Two submissions at the same moment: the unique index stops the second.
        if ((error as { code?: number }).code === 11000) {
            throw new ElectiveRefusal(409, "You have already submitted your elective choices.");
        }
        throw error;
    } finally {
        await session.endSession();
    }
    if (!saved) throw new Error("The elective choices were not saved.");
    return saved;
}

/**
 * Tells whoever reviews the choices: an Advising Student's Advisor, or every
 * Coordinator for a Normal Student (Req 139). After the transaction, never inside it.
 */
async function tellAdvisor(user: UserDocument, selection: ElectiveSelectionDocument, title: string, body: string, event: string) {
    const reviewers =
        selection.studentType === "Advising"
            ? user.student?.assignedAdvisorId
                ? [user.student.assignedAdvisorId]
                : []
            : (await User.find({ role: "Coordinator", isActive: true }).select("_id")).map((c) => c._id);
    if (reviewers.length === 0) return;
    const label = await studentLabel(user._id);
    for (const reviewer of reviewers) {
        await notify(reviewer, {
            type: "REQUEST",
            title,
            body: `${label} ${body}`,
            link: { kind: "elective-selection", id: selection._id.toString() },
            event: `${event}:${selection._id.toString()}:${Date.now()}`,
        });
    }
}

/**
 * A full elective cannot be chosen (Req 132). Checked before the transaction:
 * inside it, an elective that fills up while the choices are being saved
 * (another student took the last seat, and this transaction was retried) is not
 * an error for a Normal Student - it is marked full and the next one is tried.
 * An elective the student already holds a seat in is never "full" for them.
 */
async function refuseFullChoices(user: UserDocument, choiceIds: string[], held: Set<string>) {
    const before = await loadElectiveContext(user);
    const full = before.electives.find(
        (elective) => elective.full && choiceIds.includes(elective.offeringId) && !held.has(elective.offeringId),
    );
    if (full) throw fullRefusal(full);
}

// --- Req 136: submit -------------------------------------------------------

/**
 * Req 136: submits a student's ranked elective choices.
 *
 * Inside one transaction it checks everything again (the window, eligibility,
 * prerequisites and remaining seats) on the data it is about to change. The
 * choices take no seat yet: they wait for a decision (Req 139), from the
 * Advisor for an Advising Student or a Coordinator for a Normal Student, and a
 * seat is taken atomically on approval. An Advising Student's hours are also
 * checked against the credit-hour allowance and maximum (Req 83).
 */
export async function submitElectiveChoices(
    user: UserDocument,
    choiceIds: string[],
): Promise<ElectiveSelectionDocument> {
    await refuseFullChoices(user, choiceIds, new Set());

    const selection = await inTransaction(async (session) => {
        const context = await loadElectiveContext(user, session);
        assertOpen(context, user);
        const { electiveCount, term } = context;
        assertChoiceCount(choiceIds, electiveCount);

        const existing = await ElectiveSelection.findOne({ student: user._id, term: term._id }).session(session);
        if (existing && existing.status !== "Withdrawn") {
            throw new ElectiveRefusal(409, "You have already submitted your elective choices.");
        }

        const chosen = resolveChoices(context, choiceIds);
        const advising = user.role === "Advising Student";
        // A choice takes its seat only on approval, so a full one is of no use:
        // refuse it rather than send it for review.
        const fullChoice = chosen.find((elective) => elective.full);
        if (fullChoice) throw fullRefusal(fullChoice);

        const choices = chosen.map((elective, index) =>
            toChoice(elective, index, index < electiveCount ? "submitted" : "alternative"),
        );
        // Req 83: only an Advising Student's hours are planned in an advising draft.
        const creditCheck: IElectiveCreditCheck | undefined = advising
            ? await creditCheckFor(user, term._id, chosen.slice(0, electiveCount), session)
            : undefined;

        const now = new Date();
        const status: ElectiveSelectionStatus = "Submitted";
        const entry = { status, at: now, by: user._id, note: existing ? "Submitted again" : undefined };
        const fields = {
            studentType: advising ? ("Advising" as const) : ("Normal" as const),
            electiveCount,
            choices,
            status,
            submittedAt: now,
            creditCheck,
        };
        if (existing) {
            // A withdrawn selection is replaced by the new one; its history is kept.
            existing.set({ ...fields, responseNote: undefined });
            if (!advising) existing.set("creditCheck", undefined);
            existing.history.push(entry);
            return existing.save({ session });
        }
        const created = await ElectiveSelection.create(
            [{ student: user._id, term: term._id, ...fields, history: [entry] }],
            { session },
        );
        return created[0]!;
    });

    await tellAdvisor(user, selection, "Elective choices to review", "submitted ranked elective choices for your approval.", "elective-submitted");
    return selection;
}

// --- Req 137: change and withdraw ------------------------------------------

/** The student's current selection this term, which must not be withdrawn. */
async function currentSelection(user: UserDocument, termId: mongoose.Types.ObjectId, session: mongoose.ClientSession) {
    const selection = await ElectiveSelection.findOne({ student: user._id, term: termId }).session(session);
    if (!selection || selection.status === "Withdrawn") {
        throw new ElectiveRefusal(409, "You have no elective choices to change. Submit your choices first.");
    }
    return selection;
}

/**
 * Req 137: replaces a student's ranked choices while the window is open.
 *
 * A choice already approved (by the Advisor, or a Coordinator for a Normal
 * Student) cannot be changed, so it must stay in the ranking. The other choices
 * go for review again. A seat held from before this change (an older confirmed
 * choice) is kept when the elective stays, and given back when it goes.
 */
export async function changeElectiveChoices(
    user: UserDocument,
    choiceIds: string[],
): Promise<ElectiveSelectionDocument> {
    // The seats this student holds in the active term, for the "full" check below.
    const { term } = await loadElectiveContext(user);
    const before = await ElectiveSelection.findOne({ student: user._id, term: term._id });
    const held = new Set(
        before?.status === "Withdrawn"
            ? []
            : (before?.choices.filter(holdsSeat).map((choice) => choice.offering.toString()) ?? []),
    );
    await refuseFullChoices(user, choiceIds, held);

    const selection = await inTransaction(async (session) => {
        const context = await loadElectiveContext(user, session);
        assertOpen(context, user);
        const { electiveCount, term } = context;
        assertChoiceCount(choiceIds, electiveCount);
        const existing = await currentSelection(user, term._id, session);
        const advising = existing.studentType === "Advising";

        // Seats this student holds now, read again inside the transaction.
        const holding = new Set(existing.choices.filter(holdsSeat).map((c) => c.offering.toString()));

        // An elective already held stays choosable even when it is now full: the
        // full seat is the student's own.
        const eligible: ElectiveContext = {
            ...context,
            electives: context.electives.map((e) => (holding.has(e.offeringId) ? { ...e, full: false } : e)),
        };
        const chosen = resolveChoices(eligible, choiceIds);

        const approved = existing.choices.filter((choice) => choice.status === "approved");
        const missing = approved.find((choice) => !choiceIds.includes(choice.offering.toString()));
        if (missing) {
            const by = advising ? "your advisor" : "the coordinator";
            throw new ElectiveRefusal(
                409,
                `${missing.courseCode} is approved by ${by} and cannot be changed. Withdraw your choices to give it up.`,
            );
        }
        const fullChoice = chosen.find((e) => e.full);
        if (fullChoice) throw fullRefusal(fullChoice);
        const approvedIds = new Set(approved.map((choice) => choice.offering.toString()));
        // Approved electives keep their place; the rest fill the remaining slots.
        let open = electiveCount - approvedIds.size;
        const choices = chosen.map((elective, index) => {
            if (approvedIds.has(elective.offeringId)) return toChoice(elective, index, "approved");
            if (open > 0) {
                open -= 1;
                return toChoice(elective, index, "submitted");
            }
            return toChoice(elective, index, "alternative");
        });
        // Seats held from before (confirmed choices) and no longer approved are given back.
        for (const offeringId of holding) {
            if (!approvedIds.has(offeringId)) await releaseSeat(offeringId, session);
        }
        const taking = choices.filter((c) => c.status === "approved" || c.status === "submitted");
        const creditCheck = advising ? await creditCheckFor(user, term._id, taking, session) : undefined;
        const status: ElectiveSelectionStatus = approvedIds.size >= electiveCount ? "Approved" : "Submitted";

        existing.set({ choices, status, creditCheck });
        if (!advising) existing.set("creditCheck", undefined);
        existing.history.push({ status, at: new Date(), by: user._id, note: "Changed choices" });
        return existing.save({ session });
    });

    await tellAdvisor(user, selection, "Elective choices changed", "changed their ranked elective choices; please review them again.", "elective-changed");
    return selection;
}

/**
 * Req 137: withdraws all of a student's choices while the window is open. Every
 * seat they hold (confirmed or approved) is given back in the same transaction.
 * They may submit again later while the window is open.
 */
export async function withdrawElectiveChoices(user: UserDocument): Promise<ElectiveSelectionDocument> {
    const selection = await inTransaction(async (session) => {
        const context = await loadElectiveContext(user, session);
        assertOpen(context, user);
        const existing = await currentSelection(user, context.term._id, session);

        for (const choice of existing.choices.filter(holdsSeat)) {
            await releaseSeat(choice.offering.toString(), session);
        }
        // Set on each stored choice: spreading a Mongoose subdocument would copy its internals.
        for (const choice of existing.choices) choice.status = "withdrawn";
        existing.status = "Withdrawn";
        existing.history.push({ status: "Withdrawn", at: new Date(), by: user._id });
        return existing.save({ session });
    });

    await tellAdvisor(user, selection, "Elective choices withdrawn", "withdrew their elective choices.", "elective-withdrawn");
    return selection;
}

// --- Req 139: the Advisor approves or rejects ------------------------------

export interface ElectiveDecision {
    offeringId: string;
    decision: "approve" | "reject";
}

/** The decisions as sent: { decisions: [{ offeringId, decision }], note? }, checked for shape. */
export function readDecisions(body: unknown): { decisions: ElectiveDecision[]; note: string | undefined } {
    const input = (body ?? {}) as { decisions?: unknown; note?: unknown };
    if (!Array.isArray(input.decisions) || input.decisions.length === 0) {
        throw new ElectiveRefusal(400, "Approve or reject at least one choice.");
    }
    const decisions = input.decisions.map((raw) => {
        const item = (raw ?? {}) as { offeringId?: unknown; decision?: unknown };
        if (typeof item.offeringId !== "string" || !mongoose.isValidObjectId(item.offeringId)) {
            throw new ElectiveRefusal(400, "Each decision needs the elective offering id.");
        }
        if (item.decision !== "approve" && item.decision !== "reject") {
            throw new ElectiveRefusal(400, 'Each decision is "approve" or "reject".');
        }
        return { offeringId: item.offeringId, decision: item.decision } as ElectiveDecision;
    });
    if (new Set(decisions.map((d) => d.offeringId)).size !== decisions.length) {
        throw new ElectiveRefusal(400, "Decide on each choice once.");
    }
    if (input.note !== undefined && typeof input.note !== "string") {
        throw new ElectiveRefusal(400, "The note must be text.");
    }
    const note = (input.note as string | undefined)?.trim().slice(0, 1000) || undefined;
    return { decisions, note };
}

/**
 * Who decides on a student's electives (Req 53, 139): for an Advising Student,
 * their own Advisor or a Coordinator; for a Normal Student, a Coordinator.
 */
export function assertMayReview(reviewer: UserDocument, student: UserDocument): void {
    if (reviewer.role === "Coordinator") return;
    if (
        student.role === "Advising Student" &&
        reviewer.role === "Advisor" &&
        student.student?.assignedAdvisorId?.equals(reviewer._id)
    ) {
        return;
    }
    throw new ElectiveRefusal(
        403,
        student.role === "Advising Student"
            ? "Only this student's advisor or a coordinator can decide on their electives."
            : "Only a coordinator can decide on a normal student's electives.",
    );
}

/** Choices still waiting for a decision. */
function pending(choice: IElectiveChoice): boolean {
    return choice.status === "submitted" || choice.status === "alternative";
}

/**
 * Req 139: the Advisor (or a Coordinator) approves or rejects an Advising
 * Student's ranked choices, and a Coordinator a Normal Student's, with an
 * optional note for the student.
 *
 * Approving a choice checks it again, in one transaction with taking its seat:
 * the student may still take the elective (eligibility, prerequisites), a seat
 * is left (taken atomically, so two approvals cannot both get the last one),
 * and the approved hours stay within the credit-hour maximum (Req 83; above the
 * allowance they are flagged for extra-hours approval). When a choice cannot be
 * approved, the Advisor may approve a ranked alternative instead, or reject.
 * Rejecting an approved choice gives its seat back. Approval does not place the
 * elective in the schedule: the Advisor adds it to the draft (Req 71).
 */
export async function reviewElectiveChoices(
    reviewer: UserDocument,
    student: UserDocument,
    decisions: ElectiveDecision[],
    note: string | undefined,
): Promise<ElectiveSelectionDocument> {
    assertMayReview(reviewer, student);

    const selection = await inTransaction(async (session) => {
        const context = await loadElectiveContext(student, session);
        const existing = await ElectiveSelection.findOne({ student: student._id, term: context.term._id }).session(session);
        if (!existing || existing.status === "Withdrawn") {
            throw new ElectiveRefusal(409, "This student has no elective choices to review.");
        }
        const eligible = new Map(context.electives.map((e) => [e.offeringId, e]));

        for (const { offeringId, decision } of decisions) {
            const choice = existing.choices.find((c) => c.offering.toString() === offeringId);
            if (!choice) throw new ElectiveRefusal(400, "That elective is not one of the student's choices.");
            if (decision === "reject") {
                if (choice.status === "rejected") continue;
                if (choice.status === "approved") await releaseSeat(offeringId, session);
                choice.status = "rejected";
                continue;
            }
            if (choice.status === "approved") continue;
            const elective = eligible.get(offeringId);
            if (!elective) {
                throw new ElectiveRefusal(
                    409,
                    `${choice.courseCode} is no longer an elective this student can take. Approve another choice or reject it.`,
                );
            }
            if (!(await takeSeat(elective, session))) {
                throw new ElectiveRefusal(
                    409,
                    `${choice.courseCode} has no seats left. Approve the student's next alternative or reject it with a note.`,
                );
            }
            choice.status = "approved";
        }

        const approved = existing.choices.filter((c) => c.status === "approved");
        if (approved.length > existing.electiveCount) {
            throw new ElectiveRefusal(
                409,
                `Approve at most ${existing.electiveCount} electives. Reject one before approving another.`,
            );
        }
        // Throws above the maximum; above the allowance it flags extra hours (Advising Students' drafts).
        const creditCheck =
            existing.studentType === "Advising"
                ? await creditCheckFor(student, context.term._id, approved, session)
                : undefined;

        let status: ElectiveSelectionStatus;
        if (approved.length >= existing.electiveCount) {
            status = "Approved";
            // Nothing is left to decide: the rest stay as ranked alternatives.
            for (const choice of existing.choices) if (choice.status === "submitted") choice.status = "alternative";
        } else {
            status = existing.choices.some(pending) ? "Submitted" : "Rejected";
        }

        existing.status = status;
        existing.creditCheck = creditCheck;
        if (note !== undefined) existing.responseNote = note;
        existing.history.push({ status, at: new Date(), by: reviewer._id, note });
        return existing.save({ session });
    });

    const title =
        selection.status === "Approved"
            ? "Elective choices approved"
            : selection.status === "Rejected"
              ? "Elective choices rejected"
              : "Elective choices reviewed";
    await notify(student._id, {
        type: "REQUEST",
        title,
        body: (() => {
            const who = reviewer.role === "Coordinator" ? "The coordinator" : "Your advisor";
            return note ? `${who}'s note: ${note}` : `${who} reviewed your elective choices.`;
        })(),
        link: { kind: "elective-selection", id: selection._id.toString() },
        event: `elective-reviewed:${selection._id.toString()}:${Date.now()}`,
    });
    return selection;
}

export function toChoice(
    elective: { offeringId: string; courseId: string; courseCode: string; courseName: string; creditHours: number },
    index: number,
    status: IElectiveChoice["status"],
): IElectiveChoice {
    return {
        rank: index + 1,
        offering: new mongoose.Types.ObjectId(elective.offeringId),
        course: new mongoose.Types.ObjectId(elective.courseId),
        courseCode: elective.courseCode,
        courseName: elective.courseName,
        creditHours: elective.creditHours,
        status,
    };
}

/** What the student sees of their selection (Req 136-137). */
export function presentSelection(selection: ElectiveSelectionDocument) {
    return {
        id: selection._id.toString(),
        status: selection.status,
        studentType: selection.studentType,
        electiveCount: selection.electiveCount,
        submittedAt: selection.submittedAt,
        updatedAt: selection.updatedAt,
        choices: selection.choices.map((choice) => ({
            rank: choice.rank,
            offeringId: choice.offering.toString(),
            courseCode: choice.courseCode,
            courseName: choice.courseName,
            creditHours: choice.creditHours,
            status: choice.status,
        })),
        creditCheck: selection.creditCheck ?? null,
        responseNote: selection.responseNote ?? null,
    };
}
