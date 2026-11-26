import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import { calculate } from "../modules/advisors/Calculations.js";
import { majorFaculties } from "../modules/offerings/offeringEligibility.js";
if (env.NODE_ENV === "production")
    throw new Error("Bachelor scenario fixtures are development-only");
await mongoose.connect(env.MONGODB_URI);
try {
    const source = await User.findOne({ "student.studentId": "64-00005" });
    const advisor = source?.student?.assignedAdvisorId
        ? await User.findById(source.student.assignedAdvisorId)
        : await User.findOne({ role: "Advisor", isActive: true });
    if (!advisor) throw new Error("An advisor is required");
    const term =
        (await AcademicTerm.findOne({
            isActive: true,
            season: { $in: ["Winter", "Spring"] },
        })) ??
        (await AcademicTerm.findOne({ isActive: true, season: { $in: ["Winter", "Spring"] } }));
    if (!term) throw new Error("An active Winter or Spring term is required");
    const email = "bachelor-eligible@student.guc.edu.eg";
    let student = await User.findOne({ email });
    if (!student)
        student = await User.create({
            email,
            password: await hashSecret("Password123!"),
            fullName: "TEST ONLY: Bachelor Eligible Student",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: "61-72001",
                studentType: "Advising",
                major: "CS",
                majorDeclared: true,
                isTransferStudent: true,
                currentSemester: 7,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                walletBalance: 10000,
                workflow: { status: "Draft", termId: term._id },
            },
        });
    const required = await Course.find({
        recommendedSemester: { $gte: 1, $lte: 6 },
        faculty: { $in: ["Common", ...majorFaculties(student.student!.major)] },
        courseType: { $ne: "elective" },
    });
    const english = await Course.find({
        courseCode: { $in: ["AS 102", "SM 101", "CPS 402", "RPW 401"] },
    });
    if (english.length !== 4 || !required.length)
        throw new Error("Seed the curriculum and four English courses first");
    for (const course of [...required, ...english])
        await AcademicRecord.updateOne(
            { student: student._id, course: course._id, term: term._id },
            { $set: { status: "completed", grade: "B" } },
            { upsert: true },
        );
    const definitions = [
        { code: "BACH-QA-P", name: "TEST ONLY: Bachelor Project", type: "project", hours: 16 },
        { code: "BACH-QA-C1", name: "TEST ONLY: Core Course A", type: "core", hours: 3 },
        { code: "BACH-QA-C2", name: "TEST ONLY: Core Course B", type: "core", hours: 3 },
        { code: "BACH-QA-H1", name: "German 5 (TEST ONLY)", type: "huma", hours: 3 },
        { code: "BACH-QA-H2", name: "Seminar", type: "huma", hours: 3 },
    ];
    for (const [index, item] of definitions.entries()) {
        const course = await Course.findOneAndUpdate(
            { courseCode: item.code },
            {
                $setOnInsert: {
                    courseName: item.name,
                    creditHours: item.hours,
                    courseType: item.type,
                    faculty: item.type === "huma" ? "Common" : "CSEN",
                    recommendedSemester: 7,
                    offeringSeason: term.season,
                    prerequisites: [],
                    lectureHours: index ? 2 : 0,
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
                    slots: index
                        ? [
                              {
                                  id: new mongoose.Types.ObjectId(),
                                  type: "Lecture",
                                  groupNumber: "1",
                                  day: ["Sunday", "Monday", "Tuesday", "Wednesday"][index - 1],
                                  startTime: "10:00",
                                  endTime: "12:00",
                                  room: "TEST-ROOM",
                                  maxCapacity: 100,
                                  assignedCount: 0,
                              },
                          ]
                        : [],
                },
            },
            { upsert: true },
        );
    }
    await AdvisingSchedule.updateOne(
        { studentId: student._id, termId: term._id },
        {
            $setOnInsert: {
                createdBy: advisor._id,
                lastEditedBy: advisor._id,
                status: "draft",
                version: 1,
                mandatoryConfirmedAt: new Date(),
                mandatoryCourses: [],
                additionalCourses: [],
                selectedSlots: [],
            },
        },
        { upsert: true },
    );
    const result = await calculate(student._id, student.student!);
    if (!result.bachelorProjectEligibility.eligible)
        throw new Error(result.bachelorProjectEligibility.reason);
    console.log(
        JSON.stringify({
            email,
            studentId: student.student!.studentId,
            eligible: true,
            semester: student.student!.currentSemester,
            walletBalance: student.student!.walletBalance,
            advisor: advisor.fullName,
            advisorEmail: advisor.email,
            term: term.name,
            url: `http://localhost:5173/advising-students/${student.student!.studentId}/advising-schedule/courses?termId=${term._id}`,
        }),
    );
} finally {
    await mongoose.disconnect();
}
