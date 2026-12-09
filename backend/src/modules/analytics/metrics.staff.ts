import { User, STUDENT_ROLES, type UserRole } from "../users/User.js";
import type { Types } from "mongoose";
export async function getUsersByRole(role?: string, isActive?: boolean) {
  const filters = {
    ...(role !== undefined ? { role } : {}),
    ...(isActive !== undefined ? { isActive } : {}),
  };

  const rows = await User.aggregate<{ _id: string; users: number }>([
    { $match: filters },
    { $group: { _id: "$role", users: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  if (role !== undefined) {
    return [{ role, users: rows[0]?.users ?? 0 }];
  }

  return rows.map(({ _id, users }) => ({ role: _id, users }));
}
// export async function getStudentsPerAdvisor() {
export async function getStudentsPerAdvisor(major?: "CS" | "DMET") {
  return User.aggregate<{
    advisorId: Types.ObjectId;
    advisorName: string;
    students: number;
  }>([
    {
      $match: {
        role: { $in: STUDENT_ROLES },
        "student.assignedAdvisorId": { $type: "objectId" },
        ...(major ? { "student.major": major } : {}),
      },
    },
    {
      $group: {
        _id: "$student.assignedAdvisorId",
        students: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "_id",
        foreignField: "_id",
        as: "advisor",
      },
    },
    { $unwind: "$advisor" },
    { $match: { "advisor.role": "Advisor" } },
    {
      $project: {
        _id: 0,
        advisorId: "$_id",
        advisorName: "$advisor.fullName",
        students: 1,
      },
    },
    { $sort: { students: -1, advisorName: 1, advisorId: 1 } },
  ]);
}