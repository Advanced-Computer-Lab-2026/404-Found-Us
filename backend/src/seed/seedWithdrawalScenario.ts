import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../modules/schedules/StudentSchedule.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import {
    extraHoursContext,
    quoteExtraHours,
} from "../modules/advising_requests/extraHours.service.js";
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");
await mongoose.connect(env.MONGODB_URI);
try {
    const student = await User.findOne({
        "student.studentId": "61-70070",
        role: "Advising Student",
    });
    const term = await AcademicTerm.findById("6ac6a101d5e8c4365017db9e");
    if (!student?.student?.assignedAdvisorId || !term?.isActive || term.season !== "Winter")
        throw new Error("An assigned advisor and active Winter term are required");
    const prepared: InstanceType<typeof Course>[] = [];
    for (const [index, suffix] of ["A", "B", "C"].entries()) {
        const course = await Course.findOneAndUpdate(
            { courseCode: `WITHDRAW-QA-${suffix}` },
            {
                $setOnInsert: {
                    courseName: `TEST ONLY: Withdrawal Practice ${suffix}`,
                    creditHours: 7,
                    courseType: "core",
                    faculty: "CSEN",
                    recommendedSemester: 7,
                    offeringSeason: "Winter",
                    prerequisites: [],
                    lectureHours: 2,
                    tutorialHours: 0,
                    labHours: 0,
                },
            },
            { upsert: true, returnDocument: "after" },
        );
        await CourseOffering.updateOne(
            { course: course!._id, term: term._id },
            {
                $setOnInsert: {
                    isPublished: true,
                    eligibleGroups: [["CS", 7]],
                    assignedInstructors: [],
                    slots: [
                        {
                            id: new mongoose.Types.ObjectId(),
                            type: "Lecture",
                            groupNumber: "1",
                            day: (["Sunday", "Monday", "Tuesday"] as const)[index]!,
                            startTime: "14:00",
                            endTime: "16:00",
                            room: "TEST-WITHDRAW",
                            maxCapacity: 100,
                            assignedCount: 0,
                        },
                    ],
                },
            },
            { upsert: true },
        );
        prepared.push(course!);
    }
    const extra = await Course.findOneAndUpdate(
        { courseCode: "WITHDRAW-QA-EXTRA" },
        {
            $setOnInsert: {
                courseName: "TEST ONLY: Extra Hours Withdrawal",
                creditHours: 3,
                courseType: "core",
                faculty: "CSEN",
                recommendedSemester: 7,
                offeringSeason: "Winter",
                prerequisites: [],
                lectureHours: 2,
                tutorialHours: 0,
                labHours: 0,
            },
        },
        { upsert: true, returnDocument: "after" },
    );
    await CourseOffering.updateOne(
        { course: extra!._id, term: term._id },
        {
            $setOnInsert: {
                isPublished: true,
                eligibleGroups: [["CS", 7]],
                assignedInstructors: [],
                slots: [
                    {
                        id: new mongoose.Types.ObjectId(),
                        type: "Lecture",
                        groupNumber: "1",
                        day: "Wednesday",
                        startTime: "14:00",
                        endTime: "16:00",
                        room: "TEST-WITHDRAW",
                        maxCapacity: 100,
                        assignedCount: 0,
                    },
                ],
            },
        },
        { upsert: true },
    );
    await mongoose.connection.transaction(async (session) => {
        if (
            await ExtraHoursRequest.exists({
                student: student._id,
                term: term._id,
                status: { $in: ["Pending", "Approved"] },
            }).session(session)
        )
            throw new Error("Resolve the active extra-hours request before changing this draft");
        const draft = await AdvisingSchedule.findOne({
            studentId: student._id,
            termId: term._id,
            status: "draft",
        }).session(session);
        const weekly = await StudentSchedule.findOne({
            studentId: student._id,
            termId: term._id,
        }).session(session);
        if (!draft || draft.bachelorProject || weekly?.status === "processed")
            throw new Error("An editable coursework draft is required");
        const selected = [...draft.mandatoryCourses, ...draft.additionalCourses];
        const existing = new Set(selected.map((c) => String(c.course)));
        const additions = prepared.filter((c) => !existing.has(String(c._id)));
        if (
            selected.reduce((sum, c) => sum + c.creditHours, 0) +
                additions.reduce((sum, c) => sum + c.creditHours, 0) >
            28
        )
            throw new Error(
                "The test additions would exceed the base allowance; existing selections were preserved",
            );
        if (
            await AcademicRecord.exists({
                student: student._id,
                course: { $in: additions.map((c) => c._id) },
                status: { $in: ["current", "completed"] },
            }).session(session)
        )
            throw new Error("A practice course is already attended");
        for (const c of additions)
            draft.additionalCourses.push({
                course: c._id,
                courseCode: c.courseCode,
                courseName: c.courseName,
                creditHours: c.creditHours,
                addedBy: student.student!.assignedAdvisorId!,
                addedAt: new Date(),
            });
        draft.lastEditedBy = student.student!.assignedAdvisorId;
        draft.version += 1;
        await draft.save({ session });
        // The old weekly draft is not a valid transfer of the changed course selection.
        if (weekly) {
            weekly.status = "draft";
            weekly.meetings = [];
            weekly.registeredCourses = [];
            weekly.requiredSessions = [];
            await weekly.save({ session });
        }
    });
    const context = await extraHoursContext(
        String(student._id),
        String(term._id),
        String(student.student.assignedAdvisorId),
    );
    const quote = quoteExtraHours(context, [String(extra!._id)]);
    console.log(
        JSON.stringify({
            studentId: student.student.studentId,
            selectedHours: context.selectedHours,
            allowance: context.allowance,
            extraCourse: extra!.courseCode,
            totalAfterRequest: quote.totalAfterRequest,
            chargeableExtraHours: quote.totalHours,
            cost: quote.totalCost,
        }),
    );
} finally {
    await mongoose.disconnect();
}
