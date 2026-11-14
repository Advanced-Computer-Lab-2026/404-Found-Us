import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { StandardSchedule } from "../modules/scheduleTemplates/ScheduleTemplate.js";
import { normalBachelorQuote } from "../modules/scheduleTemplates/normalBachelor.js";
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");
await mongoose.connect(env.MONGODB_URI);
try {
    const term =
        (await AcademicTerm.findOne({
            isActive: true,
            isCurrent: true,
            season: { $in: ["Winter", "Spring"] },
        })) ??
        (await AcademicTerm.findOne({ isActive: true, season: { $in: ["Winter", "Spring"] } }));
    if (!term) throw new Error("An active Winter/Spring term is required");
    const email = "normal-bachelor@student.guc.edu.eg";
    let student = await User.findOne({ email });
    if (!student)
        student = await User.create({
            email,
            password: await hashSecret("Password123!"),
            fullName: "TEST ONLY: Normal Bachelor Student",
            role: "Normal Student",
            isActive: true,
            student: {
                studentId: "60-72002",
                studentType: "Normal",
                major: "CS",
                majorDeclared: true,
                currentSemester: 8,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                walletBalance: 10000,
                workflow: { status: "Schedule Assigned" },
            },
        });
    const required = await Course.find({
        recommendedSemester: { $gte: 1, $lte: 6 },
        faculty: { $in: ["Common", "CSEN"] },
        courseType: { $ne: "elective" },
    });
    const english = await Course.find({
        courseCode: { $in: ["AS 102", "SM 101", "CPS 402", "RPW 401"] },
    });
    if (!required.length || english.length !== 4)
        throw new Error("The curriculum and English courses must be seeded first");
    for (const c of [...required, ...english])
        await AcademicRecord.updateOne(
            { student: student._id, course: c._id, term: term._id },
            { $setOnInsert: { status: "completed", grade: "B" } },
            { upsert: true },
        );
    const definitions = [
        { code: "NB-QA-P", name: "TEST ONLY: Normal Bachelor Project", type: "project", hours: 16 },
        { code: "NB-QA-C", name: "TEST ONLY: Bachelor Core Course", type: "core", hours: 3 },
        { code: "NB-QA-H", name: "German 5 (NORMAL TEST ONLY)", type: "huma", hours: 3 },
    ] as const;
    const offerings: InstanceType<typeof CourseOffering>[] = [];
    for (const [i, d] of definitions.entries()) {
        const course = await Course.findOneAndUpdate(
            { courseCode: d.code },
            {
                $setOnInsert: {
                    courseName: d.name,
                    creditHours: d.hours,
                    courseType: d.type,
                    faculty: d.type === "huma" ? "Common" : "CSEN",
                    recommendedSemester: 8,
                    offeringSeason: term.season,
                    lectureHours: 2,
                    tutorialHours: 0,
                    labHours: 0,
                    prerequisites: [],
                },
            },
            { upsert: true, returnDocument: "after" },
        );
        const offering = await CourseOffering.findOneAndUpdate(
            { course: course!._id, term: term._id },
            {
                $setOnInsert: {
                    isPublished: true,
                    eligibleGroups: [["CS", 8]],
                    assignedInstructors: [],
                    slots: [
                        {
                            id: new mongoose.Types.ObjectId(),
                            type: "Lecture",
                            groupNumber: "1",
                            day: (["Sunday", "Monday", "Tuesday"] as const)[i]!,
                            startTime: "10:00",
                            endTime: "12:00",
                            room: "TEST-NB",
                            maxCapacity: 100,
                            assignedCount: 0,
                        },
                    ],
                },
            },
            { upsert: true, returnDocument: "after" },
        );
        offerings.push(offering!);
    }
    const options = [];
    for (const [group, indices] of [
        ["TEST-NB-PROJECT-ONLY", [0]],
        ["TEST-NB-WITH-COURSES", [0, 1, 2]],
    ] as const) {
        const template = await StandardSchedule.findOneAndUpdate(
            { term: term._id, major: "CS", semester: 8, studyGroup: group },
            {
                $setOnInsert: {
                    isPublished: true,
                    allocatedSlots: indices.map((i) => ({
                        offeringId: offerings[i]!._id,
                        slotId: offerings[i]!.slots[0]!.id,
                    })),
                },
            },
            { upsert: true, returnDocument: "after" },
        );
        const quote = await normalBachelorQuote(student, String(template!._id));
        options.push({ group, totalHours: quote.totalAfterRequest, charge: quote.totalCost });
    }
    console.log(
        JSON.stringify({
            email,
            studentId: student.student!.studentId,
            role: student.role,
            eligible: true,
            semester: 8,
            term: term.name,
            options,
            url: "http://localhost:5173/students/60-72002",
        }),
    );
} finally {
    await mongoose.disconnect();
}
