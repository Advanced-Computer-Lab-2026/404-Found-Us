import type mongoose from "mongoose";
import type { StudentFilter } from "@404-found-us/shared";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";

type Condition = Record<string, unknown>;
type CourseFilter = Extract<StudentFilter, { field: "course" }>;

/**
 * Students taking one of the courses this term. A registration can live in three
 * places: the academic record, a processed advising schedule, or the standard
 * schedule a Normal Student is assigned to.
 */
async function takingNow(courseIds: string[]): Promise<Condition> {
    const fromRecords = await AcademicRecord.distinct("student", {
        course: { $in: courseIds },
        status: "current",
    });
    const either: Condition[] = [{ _id: { $in: fromRecords } }];

    const term = await AcademicTerm.findOne({ isActive: true });
    if (term) {
        const codes = await Course.distinct("courseCode", { _id: { $in: courseIds } });
        const fromSchedules = await StudentSchedule.distinct("studentId", {
            termId: term._id,
            kind: "advising",
            status: "processed",
            "registeredCourses.courseCode": { $in: codes },
        });
        either.push({ _id: { $in: fromSchedules } });

        const templates = await StandardSchedule.find({
            term: term._id,
            isPublished: true,
        }).populate({ path: "allocatedSlots.offeringId", select: "course" });
        for (const template of templates) {
            const teaches = template.allocatedSlots.some((slot) => {
                const offering = slot.offeringId as unknown as {
                    course?: mongoose.Types.ObjectId;
                } | null;
                return courseIds.includes(String(offering?.course));
            });
            if (!teaches) continue;
            either.push({
                role: "Normal Student",
                "student.assignedScheduleId": template._id,
                "student.major": template.major,
                "student.currentSemester": template.semester,
            });
        }
    }
    return { $or: either };
}

async function courseCondition({ status, courseIds }: CourseFilter): Promise<Condition> {
    if (status === "taking") return takingNow(courseIds);
    const students = await AcademicRecord.distinct("student", {
        course: { $in: courseIds },
        status,
    });
    return { _id: { $in: students } };
}

/** The database condition for one filter. */
export async function filterCondition(
    filter: StudentFilter,
    ownerId: mongoose.Types.ObjectId,
): Promise<Condition> {
    switch (filter.field) {
        case "course":
            return courseCondition(filter);
        case "major":
            return { "student.major": { $in: filter.values } };
        case "studentType":
            return { "student.studentType": { $in: filter.values } };
        case "semester":
            return { "student.currentSemester": { $in: filter.values } };
        case "standing":
            return { "student.academicStanding": { $in: filter.values } };
        case "gpa":
            // A student with no GPA yet matches no range.
            return {
                "student.gpa": { $gte: filter.min ?? 0.7, $lte: filter.max ?? 5 },
            };
        case "myAdvisees":
            return { "student.assignedAdvisorId": ownerId };
    }
}
