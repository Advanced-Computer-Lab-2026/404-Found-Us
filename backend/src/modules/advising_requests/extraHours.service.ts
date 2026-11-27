import mongoose from "mongoose";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { getAdditionalCourseOptions } from "../advising_schedule/advisingSchedule.route.js";
import { validateBachelorCourses, bachelorCategory } from "../advising_schedule/bachelorRules.js";
import {
    checkExtraHours,
    getStandardAllowance,
    isProbationStudent,
    priceLine,
    projectsGraduationWithinYear,
} from "./extraHours.helpers.js";
import { isOfferingEligible, majorFaculties } from "../offerings/offeringEligibility.js";

export class ExtraHoursError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

export async function extraHoursContext(studentKey: string, termKey: string, advisorId: string) {
    const student = await User.findOne(
        mongoose.isValidObjectId(studentKey)
            ? { _id: studentKey }
            : { "student.studentId": studentKey },
    );
    if (!student?.student || student.role !== "Advising Student")
        throw new ExtraHoursError(404, "Advising student not found");
    const profile = student.student;
    const actor = await User.findById(advisorId).select("role");
    // Any advisor may request extra hours for any advising student (as with schedule editing).
    if (actor?.role !== "Advisor" && actor?.role !== "Coordinator")
        throw new ExtraHoursError(403, "Only advisors and coordinators can request extra hours");
    if (profile.academicStanding === "Probation" || isProbationStudent(profile.gpa))
        throw new ExtraHoursError(409, "Probation students cannot receive extra hours");
    if (
        profile.gpa === undefined ||
        !Number.isFinite(profile.gpa) ||
        profile.gpa < 0.7 ||
        profile.gpa > 5
    )
        throw new ExtraHoursError(409, "A valid GPA is required");
    if (!mongoose.isValidObjectId(termKey))
        throw new ExtraHoursError(400, "A valid term is required");
    const term = await AcademicTerm.findById(termKey);
    if (!term?.isActive || !term.season)
        throw new ExtraHoursError(409, "Select an active academic term");
    const draft = await AdvisingSchedule.findOne({
        studentId: student._id,
        termId: term._id,
        status: "draft",
    });
    if (!draft)
        throw new ExtraHoursError(409, "Create an advising draft before requesting extra hours");
    const selected = [
        ...draft.mandatoryCourses,
        ...draft.additionalCourses,
        ...(draft.bachelorProject ? [draft.bachelorProject] : []),
    ];
    const selectedHours = selected.reduce((sum, course) => sum + course.creditHours, 0);
    const allowance = getStandardAllowance(profile.currentSemester);
    const records = await AcademicRecord.find({ student: student._id });
    const completed = new Set(
        records.filter((r) => r.status === "completed").map((r) => String(r.course)),
    );
    const repeated = new Set(
        records.filter((r) => r.status === "failed").map((r) => String(r.course)),
    );
    const unattended = new Set(
        records.filter((r) => r.status === "unattended").map((r) => String(r.course)),
    );
    const curriculum = await Course.find({
        faculty: {
            $in: ["Common", "CSEN/DMET", ...majorFaculties(profile.major)],
        },
    });
    // A conservative one-year projection: all outstanding curriculum courses must
    // fit in this term and the next two seasons, respecting prerequisite order.
    const completedCourses = await Course.find({ _id: { $in: [...completed] } });
    const completedCodes = new Set(completedCourses.map((c) => c.courseCode));
    const graduatingWithinYear = projectsGraduationWithinYear(
        curriculum,
        completedCodes,
        term.season,
    );
    const maximum = draft.bachelorProject
        ? 34
        : graduatingWithinYear
          ? 34
          : Math.min(allowance + 3, 34);
    const options = await getAdditionalCourseOptions(
        student._id,
        profile,
        term._id,
        term.season,
        selected,
    );
    const selectedIds = new Set(selected.map((c) => String(c.course)));
    const mandatoryIds = options.unselectedMandatoryCourseIds.filter((id) => !completed.has(id));
    const mandatoryIdSet = new Set(mandatoryIds);
    const mandatory = await Course.find({ _id: { $in: mandatoryIds } });
    const offerings = await CourseOffering.find({ term: term._id, isPublished: true });
    const offered = new Set(
        offerings
            .filter((o) =>
                isOfferingEligible(o.eligibleGroups, profile.major, profile.currentSemester),
            )
            .map((o) => String(o.course)),
    );
    const bachelorCandidates = [
        ...mandatory.filter((course) => course.courseType === "core"),
        ...options.eligibleCourses.filter((course) => bachelorCategory(course) !== null),
    ];
    const candidates = (
        draft.bachelorProject
            ? bachelorCandidates
            : [...mandatory, ...(mandatoryIds.length ? [] : options.eligibleCourses)]
    ).filter((course) => {
        const courseId = String(course._id);
        const isBachelorMandatoryCore =
            Boolean(draft.bachelorProject) &&
            mandatoryIdSet.has(courseId) &&
            course.courseType === "core";
        const withinHourLimit = selectedHours + course.creditHours <= maximum;

        if (isBachelorMandatoryCore) {
            return !selectedIds.has(courseId) && withinHourLimit;
        }

        return (
            !selectedIds.has(courseId) &&
            offered.has(courseId) &&
            course.offeringSeason === term.season &&
            course.prerequisites.every((code) => completedCodes.has(code)) &&
            (draft.bachelorProject
                ? bachelorCategory(course) !== null
                : selectedHours + course.creditHours > allowance) &&
            withinHourLimit
        );
    });
    return {
        student,
        draft,
        term,
        selectedHours,
        allowance,
        maximum,
        graduatingWithinYear,
        repeated,
        categories: new Map(curriculum.map((c) => [c.courseCode, c.courseType])),
        courses: candidates.map((c) => ({
            _id: String(c._id),
            courseCode: c.courseCode,
            courseName: c.courseName,
            category: bachelorCategory(c),
            creditHours: c.creditHours,
            status: repeated.has(String(c._id))
                ? "Failed"
                : unattended.has(String(c._id))
                  ? "Unattended"
                  : "New",
        })),
    };
}

export function quoteExtraHours(
    context: Awaited<ReturnType<typeof extraHoursContext>>,
    ids: string[],
) {
    if (!ids.length || new Set(ids).size !== ids.length)
        throw new ExtraHoursError(400, "Select distinct courses for this request");
    if (context.draft.bachelorProject) {
        const courses = ids.map((id) => context.courses.find((c) => c._id === id));
        if (courses.some((c) => !c))
            throw new ExtraHoursError(409, "An accompanying course is not eligible");
        const requiredCoreIds = context.courses
            .filter(
                (course) =>
                    course.category === "core" &&
                    (course.status === "Failed" || course.status === "Unattended"),
            )
            .map((course) => course._id);
        if (requiredCoreIds.some((courseId) => !ids.includes(courseId)))
            throw new ExtraHoursError(
                409,
                "Select all failed or unattended core courses before requesting approval",
            );
        // Categories are loaded into the server context, never accepted from client input.
        const selected = [...context.draft.mandatoryCourses, ...context.draft.additionalCourses];
        const all = [...selected, ...courses.filter((c) => Boolean(c))].map((c) => ({
            ...c!,
            courseType: context.categories.get(c!.courseCode) ?? "",
        }));
        try {
            validateBachelorCourses(all, context.draft.bachelorProject.creditHours);
        } catch (error) {
            throw new ExtraHoursError(409, (error as Error).message);
        }
        const lines = courses.map((c) => {
            const isRepeated = context.repeated.has(c!._id);
            return {
                course: c!._id,
                hours: c!.creditHours,
                isRepeated,
                ...priceLine(c!.creditHours, isRepeated),
            };
        });
        return {
            lines,
            totalHours: lines.reduce((s, c) => s + c.hours, 0),
            totalCost: lines.reduce((s, c) => s + c.subtotal, 0),
            totalAfterRequest: context.selectedHours + lines.reduce((s, c) => s + c.hours, 0),
        };
    }
    let remainingAllowance = Math.max(0, context.allowance - context.selectedHours);
    let addedHours = 0;
    const lines = ids.map((id) => {
        const course = context.courses.find((c) => c._id === id);
        if (!course)
            throw new ExtraHoursError(
                409,
                "A selected course is already in the draft or is not eligible for extra hours. Refresh the course list.",
            );
        const hours = Math.max(0, course.creditHours - remainingAllowance);
        remainingAllowance = Math.max(0, remainingAllowance - course.creditHours);
        addedHours += course.creditHours;
        const isRepeated = context.repeated.has(id);
        return { course: id, hours, isRepeated, ...priceLine(hours, isRepeated) };
    });
    const check = checkExtraHours({
        semester: context.student.student!.currentSemester,
        isProbation: false,
        graduatingWithinYear: context.graduatingWithinYear,
        currentHours: context.selectedHours,
        extraHours: addedHours,
    });
    if (!check.ok) throw new ExtraHoursError(409, check.reason!);
    return {
        lines,
        totalHours: lines.reduce((s, c) => s + c.hours, 0),
        totalCost: lines.reduce((s, c) => s + c.subtotal, 0),
        totalAfterRequest: check.total,
    };
}
