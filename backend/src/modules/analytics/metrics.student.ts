import type { Types } from "mongoose";
import {
    ADVISING_STUDENT_WORKFLOW_STATUSES,
    STUDENT_ROLES,
    User,
    type StudentRole,
} from "../users/User.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";

// Query functions for the student metrics. They take a filter and return numbers
// or lists; the wrappers in metrics.ts turn them into answers.

// Which students a metric counts. Leave a field out to count everyone.
export interface StudentFilter {
    major?: "CS" | "DMET";
    semester?: number;
    advisorId?: Types.ObjectId; // only this advisor's students
    type?: StudentRole; // only "Normal Student" or only "Advising Student"
}

// Active students of the given roles who match the filter.
function studentMatch(filter: StudentFilter, roles: readonly StudentRole[] = STUDENT_ROLES) {
    return {
        // role: { $in: [...roles] },
        role: { $in: filter.type ? roles.filter((role) => role === filter.type) : [...roles] },
        isActive: true,
        ...(filter.major ? { "student.major": filter.major } : {}),
        ...(filter.semester ? { "student.currentSemester": filter.semester } : {}),
        ...(filter.advisorId ? { "student.assignedAdvisorId": filter.advisorId } : {}),
    };
}

export async function getStudentsByStanding(filter: StudentFilter) {
    const rows = await User.aggregate<{ _id: string; students: number }>([
        { $match: studentMatch(filter) },
        { $group: { _id: "$student.academicStanding", students: { $sum: 1 } } },
    ]);
    const good = rows.find((row) => row._id === "Good Academic Standing")?.students ?? 0;
    const probation = rows.find((row) => row._id === "Probation")?.students ?? 0;
    return { good, probation, total: good + probation };
}

export async function getAverageGpa(filter: StudentFilter) {
    const [row] = await User.aggregate<{ average: number; students: number }>([
        { $match: { ...studentMatch(filter), "student.gpa": { $type: "number" } } },
        { $group: { _id: null, average: { $avg: "$student.gpa" }, students: { $sum: 1 } } },
    ]);
    return {
        average: row ? Math.round(row.average * 100) / 100 : null,
        students: row?.students ?? 0,
    };
}

// Advising students per workflow step, in the order the steps happen.
export async function getAdvisingStatusCounts(filter: StudentFilter) {
    const rows = await User.aggregate<{ _id: string; students: number }>([
        { $match: studentMatch(filter, ["Advising Student"]) },
        { $group: { _id: "$student.workflow.status", students: { $sum: 1 } } },
    ]);
    const order: readonly string[] = ADVISING_STUDENT_WORKFLOW_STATUSES;
    return rows
        .map((row) => ({ status: row._id, students: row.students }))
        .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
}

export async function getStudentsNotStarted(filter: StudentFilter) {
    const users = await User.find({
        ...studentMatch(filter, ["Advising Student"]),
        "student.workflow.status": "Not Started",
    })
        .select("fullName student.studentId")
        .sort({ fullName: 1 })
        .lean();
    return users.map((user) => ({
        fullName: user.fullName,
        studentId: user.student?.studentId ?? "",
    }));
}

// Students with a failed or unattended course they have not passed since.
export async function getStudentsWithFailedCourses(filter: StudentFilter) {
    const students = await User.find(studentMatch(filter))
        .select("fullName student.studentId")
        .lean();
    const rows = await AcademicRecord.aggregate<{ _id: Types.ObjectId; courses: string[] }>([
        { $match: { student: { $in: students.map((student) => student._id) } } },
        {
            $group: {
                _id: { student: "$student", course: "$course" },
                statuses: { $addToSet: "$status" },
            },
        },
        // failed or unattended at least once, and never completed
        { $match: { statuses: { $in: ["failed", "unattended"], $nin: ["completed"] } } },
        {
            $lookup: {
                from: Course.collection.name,
                localField: "_id.course",
                foreignField: "_id",
                as: "course",
            },
        },
        { $unwind: "$course" },
        { $group: { _id: "$_id.student", courses: { $push: "$course.courseCode" } } },
    ]);
    const byId = new Map(students.map((student) => [student._id.toString(), student]));
    return rows
        .map((row) => {
            const student = byId.get(row._id.toString());
            return {
                fullName: student?.fullName ?? "Unknown student",
                studentId: student?.student?.studentId ?? "",
                courses: row.courses.sort(),
            };
        })
        .sort(
            (a, b) => b.courses.length - a.courses.length || a.fullName.localeCompare(b.fullName),
        );
}

export async function getAdvisingReasons(filter: StudentFilter) {
    const rows = await User.aggregate<{ _id: string; students: number }>([
        { $match: studentMatch(filter, ["Advising Student"]) },
        { $unwind: "$student.advisingReasons" },
        { $group: { _id: "$student.advisingReasons", students: { $sum: 1 } } },
        { $sort: { students: -1, _id: 1 } },
    ]);
    return rows.map((row) => ({ reason: row._id, students: row.students }));
}
