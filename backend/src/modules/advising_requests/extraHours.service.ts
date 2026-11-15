
import mongoose from "mongoose";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { getAdditionalCourseOptions } from "../advising_schedule/advisingSchedule.route.js";
import {
    checkBachelorCompanions,
    companionKind,
} from "../advising_schedule/bachelorProject.rules.js";
import {
    checkExtraHours,
    getStandardAllowance,
    isProbationStudent,
    priceLine,
    projectsGraduationWithinYear,
} from "./extraHours.helpers.js";

export type ExtraHoursRequestType =
    | "regular"
    | "bachelor_project_companions";

export class ExtraHoursError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

export async function extraHoursContext(
    studentKey: string,
    termKey: string,
    advisorId: string,
    requestType: ExtraHoursRequestType = "regular",
) {
    const student = await User.findOne(
        mongoose.isValidObjectId(studentKey)
            ? { _id: studentKey }
            : { "student.studentId": studentKey },
    );

    if (!student?.student || student.role !== "Advising Student")
        throw new ExtraHoursError(404, "Advising student not found");

    const profile = student.student;

    if (String(profile.assignedAdvisorId) !== advisorId)
        throw new ExtraHoursError(
            403,
            "Only the assigned advisor can request extra hours",
        );

    if (
        profile.academicStanding === "Probation" ||
        isProbationStudent(profile.gpa)
    )
        throw new ExtraHoursError(
            409,
            "Probation students cannot receive extra hours",
        );

    if (
        profile.gpa === undefined ||
        !Number.isFinite(profile.gpa) ||
        profile.gpa < 0.7 ||
        profile.gpa > 5
    )
        throw new ExtraHoursError(409, "A valid GPA is required");

    if (!mongoose.isValidObjectId(termKey))
        throw new ExtraHoursError(400, "A valid term is required");

    if (
        requestType !== "regular" &&
        requestType !== "bachelor_project_companions"
    )
        throw new ExtraHoursError(400, "Invalid extra-hours request type");

    const term = await AcademicTerm.findById(termKey);

    if (!term?.isActive || !term.season)
        throw new ExtraHoursError(409, "Select an active academic term");

    const draft = await AdvisingSchedule.findOne({
        studentId: student._id,
        termId: term._id,
        status: "draft",
    });

    if (!draft)
        throw new ExtraHoursError(
            409,
            "Create an advising draft before requesting extra hours",
        );

    const bachelorProject = draft.bachelorProject ?? null;

    // Companion requests are only valid for students who have
    // already added a Bachelor Project to their draft.
    if (
        requestType === "bachelor_project_companions" &&
        !bachelorProject
    )
        throw new ExtraHoursError(
            409,
            "Add a Bachelor Project before requesting companion courses",
        );

    // All courses already selected in the draft count toward
    // the student's credit-hour allowance.
    const selected = [
        ...draft.mandatoryCourses,
        ...draft.additionalCourses,
        ...(bachelorProject ? [bachelorProject] : []),
        ...draft.bachelorProjectCompanions,
    ];

    const selectedHours = selected.reduce(
        (sum, course) => sum + course.creditHours,
        0,
    );

    let allowance: number;

    try {
        allowance = getStandardAllowance(profile.currentSemester);
    } catch (error) {
        throw new ExtraHoursError(
            409,
            error instanceof Error
                ? error.message
                : "The credit allowance cannot be calculated",
        );
    }

    // Load existing Bachelor Project companions separately.
    const companionDocs = bachelorProject
        ? await Course.find({
              _id: {
                  $in: draft.bachelorProjectCompanions.map(
                      (entry) => entry.course,
                  ),
              },
          })
        : [];

    const existingCompanions = companionDocs.map((course) => ({
        courseType: course.courseType,
        courseName: course.courseName,
    }));

    const records = await AcademicRecord.find({
        student: student._id,
    });

    const completed = new Set(
        records
            .filter((r) => r.status === "completed")
            .map((r) => String(r.course)),
    );

    const repeated = new Set(
        records
            .filter((r) => r.status === "failed")
            .map((r) => String(r.course)),
    );

    const unattended = new Set(
        records
            .filter((r) => r.status === "unattended")
            .map((r) => String(r.course)),
    );

    const curriculum = await Course.find({
        faculty: {
            $in: [
                "Common",
                "CSEN/DMET",
                profile.major === "CS" ? "CSEN" : "DMET",
                profile.major,
            ],
        },
    });

    const completedCourses = await Course.find({
        _id: { $in: [...completed] },
    });

    const completedCodes = new Set(
        completedCourses.map((c) => c.courseCode),
    );

    const graduatingWithinYear = projectsGraduationWithinYear(
        curriculum,
        completedCodes,
        term.season,
    );

    const maximum = graduatingWithinYear
        ? 34
        : Math.min(allowance + 3, 34);

    const options = await getAdditionalCourseOptions(
        student._id,
        profile,
        term._id,
        term.season,
        selected,
    );

    const selectedIds = new Set(
        selected.map((course) => String(course.course)),
    );

    const mandatoryIds = options.unselectedMandatoryCourseIds.filter(
        (id) => !completed.has(id),
    );

    const mandatory = await Course.find({
        _id: { $in: mandatoryIds },
    });

    const offerings = await CourseOffering.find({
        term: term._id,
        isPublished: true,
    });

    const offered = new Set(
        offerings
            .filter((o) =>
                o.eligibleGroups.some(
                    ([major, semester]) =>
                        major === profile.major &&
                        semester === profile.currentSemester,
                ),
            )
            .map((o) => String(o.course)),
    );

    const candidates = [
        ...mandatory,
        ...(mandatoryIds.length ? [] : options.eligibleCourses),
    ].filter((course) => {
        const isAvailable =
            !selectedIds.has(String(course._id)) &&
            offered.has(String(course._id)) &&
            course.offeringSeason === term.season &&
            course.prerequisites.every((code) =>
                completedCodes.has(code),
            ) &&
            selectedHours + course.creditHours > allowance &&
            selectedHours + course.creditHours <= maximum;

        if (!isAvailable) return false;

        // Only companion requests are restricted to
        // Bachelor Project companion-eligible courses.
        if (requestType === "bachelor_project_companions") {
            return companionKind(course) !== null;
        }

        // Regular extra-hours requests remain unrestricted
        // by Bachelor Project companion rules.
        return true;
    });

    return {
        student,
        draft,
        term,
        requestType,
        selectedHours,
        allowance,
        maximum,
        graduatingWithinYear,
        repeated,
        bachelorProject: Boolean(bachelorProject),
        companionCourses: existingCompanions,
        courses: candidates.map((course) => ({
            _id: String(course._id),
            courseCode: course.courseCode,
            courseName: course.courseName,
            courseType: course.courseType,
            creditHours: course.creditHours,
            status: repeated.has(String(course._id))
                ? "Failed"
                : unattended.has(String(course._id))
                  ? "Unattended"
                  : "New",
        })),
    };
}

export function quoteExtraHours(
    context: Awaited<ReturnType<typeof extraHoursContext>>,
    ids: string[],
    requestType: ExtraHoursRequestType = context.requestType,
) {
    if (!ids.length || new Set(ids).size !== ids.length)
        throw new ExtraHoursError(
            400,
            "Select distinct courses for this request",
        );

    if (requestType !== context.requestType)
        throw new ExtraHoursError(
            400,
            "The request type does not match the loaded course options",
        );

    let remainingAllowance = Math.max(
        0,
        context.allowance - context.selectedHours,
    );

    let addedHours = 0;

    const picked: {
        courseType: string;
        courseName: string;
    }[] = [];

    const lines = ids.map((id) => {
        const course = context.courses.find(
            (candidate) => candidate._id === id,
        );

        if (!course)
            throw new ExtraHoursError(
                409,
                "A selected course is already in the draft or is not eligible for extra hours. Refresh the course list.",
            );

        picked.push(course);

        const hours = Math.max(
            0,
            course.creditHours - remainingAllowance,
        );

        remainingAllowance = Math.max(
            0,
            remainingAllowance - course.creditHours,
        );

        addedHours += course.creditHours;

        const isRepeated = context.repeated.has(id);

        return {
            course: id,
            hours,
            isRepeated,
            ...priceLine(hours, isRepeated),
        };
    });

    // Apply the 4-course / 2-core / 2-humanities limits
    // only to explicit Bachelor Project companion requests.
    if (requestType === "bachelor_project_companions") {
        if (!context.bachelorProject)
            throw new ExtraHoursError(
                409,
                "A Bachelor Project is required for companion courses",
            );

        const problem = checkBachelorCompanions([
            ...context.companionCourses,
            ...picked,
        ]);

        if (problem)
            throw new ExtraHoursError(409, problem);
    }

    const check = checkExtraHours({
        semester: context.student.student!.currentSemester,
        isProbation: false,
        graduatingWithinYear: context.graduatingWithinYear,
        currentHours: context.selectedHours,
        extraHours: addedHours,
    });

    if (!check.ok)
        throw new ExtraHoursError(409, check.reason!);

    return {
        lines,
        totalHours: lines.reduce(
            (sum, course) => sum + course.hours,
            0,
        ),
        totalCost: lines.reduce(
            (sum, course) => sum + course.subtotal,
            0,
        ),
        totalAfterRequest: check.total,
    };
}
