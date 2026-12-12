import { User, type UserDocument } from "../users/User.js";
import { notify } from "../notifications/notify.js";
import { ElectiveSelection, type IElectiveChoice } from "./ElectiveSelection.js";
import { ElectivePriority } from "./ElectivePriority.js";
import { PRIORITY_FILL_RATE } from "./electiveScoring.js";
import { ElectiveRefusal, loadElectiveContext, SEASON_OF_SEMESTER, type EligibleElective } from "./electiveEligibility.js";
import { ELECTIVE_SEMESTERS, requireWindow, studentElectives } from "./electives.service.js";
import { inTransaction, takeSeat, toChoice } from "./electiveSelection.service.js";

export interface AutoAssignResult {
    assigned: { studentId: string; fullName: string; electives: string[] }[];
    /** Req 143: students who could not get every elective, for manual handling. */
    manual: { studentId: string; fullName: string; electives: string[]; reason: string }[];
    /** Advising Students are never auto-assigned; their Advisors handle them. */
    advising: { studentId: string; fullName: string; status: string }[];
}

/**
 * The order to try a student's electives in: their recommendations first,
 * priority electives before the others among them (Req 133), then the rest of
 * their ranking. Priority is the same rule the recommendations use: flagged in
 * ElectivePriority, or filled below PRIORITY_FILL_RATE.
 */
function preferenceOrder(
    eligible: EligibleElective[],
    ranking: Map<string, { rank: number | null; recommended: boolean }>,
    flagged: Set<string>,
): EligibleElective[] {
    const isPriority = (e: EligibleElective) =>
        flagged.has(e.offeringId) || (e.capacity > 0 && e.taken / e.capacity < PRIORITY_FILL_RATE);
    const group = (e: EligibleElective) => {
        const recommended = ranking.get(e.courseCode)?.recommended ?? false;
        return recommended ? (isPriority(e) ? 0 : 1) : 2;
    };
    const rank = (e: EligibleElective) => ranking.get(e.courseCode)?.rank ?? Number.MAX_SAFE_INTEGER;
    return [...eligible].sort((a, b) => group(a) - group(b) || rank(a) - rank(b));
}

/**
 * Req 143: once the window has closed, gives electives to every Normal Student
 * (9th or 10th semester, in their own season) who did not submit choices or
 * withdrew them. Each student's electives come from their top recommendations
 * that still have seats, priority electives first, under the same eligibility
 * and atomic seat rules as Req 136, one transaction per student. Only the
 * elective course is assigned; its slots come from the standard schedule group.
 * Students left with fewer electives than required are listed for manual
 * handling. Advising Students are not assigned: they are listed for their
 * Advisors. Running it again only handles students still without electives.
 */
export async function autoAssignElectives(coordinator: UserDocument): Promise<AutoAssignResult> {
    const current = await requireWindow();
    if (current.status !== "closed") {
        throw new ElectiveRefusal(
            409,
            current.status === "open"
                ? "Auto-assign runs once elective selection has closed."
                : "Elective selection has not run yet this term.",
        );
    }
    const term = current.term;
    const electiveCount = current.window.electivesRequired;

    const students = await User.find({
        role: { $in: ["Normal Student", "Advising Student"] },
        "student.currentSemester": { $in: [...ELECTIVE_SEMESTERS] },
    }).sort({ "student.studentId": 1 });
    const selections = await ElectiveSelection.find({ term: term._id, student: { $in: students.map((s) => s._id) } });
    const selectionOf = new Map(selections.map((s) => [s.student.toString(), s]));
    const flagged = new Set(
        (await ElectivePriority.find({ isPriority: true }).select("offering")).map((p) => p.offering.toString()),
    );

    const result: AutoAssignResult = { assigned: [], manual: [], advising: [] };
    for (const student of students) {
        const profile = student.student!;
        // Only students whose electives are chosen in this term's season.
        if (SEASON_OF_SEMESTER[profile.currentSemester] !== term.season) continue;
        const existing = selectionOf.get(student._id.toString());
        const who = { studentId: profile.studentId, fullName: student.fullName };

        if (student.role === "Advising Student") {
            if (existing?.status !== "Approved") {
                result.advising.push({ ...who, status: existing?.status ?? "Not Started" });
            }
            continue;
        }
        // Choices submitted but not (all) approved by a Coordinator: theirs to decide, not auto-assigned.
        if (existing?.status === "Submitted" || existing?.status === "Rejected") {
            result.manual.push({
                ...who,
                electives: existing.choices.filter((c) => c.status === "approved").map((c) => c.courseCode),
                reason:
                    existing.status === "Submitted"
                        ? "Choices waiting for a coordinator decision"
                        : "All choices were rejected",
            });
            continue;
        }
        if (existing && existing.status !== "Withdrawn") continue;

        const { electives: recommendations } = await studentElectives(student, current);
        const ranking = new Map(recommendations.map((e) => [e.courseCode, { rank: e.rank, recommended: e.recommended }]));

        let taken: IElectiveChoice[] = [];
        let reason = "";
        await inTransaction(async (session) => {
            const context = await loadElectiveContext(student, session);
            const again = await ElectiveSelection.findOne({ student: student._id, term: term._id }).session(session);
            if (again && again.status !== "Withdrawn") {
                taken = [];
                reason = "skip";
                return again;
            }
            taken = [];
            for (const elective of preferenceOrder(context.electives, ranking, flagged)) {
                if (taken.length >= electiveCount) break;
                if (await takeSeat(elective, session)) taken.push(toChoice(elective, taken.length, "confirmed"));
            }
            if (taken.length === 0) {
                reason = context.electives.length === 0 ? "No eligible electives this term" : "No eligible elective has a seat left";
                // Nothing to save: the transaction commits no change.
                return again ?? new ElectiveSelection();
            }
            const entry = { status: "Auto-assigned" as const, at: new Date(), by: coordinator._id, note: "Assigned after the window closed" };
            const fields = {
                studentType: "Normal" as const,
                electiveCount,
                choices: taken,
                status: "Auto-assigned" as const,
                submittedAt: new Date(),
            };
            if (again) {
                again.set({ ...fields, responseNote: undefined, creditCheck: undefined });
                again.history.push(entry);
                return again.save({ session });
            }
            const [created] = await ElectiveSelection.create(
                [{ student: student._id, term: term._id, ...fields, history: [entry] }],
                { session },
            );
            return created!;
        });
        if (reason === "skip") continue;

        const codes = (taken as IElectiveChoice[]).map((c) => c.courseCode);
        if (codes.length < electiveCount) {
            result.manual.push({
                ...who,
                electives: codes,
                reason: codes.length === 0 ? reason : `Only ${codes.length} of ${electiveCount} electives had seats`,
            });
        } else {
            result.assigned.push({ ...who, electives: codes });
        }
        if (codes.length > 0) {
            await notify(student._id, {
                type: "REQUEST",
                title: "Electives assigned",
                body: `You did not choose your electives in time, so you were given ${codes.join(" and ")}.`,
                link: { kind: "elective-selection", id: student._id.toString() },
                event: `elective-auto-assigned:${student._id.toString()}:${term._id.toString()}`,
            });
        }
    }
    return result;
}
