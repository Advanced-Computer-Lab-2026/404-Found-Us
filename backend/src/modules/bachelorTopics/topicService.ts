import mongoose, { type ClientSession } from "mongoose";
import { BachelorTopic, BachelorTopicAssignment } from "./BachelorTopic.js";
import { User, type UserDocument } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { calculate } from "../advisors/Calculations.js";
import { eligibleGroupsCondition } from "../offerings/offeringEligibility.js";

export class TopicError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}
export function mayAssignTopic(viewer: UserDocument) {
    return viewer.role === "Coordinator";
}

export function mayViewStudentTopic(viewer: UserDocument, student: UserDocument) {
    return (
        mayAssignTopic(viewer) ||
        String(viewer._id) === String(student._id) ||
        (viewer.role === "Advisor" &&
            String(student.student?.assignedAdvisorId) === String(viewer._id))
    );
}

export async function selectedBachelor(
    student: UserDocument,
    termId: mongoose.Types.ObjectId,
    session?: ClientSession,
) {
    if (student.role === "Advising Student") {
        const draft = await AdvisingSchedule.findOne({ studentId: student._id, termId }).session(
            session ?? null,
        );
        return draft?.bachelorProject?.course ? String(draft.bachelorProject.course) : null;
    }
    const weekly = await StudentSchedule.findOne({
        studentId: student._id,
        termId,
        kind: "standard",
        status: "processed",
    }).session(session ?? null);
    if (!weekly) return null;
    const course = await Course.findOne({
        courseCode: { $in: weekly.registeredCourses.map((c) => c.courseCode) },
        courseType: "project",
        courseName: /bachelor/i,
    }).session(session ?? null);
    return course ? String(course._id) : null;
}

/** Release an assignment when its project is removed or replaced. Same-project
 * changes keep the topic. Past terms remain independent historical records. */
export async function releaseStudentTopic(
    studentId: mongoose.Types.ObjectId,
    termId: mongoose.Types.ObjectId,
    session: ClientSession,
    keepCourseId?: string,
) {
    const assignment = await BachelorTopicAssignment.findOne({
        student: studentId,
        term: termId,
    }).session(session);
    if (!assignment) return;
    const topic = await BachelorTopic.findById(assignment.topic).session(session);
    if (topic && String(topic.course) === keepCourseId) return;
    if (!topic || topic.assignedCount < 1)
        throw new TopicError(
            409,
            "The topic reservation is inconsistent. Review it before changing the project.",
        );
    await BachelorTopic.updateOne(
        { _id: topic._id },
        { $inc: { assignedCount: -1, __v: 1 } },
        { session },
    );
    await assignment.deleteOne({ session });
}

export async function assignTopic(viewer: UserDocument, studentId: string, topicId: string) {
    return mongoose.connection.transaction(async (session) => {
        const student = await User.findOne({
            "student.studentId": studentId,
            role: { $in: ["Normal Student", "Advising Student"] },
            isActive: true,
        }).session(session);
        if (!student?.student) throw new TopicError(404, "Student not found");
        if (!mayAssignTopic(viewer))
            throw new TopicError(403, "Only coordinators may assign bachelor topics");
        const topic = await BachelorTopic.findById(topicId).session(session);
        if (!topic?.isActive) throw new TopicError(409, "This topic is unavailable");
        const term = await AcademicTerm.findOne({ _id: topic.term, isActive: true }).session(
            session,
        );
        if (!term || (term.season !== "Winter" && term.season !== "Spring"))
            throw new TopicError(
                409,
                "Topics can only be assigned in an active Winter or Spring term",
            );
        if (
            !(await Course.exists({
                _id: topic.course,
                courseType: "project",
                courseName: /bachelor/i,
                offeringSeason: term.season,
            }).session(session))
        )
            throw new TopicError(
                409,
                "The Bachelor Project course is unavailable or does not match this term's season",
            );
        const supervisor = await User.exists({
            _id: topic.supervisor,
            role: "Advisor",
            isActive: true,
        }).session(session);
        if (!supervisor) throw new TopicError(409, "The topic supervisor is no longer available");
        const projectId = await selectedBachelor(student, topic.term, session);
        if (projectId !== String(topic.course))
            throw new TopicError(
                409,
                "Select this bachelor project first. Normal students must complete schedule approval and settlement before a topic can be assigned.",
            );
        const eligibility = await calculate(student._id, student.student);
        if (!eligibility.bachelorProjectEligibility.eligible)
            throw new TopicError(409, eligibility.bachelorProjectEligibility.reason);
        if (
            !(await CourseOffering.exists({
                course: topic.course,
                term: topic.term,
                isPublished: true,
                eligibleGroups: eligibleGroupsCondition(
                    student.student.major,
                    student.student.currentSemester,
                ),
            }).session(session))
        )
            throw new TopicError(
                409,
                "No eligible published bachelor-project offering exists for this student",
            );

        // Serialize changes even when two requests try to assign different topics.
        await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session });
        const previous = await BachelorTopicAssignment.findOne({
            student: student._id,
            term: topic.term,
        }).session(session);
        if (String(previous?.topic) === String(topic._id)) return previous;
        const reserved = await BachelorTopic.findOneAndUpdate(
            { _id: topic._id, isActive: true, $expr: { $lt: ["$assignedCount", "$capacity"] } },
            { $inc: { assignedCount: 1, __v: 1 } },
            { session, returnDocument: "after" },
        );
        if (!reserved) throw new TopicError(409, "This bachelor topic is full");
        await releaseStudentTopic(student._id, topic.term, session);
        const [assignment] = await BachelorTopicAssignment.create(
            [{ student: student._id, term: topic.term, topic: topic._id, assignedBy: viewer._id }],
            { session },
        );
        return assignment;
    });
}
