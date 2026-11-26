import type { Types } from "mongoose";
import { Course } from "../courses/Course.js";
import { User } from "../users/User.js";
import { AcademicRecord } from "./AcademicRecord.js";

/**
 * Req 54: each student's completed credit hours, from their academic records: the
 * credit hours of every course they completed, a course counted once however many
 * times it appears.
 */
export async function completedHoursOf(
    studentIds: readonly Types.ObjectId[],
): Promise<Map<string, number>> {
    const records = await AcademicRecord.find(
        { student: { $in: studentIds }, status: "completed" },
        { student: 1, course: 1 },
    ).lean();

    const coursesByStudent = new Map<string, Set<string>>();
    for (const record of records) {
        const student = record.student.toString();
        const courses = coursesByStudent.get(student) ?? new Set<string>();
        courses.add(record.course.toString());
        coursesByStudent.set(student, courses);
    }

    const courseIds = [...new Set(records.map((record) => record.course.toString()))];
    const creditHours = new Map(
        (await Course.find({ _id: { $in: courseIds } }, { creditHours: 1 }).lean()).map(
            (course) => [course._id.toString(), course.creditHours ?? 0],
        ),
    );

    return new Map(
        studentIds.map((id) => {
            const courses = coursesByStudent.get(id.toString()) ?? new Set<string>();
            const total = [...courses].reduce(
                (sum, course) => sum + (creditHours.get(course) ?? 0),
                0,
            );
            return [id.toString(), total];
        }),
    );
}

/** One student's completed credit hours. */
export async function completedHoursFor(studentId: Types.ObjectId): Promise<number> {
    return (await completedHoursOf([studentId])).get(studentId.toString()) ?? 0;
}

/**
 * Works out these students' completed hours from their records, saves any that
 * changed on the student, and returns them all. Call it before showing the hours,
 * so the saved value is always current.
 */
export async function refreshCompletedHours(
    studentIds: readonly Types.ObjectId[],
): Promise<Map<string, number>> {
    const [hours, students] = await Promise.all([
        completedHoursOf(studentIds),
        User.find({ _id: { $in: studentIds } })
            .select("student.completedHours")
            .lean<{ _id: Types.ObjectId; student?: { completedHours?: number } }[]>(),
    ]);
    const changed = students.filter(
        (student) =>
            student.student &&
            (student.student.completedHours ?? 0) !== hours.get(student._id.toString()),
    );
    if (changed.length > 0) {
        await User.bulkWrite(
            changed.map((student) => ({
                updateOne: {
                    filter: { _id: student._id },
                    update: {
                        $set: { "student.completedHours": hours.get(student._id.toString()) ?? 0 },
                    },
                },
            })),
        );
    }
    return hours;
}

/** One student's completed hours, refreshed first. */
export async function refreshedCompletedHours(studentId: Types.ObjectId): Promise<number> {
    return (await refreshCompletedHours([studentId])).get(studentId.toString()) ?? 0;
}

/** Every student's completed hours, refreshed; returns how many changed. */
export async function saveCompletedHours(): Promise<number> {
    const students = await User.find({ student: { $exists: true } })
        .select("student.completedHours")
        .lean<{ _id: Types.ObjectId; student?: { completedHours?: number } }[]>();
    const hours = await refreshCompletedHours(students.map((student) => student._id));
    return students.filter(
        (student) => (student.student?.completedHours ?? 0) !== hours.get(student._id.toString()),
    ).length;
}
