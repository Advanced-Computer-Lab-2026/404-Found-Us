import type { ClientSession } from "mongoose";
import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
// Imported for its model too: offerings are populated with their course here.
import { Course, type CourseDocument, type IElectiveProfile } from "../courses/Course.js";
void Course;
import type { UserDocument } from "../users/User.js";
import { ElectiveWindow } from "./ElectiveWindow.js";
import { isEligibleElective, offeringSeats, studentHistory } from "./electives.service.js";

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

/** One elective the student may choose, as Req 132 shows it. */
export interface EligibleElective {
    offeringId: string;
    courseId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    profile: IElectiveProfile | null;
    prerequisites: string[];
    capacity: number;
    /** Seats held now, from electiveSeats or, before any, the tutorials (offeringSeats). */
    taken: number;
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
    opensAt: Date | null;
    closesAt: Date | null;
    electiveCount: number;
    /** False when the active term is not the season of the student's semester. */
    seasonMatches: boolean;
    electives: EligibleElective[];
}

/**
 * Everything elective selection needs for one student in the active term: the
 * window (ElectiveWindow), how many electives to choose, and the electives they
 * may take, by the same rules as the recommendations (isEligibleElective, Req
 * 132). Full electives are listed, marked full, because they cannot be chosen.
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

    const window = await ElectiveWindow.findOne({ term: term._id }).session(session ?? null);
    const now = new Date();
    const windowState: ElectiveWindowState = !window
        ? "not-configured"
        : now < window.opensAt
          ? "not-open"
          : now > window.closesAt
            ? "closed"
            : "open";
    const seasonMatches = term.season === SEASON_OF_SEMESTER[profile.currentSemester];
    const base = {
        term,
        windowState,
        opensAt: window?.opensAt ?? null,
        closesAt: window?.closesAt ?? null,
        electiveCount: window?.electivesRequired ?? 2,
        seasonMatches,
    };
    if (!seasonMatches) return { ...base, electives: [] };

    const [offerings, { history }] = await Promise.all([
        CourseOffering.find({ term: term._id, isPublished: true })
            .populate<{ course: CourseDocument | null }>("course")
            .session(session ?? null),
        studentHistory(user._id, session),
    ]);

    const electives = offerings
        .filter((offering) => isEligibleElective(offering, profile, history))
        .map((offering): EligibleElective => {
            const course = offering.course!;
            const seats = offeringSeats(offering);
            const seatsLeft = Math.max(0, seats.capacity - seats.enrolled);
            return {
                offeringId: offering._id.toString(),
                courseId: course._id.toString(),
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                profile: course.electiveProfile ?? null,
                prerequisites: course.prerequisites,
                capacity: seats.capacity,
                taken: seats.enrolled,
                seatsLeft,
                full: seatsLeft === 0,
            };
        })
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    return { ...base, electives };
}
