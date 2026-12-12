import mongoose from "mongoose";
import { User } from "../users/User.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";
import type { ICourse } from "../courses/Course.js";
import { ElectiveSelection } from "./ElectiveSelection.js";
import { ElectivePriority } from "./ElectivePriority.js";
import { ElectiveRefusal, SEASON_OF_SEMESTER } from "./electiveEligibility.js";
import { currentWindow, ELECTIVE_SEMESTERS, offeringSeats, studentElectives } from "./electives.service.js";

const ELECTIVE_PLACEHOLDER = /^ELEC\b/i;

export interface ElectiveDashboardFilters {
    /** CS or DMET: the offerings open to that major, and only its students in the counts. */
    major?: string;
    /** "priority" or "standard". */
    priority?: string;
}

export interface ElectiveDashboardRow {
    offeringId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    majors: string[];
    capacity: number;
    /** Confirmed, approved and auto-assigned seats (Req 136, 139, 143). */
    enrolled: number;
    /** enrolled / capacity, 0-1; null without seats. */
    fillRate: number | null;
    targetEnrollment: number | null;
    isPriority: boolean;
    /** Students this elective was recommended to (Req 133). */
    recommended: number;
    /** Students who ranked it among their choices (Req 136). */
    chosen: number;
}

/** The majors an offering is published for, as student profiles name them. */
function offeringMajors(groups: readonly (readonly [string, number])[] | undefined, majors: string[]) {
    return majors.filter((major) =>
        (groups ?? []).some(([groupMajor, semester]) => isOfferingEligible([[groupMajor, semester]], major, semester)),
    );
}

/**
 * Req 142 (Coordinator): per elective offering this term, its seats, how many
 * students hold one, the fill rate against the target, the priority flag
 * (ElectivePriority), and how many students were recommended it against how
 * many chose it. Filtered by major and priority.
 */
export async function electiveDashboard(filters: ElectiveDashboardFilters = {}) {
    const current = await currentWindow();
    if (!current) throw new ElectiveRefusal(409, "There is no active academic term.");
    const termId = current.term._id;

    const allMajors = ((await User.distinct("student.major", { "student.major": { $exists: true } })) as string[])
        .filter(Boolean)
        .sort();

    const offerings = (
        await CourseOffering.find({ term: termId, isPublished: true }).populate<{
            course: ICourse & { _id: mongoose.Types.ObjectId };
        }>("course", "courseCode courseName creditHours courseType")
    ).filter(
        (offering) =>
            offering.course?.courseType === "elective" && !ELECTIVE_PLACEHOLDER.test(offering.course.courseCode),
    );
    const priorities = new Map(
        (await ElectivePriority.find({ offering: { $in: offerings.map((o) => o._id) } })).map((p) => [
            p.offering.toString(),
            p,
        ]),
    );

    // The students counted: 9th/10th semester in this term's season, of the chosen major.
    const students = (
        await User.find({
            role: { $in: ["Normal Student", "Advising Student"] },
            "student.currentSemester": { $in: [...ELECTIVE_SEMESTERS] },
            ...(filters.major ? { "student.major": filters.major as "CS" | "DMET" } : {}),
        })
    ).filter((student) => SEASON_OF_SEMESTER[student.student!.currentSemester] === current.term.season);

    const enrolled = new Map<string, number>();
    const chosen = new Map<string, number>();
    const selections = await ElectiveSelection.find({
        term: termId,
        student: { $in: students.map((s) => s._id) },
        status: { $ne: "Withdrawn" },
    });
    for (const selection of selections) {
        for (const choice of selection.choices) {
            const id = choice.offering.toString();
            if (choice.status === "withdrawn") continue;
            chosen.set(id, (chosen.get(id) ?? 0) + 1);
            if (choice.status === "confirmed" || choice.status === "approved") {
                enrolled.set(id, (enrolled.get(id) ?? 0) + 1);
            }
        }
    }

    // Req 133: the same recommendations each student sees, counted per course.
    const recommended = new Map<string, number>();
    if (current.window) {
        const withWindow = { ...current, window: current.window };
        for (const student of students) {
            const { electives } = await studentElectives(student, withWindow);
            for (const e of electives) {
                if (e.recommended) recommended.set(e.courseCode, (recommended.get(e.courseCode) ?? 0) + 1);
            }
        }
    }

    const rows: ElectiveDashboardRow[] = offerings
        .map((offering) => {
            const id = offering._id.toString();
            const { capacity } = offeringSeats(offering);
            const priority = priorities.get(id);
            const held = enrolled.get(id) ?? 0;
            return {
                offeringId: id,
                courseCode: offering.course.courseCode,
                courseName: offering.course.courseName,
                creditHours: offering.course.creditHours,
                majors: offeringMajors(offering.eligibleGroups, allMajors),
                capacity,
                enrolled: held,
                fillRate: capacity > 0 ? held / capacity : null,
                targetEnrollment: priority && priority.targetEnrollment > 0 ? priority.targetEnrollment : null,
                isPriority: priority?.isPriority ?? false,
                recommended: recommended.get(offering.course.courseCode) ?? 0,
                chosen: chosen.get(id) ?? 0,
            };
        })
        .filter(
            (row) =>
                (!filters.major || row.majors.includes(filters.major)) &&
                (!filters.priority || row.isPriority === (filters.priority === "priority")),
        )
        .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

    const capacity = rows.reduce((sum, row) => sum + row.capacity, 0);
    const seated = rows.reduce((sum, row) => sum + row.enrolled, 0);
    return {
        term: { id: termId.toString(), name: current.term.name },
        totals: {
            electives: rows.length,
            capacity,
            enrolled: seated,
            fillRate: capacity > 0 ? seated / capacity : null,
            priority: rows.filter((row) => row.isPriority).length,
            belowTarget: rows.filter((row) => row.targetEnrollment !== null && row.enrolled < row.targetEnrollment)
                .length,
        },
        rows,
        options: { majors: allMajors },
    };
}
