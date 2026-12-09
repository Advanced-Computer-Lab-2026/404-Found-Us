import type { ClientSession } from "mongoose";
import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
// Imported for its model too: offerings are populated with their course here.
import { Course, type CourseDocument, type IElectiveAttributes } from "../courses/Course.js";
void Course;
import type { UserDocument } from "../users/User.js";

/** A refused elective action, with the HTTP status to answer with. */
export class ElectiveRefusal extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

/**
 * The 9th semester is the Winter term (September to January) and the 10th the
 * Spring term (February to June). A student chooses the electives of their own
 * semester, so only in the term of that season.
 */
export const SEASON_OF_SEMESTER: Record<number, "Winter" | "Spring"> = { 9: "Winter", 10: "Spring" };

export type ElectiveWindowState = "not-configured" | "not-open" | "open" | "closed";

export function electiveWindowState(
    term: Pick<AcademicTermDocument, "electiveSelection">,
    now = new Date(),
): ElectiveWindowState {
    const window = term.electiveSelection;
    if (!window) return "not-configured";
    if (now < window.opensAt) return "not-open";
    if (now > window.closesAt) return "closed";
    return "open";
}

/** One elective the student may choose, as Req 132 shows it. */
export interface EligibleElective {
    offeringId: string;
    courseId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    description: string;
    attributes: IElectiveAttributes | null;
    prerequisites: string[];
    capacity: number;
    seatsLeft: number;
    full: boolean;
}

/**
 * Only Normal Students and Advising Students in their 9th or 10th semester take
 * part in elective selection (Req 129, 132).
 */
export function assertElectiveStudent(user: UserDocument): void {
    if (user.role !== "Normal Student" && user.role !== "Advising Student") {
        throw new ElectiveRefusal(403, "Only students choose electives.");
    }
    const semester = user.student?.currentSemester;
    if (semester !== 9 && semester !== 10) {
        throw new ElectiveRefusal(
            403,
            "Elective selection is for students in their 9th or 10th semester.",
        );
    }
}

export interface ElectiveContext {
    term: AcademicTermDocument;
    windowState: ElectiveWindowState;
    electiveCount: number;
    /** False when the active term is not the season of the student's semester. */
    seasonMatches: boolean;
    electives: EligibleElective[];
}

/**
 * Everything elective selection needs for one student in the active term:
 * the window, how many electives to choose, and the electives they may take
 * (Req 132): published elective offerings of their major and semester in this
 * season, not already completed, with every prerequisite completed. Full
 * electives are listed, marked full, because they cannot be chosen.
 *
 * Pass the transaction's session to read inside it, so a submission checks
 * everything again on the same snapshot it writes to (Req 136).
 */
export async function loadElectiveContext(
    user: UserDocument,
    session?: ClientSession,
): Promise<ElectiveContext> {
    assertElectiveStudent(user);
    const profile = user.student!;

    const term = await AcademicTerm.findOne({ isActive: true }).session(session ?? null);
    if (!term) throw new ElectiveRefusal(409, "There is no active academic term.");

    const electiveCount = term.electiveSelection?.electiveCount ?? 2;
    const seasonMatches = term.season === SEASON_OF_SEMESTER[profile.currentSemester];
    const base = {
        term,
        windowState: electiveWindowState(term),
        electiveCount,
        seasonMatches,
    };
    if (!seasonMatches) return { ...base, electives: [] };

    const records = await AcademicRecord.find({ student: user._id, status: "completed" })
        .populate<{ course: { courseCode: string } | null }>("course", "courseCode")
        .session(session ?? null);
    const completed = new Set(
        records.map((record) => record.course?.courseCode).filter((code): code is string => !!code),
    );

    const offerings = await CourseOffering.find({
        term: term._id,
        isPublished: true,
        electiveSeats: { $exists: true },
    })
        .populate<{ course: CourseDocument | null }>("course")
        .session(session ?? null);

    const electives = offerings
        .filter((offering) => {
            const course = offering.course;
            return (
                !!course &&
                course.courseType === "elective" &&
                course.offeringSeason === term.season &&
                isOfferingEligible(offering.eligibleGroups, profile.major, profile.currentSemester) &&
                !completed.has(course.courseCode) &&
                course.prerequisites.every((code) => completed.has(code))
            );
        })
        .map((offering): EligibleElective => {
            const course = offering.course!;
            const seats = offering.electiveSeats!;
            const seatsLeft = Math.max(0, seats.capacity - seats.taken);
            return {
                offeringId: offering._id.toString(),
                courseId: course._id.toString(),
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                description: course.description ?? "",
                attributes: course.electiveAttributes ?? null,
                prerequisites: course.prerequisites,
                capacity: seats.capacity,
                seatsLeft,
                full: seatsLeft === 0,
            };
        })
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    return { ...base, electives };
}
