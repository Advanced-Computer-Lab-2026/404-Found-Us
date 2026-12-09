import mongoose from "mongoose";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { Course } from "../courses/Course.js";
import { getStandardAllowance, MAX_TOTAL_HOURS } from "../advising_requests/extraHours.helpers.js";
import { notify, studentLabel } from "../notifications/notify.js";
import type { UserDocument } from "../users/User.js";
import {
    ElectiveSelection,
    type ElectiveSelectionDocument,
    type ElectiveSelectionStatus,
    type IElectiveChoice,
    type IElectiveCreditCheck,
} from "./ElectiveSelection.js";
import { ElectiveRefusal, loadElectiveContext, type EligibleElective } from "./electiveEligibility.js";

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

/** Takes one seat if one is left: the check and the count are one database operation. */
async function takeSeat(offeringId: string, session: mongoose.ClientSession): Promise<boolean> {
    const updated = await CourseOffering.findOneAndUpdate(
        {
            _id: offeringId,
            "electiveSeats.capacity": { $exists: true },
            $expr: { $lt: ["$electiveSeats.taken", "$electiveSeats.capacity"] },
        },
        { $inc: { "electiveSeats.taken": 1 } },
        { session, returnDocument: "after" },
    );
    return updated !== null;
}

/**
 * Req 136: submits a student's ranked elective choices.
 *
 * Inside one transaction it checks everything again (the window, eligibility,
 * prerequisites and remaining seats) on the data it is about to change. A Normal
 * Student's choices are confirmed in rank order while seats remain: each seat
 * is taken atomically, a choice that filled up in the meantime is marked full
 * and the next ranked one is tried. An Advising Student's choices take no seat;
 * they wait for the Advisor (Req 139), and their hours are checked against the
 * credit-hour allowance and maximum (Req 83).
 */
export async function submitElectiveChoices(
    user: UserDocument,
    choiceIds: string[],
): Promise<ElectiveSelectionDocument> {
    // A full elective cannot be chosen (Req 132). Checked before the transaction:
    // inside it, an elective that fills up while the choices are being saved
    // (another student took the last seat, and this transaction was retried) is
    // not an error for a Normal Student - it is marked full and the next ranked
    // choice is tried.
    const before = await loadElectiveContext(user);
    const fullNow = before.electives.find(
        (elective) => elective.full && choiceIds.includes(elective.offeringId),
    );
    if (fullNow) {
        throw new ElectiveRefusal(
            409,
            `${fullNow.courseCode} ${fullNow.courseName} has no seats left. Choose another elective.`,
        );
    }

    const session = await mongoose.startSession();
    let saved: ElectiveSelectionDocument | null = null;
    try {
        await session.withTransaction(async () => {
            const context = await loadElectiveContext(user, session);
            if (!context.seasonMatches) {
                throw new ElectiveRefusal(
                    409,
                    `Students in semester ${user.student!.currentSemester} choose electives in the ${user.student!.currentSemester === 9 ? "Winter" : "Spring"} term.`,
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

            const { electiveCount, term } = context;
            if (choiceIds.length < electiveCount) {
                throw new ElectiveRefusal(
                    400,
                    `Choose ${electiveCount} electives in order of preference.`,
                );
            }
            if (choiceIds.length > electiveCount + MAX_ALTERNATIVES) {
                throw new ElectiveRefusal(
                    400,
                    `Rank at most ${MAX_ALTERNATIVES} alternatives after your ${electiveCount} electives.`,
                );
            }

            const existing = await ElectiveSelection.findOne({ student: user._id, term: term._id })
                .session(session);
            if (existing && existing.status !== "Withdrawn") {
                throw new ElectiveRefusal(409, "You have already submitted your elective choices.");
            }

            const byOffering = new Map(context.electives.map((elective) => [elective.offeringId, elective]));
            const chosen: EligibleElective[] = choiceIds.map((id) => {
                const elective = byOffering.get(id);
                if (!elective) {
                    throw new ElectiveRefusal(
                        409,
                        "One of your choices is not an elective you can take this term.",
                    );
                }
                return elective;
            });

            const advising = user.role === "Advising Student";
            // An Advising Student's choice takes its seat only on approval, so a
            // full one is of no use: refuse it rather than send it to the Advisor.
            const fullChoice = advising ? chosen.find((elective) => elective.full) : undefined;
            if (fullChoice) {
                throw new ElectiveRefusal(
                    409,
                    `${fullChoice.courseCode} ${fullChoice.courseName} has no seats left. Choose another elective.`,
                );
            }
            const choices: IElectiveChoice[] = [];
            let creditCheck: IElectiveCreditCheck | undefined;

            if (advising) {
                const required = chosen.slice(0, electiveCount);
                const electiveHours = required.reduce((sum, elective) => sum + elective.creditHours, 0);
                const hours = await draftHours(user, term._id, session);
                const allowance = getStandardAllowance(user.student!.currentSemester);
                if (hours + electiveHours > MAX_TOTAL_HOURS) {
                    throw new ElectiveRefusal(
                        409,
                        `These electives bring you to ${hours + electiveHours} credit hours, above the ${MAX_TOTAL_HOURS}-hour maximum.`,
                    );
                }
                creditCheck = {
                    draftHours: hours,
                    electiveHours,
                    allowance,
                    maximum: MAX_TOTAL_HOURS,
                    needsExtraHours: hours + electiveHours > allowance,
                };
                chosen.forEach((elective, index) =>
                    choices.push(toChoice(elective, index, index < electiveCount ? "submitted" : "alternative")),
                );
            } else {
                // Confirmed in rank order while seats remain.
                let confirmed = 0;
                for (const [index, elective] of chosen.entries()) {
                    if (confirmed >= electiveCount) {
                        choices.push(toChoice(elective, index, "alternative"));
                    } else if (await takeSeat(elective.offeringId, session)) {
                        confirmed += 1;
                        choices.push(toChoice(elective, index, "confirmed"));
                    } else {
                        choices.push(toChoice(elective, index, "full"));
                    }
                }
                if (confirmed === 0) {
                    throw new ElectiveRefusal(
                        409,
                        "None of your choices has a seat left. Choose other electives.",
                    );
                }
            }

            const now = new Date();
            const status: ElectiveSelectionStatus = advising ? "Submitted" : "Confirmed";
            const fields = {
                studentType: advising ? ("Advising" as const) : ("Normal" as const),
                electiveCount,
                choices,
                status,
                submittedAt: now,
                creditCheck,
                history: [{ status, at: now, by: user._id }],
            };
            if (existing) {
                // A withdrawn selection is replaced by the new one (Req 137).
                existing.set(fields);
                if (!advising) existing.set("creditCheck", undefined);
                saved = await existing.save({ session });
            } else {
                const created = await ElectiveSelection.create(
                    [{ student: user._id, term: term._id, ...fields }],
                    { session },
                );
                saved = created[0] ?? null;
            }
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

    const selection = saved as ElectiveSelectionDocument | null;
    if (!selection) throw new Error("The elective choices were not saved.");

    // Notifications are sent once the choices are saved, never inside the transaction.
    if (selection.studentType === "Advising" && user.student?.assignedAdvisorId) {
        await notify(user.student.assignedAdvisorId, {
            type: "REQUEST",
            title: "Elective choices to review",
            body: `${await studentLabel(user._id)} submitted ranked elective choices for your approval.`,
            link: { kind: "elective-selection", id: selection._id.toString() },
            event: `elective-submitted:${selection._id.toString()}:${selection.submittedAt.getTime()}`,
        });
    }
    return selection;
}

function toChoice(
    elective: EligibleElective,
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

/** What the student sees of their selection. */
export function presentSelection(selection: ElectiveSelectionDocument) {
    return {
        id: selection._id.toString(),
        status: selection.status,
        studentType: selection.studentType,
        electiveCount: selection.electiveCount,
        submittedAt: selection.submittedAt,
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
