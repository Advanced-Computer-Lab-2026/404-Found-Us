import type { Types } from "mongoose";
import { AcademicRecord } from "../records/AcademicRecord.js";
import {Course} from "../courses/Course.js";
type FailRateCount = {
  _id: "failed" | "completed";
  count: number;
};

export async function getFailRate(
  courseId: Types.ObjectId,
  termId: Types.ObjectId,
) {
  const counts = await AcademicRecord.aggregate<FailRateCount>([
    {
      $match: {
        course: courseId,
        term: termId,
        status: { $in: ["failed", "completed"] },
      },
    },
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
      },
    },
  ]);

  const failed = counts.find((row) => row._id === "failed")?.count ?? 0;
  const completed = counts.find((row) => row._id === "completed")?.count ?? 0;
  const total = failed + completed;

  return {
    failed,
    completed,
    total,
    failRatePercent: total === 0 ? null : (failed / total) * 100,
  };
}
export async function getTopFailedCourses(termId: Types.ObjectId) {
  const rows = await AcademicRecord.aggregate<{
    _id: Types.ObjectId;
    failedStudents: number;
  }>([
    { $match: { term: termId, status: "failed" } },
    { $group: { _id: "$course", failedStudents: { $sum: 1 } } },
    { $sort: { failedStudents: -1, _id: 1 } },
    { $limit: 5 },
  ]);

  const courses = await Course.find({
    _id: { $in: rows.map((row) => row._id) },
  })
    .select("courseCode")
    .lean();

  const codesById = new Map(
    courses.map((course) => [course._id.toString(), course.courseCode]),
  );

  return rows.map(({ _id, failedStudents }) => ({
    courseId: _id,
    courseCode: codesById.get(_id.toString()) ?? null,
    failedStudents,
  }));
}
export async function getCourseEnrolment(
  courseId: Types.ObjectId,
  termId: Types.ObjectId,
) {
  const enrolledStudents = await AcademicRecord.countDocuments({
    course: courseId,
    term: termId,
    status: "current",
  });

  return { enrolledStudents };
}
export async function getGradeDistribution(
  courseId: Types.ObjectId,
  termId: Types.ObjectId,
) {
  const rows = await AcademicRecord.aggregate<{
    _id: string;
    students: number;
  }>([
    {
      $match: {
        course: courseId,
        term: termId,
        status: { $in: ["completed", "failed"] },
        grade: { $regex: /^[A-F][+-]?$/ },
      },
    },
    { $group: { _id: "$grade", students: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  return rows.map(({ _id, students }) => ({
    grade: _id,
    students,
  }));
}