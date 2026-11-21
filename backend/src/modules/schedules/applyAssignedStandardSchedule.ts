import { AcademicTerm } from "../terms/AcademicTerm.js";
import type { UserDocument } from "../users/User.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import type { IScheduleMeeting, StudentScheduleDocument } from "./StudentSchedule.js";

export async function applyAssignedStandardSchedule(
    schedule: StudentScheduleDocument,
    student: UserDocument,
    term: InstanceType<typeof AcademicTerm>,
): Promise<void> {
    if (
        student.role !== "Normal Student" ||
        schedule.kind !== "standard" ||
        !student.student?.assignedScheduleId
    ) {
        if (student.role === "Normal Student" && schedule.kind === "standard") {
            schedule.set("meetings", []);
            schedule.set("registeredCourses", []);
        }
        return;
    }

    const template = await StandardSchedule.findOne({
        _id: student.student.assignedScheduleId,
        term: term._id,
        major: student.student.major,
        semester: student.student.currentSemester,
        isPublished: true,
    }).populate({
        path: "allocatedSlots.offeringId",
        populate: [
            { path: "course", select: "courseCode courseName creditHours" },
            { path: "assignedInstructors", select: "fullName" },
        ],
    });

    if (!template) {
        throw new Error(
            "No published standard schedule matches the student's assignment and active term",
        );
    }

    const meetings: IScheduleMeeting[] = [];
    const courses = new Map<
        string,
        { courseCode: string; courseName: string; creditHours: number }
    >();

    for (const allocation of template.allocatedSlots) {
        const offering = allocation.offeringId as unknown as {
            _id: unknown;
            course: {
                courseCode: string;
                courseName: string;
                creditHours: number;
            } | null;
            assignedInstructors: { fullName: string }[];
            slots: {
                id: unknown;
                type: "Lecture" | "Tutorial" | "Lab";
                groupNumber: string;
                lectureGroupNumber?: number;
                tutorialNumber?: number;
                day: IScheduleMeeting["day"];
                startTime: string;
                endTime: string;
                room: string;
            }[];
        } | null;

        if (!offering?.course) {
            throw new Error("An allocated slot references a missing course offering");
        }

        const slot = offering.slots.find(
            (candidate) => String(candidate.id) === String(allocation.slotId),
        );

        if (!slot) {
            throw new Error("An allocated slot no longer exists in its course offering");
        }

        const course = offering.course;
        courses.set(course.courseCode, {
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        });

        const groupNumber = Number(slot.groupNumber);
        if (!Number.isFinite(groupNumber) || groupNumber < 1) {
            throw new Error(`Invalid group number for ${course.courseCode}`);
        }

        meetings.push({
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: slot.type.toLowerCase() as IScheduleMeeting["sessionType"],
            groupNumber,
            lectureGroupNumber: slot.lectureGroupNumber ?? groupNumber,
            ...(slot.tutorialNumber ? { tutorialNumber: slot.tutorialNumber } : {}),
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
            instructor: offering.assignedInstructors[0]?.fullName,
        });
    }

    schedule.set("meetings", meetings);
    schedule.set("registeredCourses", [...courses.values()]);
}
