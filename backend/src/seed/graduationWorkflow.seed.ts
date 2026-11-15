import { connectDB, disconnectDB } from "../config/db.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { User } from "../modules/users/User.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { graduationPlanningSlots } from "../modules/graduationPlans/graduationPlanner.js";

const DEMO_STUDENT_ID = "61-09310";
const EXIT_EXAM_COURSE = "DMET 703";

async function main(): Promise<void> {
    await connectDB();

    try {
        const active = await AcademicTerm.findOne({ isActive: true });
        if (!active?.academicYear) {
            throw new Error(
                "Configure an active academic term before preparing the graduation demo.",
            );
        }

        const student = await User.findOne({
            role: "Advising Student",
            "student.studentId": DEMO_STUDENT_ID,
        });
        if (!student?.student) throw new Error(`Demo student ${DEMO_STUDENT_ID} was not found.`);
        if (!student.student.assignedAdvisorId) {
            throw new Error(
                `Assign ${DEMO_STUDENT_ID} to an Advisor before preparing the graduation demo.`,
            );
        }

        const failedCourse = await Course.findOne({ courseCode: EXIT_EXAM_COURSE });
        if (!failedCourse) throw new Error(`${EXIT_EXAM_COURSE} is missing from the catalogue.`);

        const outstandingFailures = await AcademicRecord.find({
            student: student._id,
            status: "failed",
        }).populate<{ course: { courseCode: string } | null }>("course", "courseCode");
        const completedCodes = new Set(
            (
                await AcademicRecord.find({
                    student: student._id,
                    status: { $in: ["completed", "current"] },
                }).populate<{ course: { courseCode: string } | null }>("course", "courseCode")
            )
                .map((record) => record.course?.courseCode)
                .filter((code): code is string => Boolean(code)),
        );
        const remaining = outstandingFailures
            .map((record) => record.course?.courseCode)
            .filter(
                (code): code is string => typeof code === "string" && !completedCodes.has(code),
            );
        if (remaining.length !== 1 || remaining[0] !== EXIT_EXAM_COURSE) {
            throw new Error(
                `${DEMO_STUDENT_ID} must have exactly one outstanding failed course (${EXIT_EXAM_COURSE}); found ${remaining.join(", ") || "none"}.`,
            );
        }

        const courses = await Course.find();
        const slots = graduationPlanningSlots(active.academicYear);
        for (const slot of slots) {
            const term = await AcademicTerm.findOneAndUpdate(
                { season: slot.season, academicYear: slot.academicYear },
                {
                    name: `${slot.season} ${slot.academicYear.split("/")[0]}`,
                    season: slot.season,
                    academicYear: slot.academicYear,
                    isActive: false,
                },
                { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
            );

            const offeredCourses = courses.filter(
                (course) =>
                    course.courseCode !== EXIT_EXAM_COURSE &&
                    (slot.season === "Summer" || course.offeringSeason === slot.season),
            );
            for (const course of offeredCourses) {
                await CourseOffering.findOneAndUpdate(
                    { course: course._id, term: term._id },
                    {
                        course: course._id,
                        term: term._id,
                        assignedInstructors: [],
                        eligibleGroups: [],
                        isPublished: true,
                        slots: [],
                    },
                    { upsert: true, setDefaultsOnInsert: true },
                );
            }

            // Preserve the record for audit/demo reuse, but make sure it is
            // not a published option in this graduation window.
            await CourseOffering.updateMany(
                { course: failedCourse._id, term: term._id },
                { $set: { isPublished: false } },
            );
        }

        console.log(
            `Prepared ${DEMO_STUDENT_ID}: ${EXIT_EXAM_COURSE} is unavailable in the three planning terms derived from ${active.academicYear}.`,
        );
    } finally {
        await disconnectDB();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
