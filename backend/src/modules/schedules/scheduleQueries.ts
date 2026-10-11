import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { isStudentRole, type UserDocument } from "../users/User.js";
import { hiddenScheduleMessage, studentCanViewSchedule } from "./scheduleAccess.js";
import {
    StudentSchedule,
    type IScheduleMeeting,
    type StudentScheduleDocument,
} from "./StudentSchedule.js";

export type ScheduleLookup =
    | { ok: true; term: AcademicTermDocument; schedule: StudentScheduleDocument }
    | { ok: false; status: number; error: string };

/**
 * The current-term schedule the signed-in student is allowed to see. Applies the
 * same Req 31 visibility rules as GET /schedules/me, so an incomplete advising
 * draft stays hidden from the student here too.
 */
export async function loadOwnVisibleSchedule(viewer: UserDocument): Promise<ScheduleLookup> {
    if (!isStudentRole(viewer.role) || !viewer.student) {
        return { ok: false, status: 403, error: "Only students can view their own courses" };
    }

    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) {
        return { ok: false, status: 404, error: "No current academic term is configured" };
    }

    const schedule = await StudentSchedule.findOne({
        studentId: viewer._id,
        termId: term._id,
    });

    if (!schedule || !studentCanViewSchedule(viewer.role, schedule)) {
        return { ok: false, status: 404, error: hiddenScheduleMessage(viewer.role) };
    }

    if (
        viewer.role === "Normal Student" &&
        schedule.kind === "standard" &&
        viewer.student.assignedScheduleId
    ) {
        const template = await StandardSchedule.findOne({
            _id: viewer.student.assignedScheduleId,
            term: term._id,
            major: viewer.student.major,
            semester: viewer.student.currentSemester,
            isPublished: true,
        }).populate({
            path: "allocatedSlots.offeringId",
            populate: [
                { path: "course", select: "courseCode courseName creditHours" },
                { path: "assignedInstructors", select: "fullName" },
            ],
        });

        if (template) {
            const meetings: IScheduleMeeting[] = [];
            const courses = new Map<
                string,
                { courseCode: string; courseName: string; creditHours: number }
            >();

            for (const allocation of template.allocatedSlots) {
                const offering = allocation.offeringId as unknown as {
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
                        day: IScheduleMeeting["day"];
                        startTime: string;
                        endTime: string;
                        room: string;
                    }[];
                } | null;

                if (!offering?.course) continue;
                const slot = offering.slots.find(
                    (candidate) => String(candidate.id) === String(allocation.slotId),
                );
                if (!slot) continue;

                const course = offering.course;
                courses.set(course.courseCode, {
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                });

                const groupNumber = Number(slot.groupNumber);
                meetings.push({
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    sessionType: slot.type.toLowerCase() as IScheduleMeeting["sessionType"],
                    groupNumber: Number.isFinite(groupNumber) && groupNumber >= 1 ? groupNumber : 1,
                    day: slot.day,
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                    location: slot.room,
                    instructor: offering.assignedInstructors?.[0]?.fullName,
                });
            }

            schedule.set("studyGroup", template.studyGroup);
            schedule.set("meetings", meetings);
            schedule.set("registeredCourses", [...courses.values()]);
            schedule.set("requiredSessions", []);
        }
    }

    return { ok: true, term, schedule };
}
