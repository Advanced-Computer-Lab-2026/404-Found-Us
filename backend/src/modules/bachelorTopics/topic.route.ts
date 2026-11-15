import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { BachelorTopic, BachelorTopicAssignment } from "./BachelorTopic.js";
import {
    assignTopic,
    mayAssignTopic,
    releaseStudentTopic,
    selectedBachelor,
    TopicError,
} from "./topicService.js";

export const topicRouter = Router();
topicRouter.use(requireAuth);
const staffRoles = ["Administrator", "Coordinator", "Advisor"];
const managedBy = ["Administrator", "Coordinator"];
const id = z.string().refine(mongoose.isValidObjectId, "A valid ID is required");
const input = z.object({
    courseId: id,
    termId: id,
    supervisorId: id,
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(2000).default(""),
    capacity: z.number().int().min(1).max(1000),
    isActive: z.boolean().default(true),
});
const populated = [
    { path: "course", select: "courseCode courseName" },
    { path: "term", select: "name isActive" },
    { path: "supervisor", select: "fullName email isActive" },
];
function staff(role: string) {
    if (!staffRoles.includes(role)) throw new TopicError(403, "Forbidden");
}
function manager(role: string) {
    if (!managedBy.includes(role))
        throw new TopicError(403, "Only administrators and coordinators manage topics");
}
function checkedId(value: unknown) {
    const parsed = id.safeParse(value);
    if (!parsed.success) throw new TopicError(400, "A valid ID is required");
    return parsed.data;
}

topicRouter.get("/options", async (req, res, next) => {
    try {
        staff(req.user!.role);
        const [courses, terms, supervisors] = await Promise.all([
            Course.find({ courseType: "project", courseName: /bachelor/i })
                .select("courseCode courseName")
                .sort({ courseCode: 1 }),
            AcademicTerm.find({ season: { $in: ["Winter", "Spring"] } })
                .select("name isActive")
                .sort({ createdAt: -1 }),
            User.find({ role: "Advisor", isActive: true })
                .select("fullName email")
                .sort({ fullName: 1 }),
        ]);
        res.json({ courses, terms, supervisors });
    } catch (error) {
        next(error);
    }
});
topicRouter.get("/", async (req, res, next) => {
    try {
        staff(req.user!.role);
        const filter: Record<string, unknown> = {};
        if (req.query.courseId) filter.course = checkedId(req.query.courseId);
        if (req.query.termId) filter.term = checkedId(req.query.termId);
        res.json(await BachelorTopic.find(filter).populate(populated).sort({ title: 1 }));
    } catch (error) {
        next(error);
    }
});
topicRouter.post("/", async (req, res, next) => {
    try {
        manager(req.user!.role);
        const parsed = input.safeParse(req.body);
        if (!parsed.success)
            throw new TopicError(400, parsed.error.issues.map((i) => i.message).join(". "));
        const d = parsed.data;
        const term = await AcademicTerm.findOne({
            _id: d.termId,
            season: { $in: ["Winter", "Spring"] },
        });
        if (!term || (term.season !== "Winter" && term.season !== "Spring"))
            throw new TopicError(400, "Choose a Winter or Spring term");
        if (
            !(await Course.exists({
                _id: d.courseId,
                courseType: "project",
                courseName: /bachelor/i,
                offeringSeason: term.season,
            }))
        )
            throw new TopicError(
                400,
                "Choose a Bachelor Project course matching the academic term's season",
            );
        if (!(await User.exists({ _id: d.supervisorId, role: "Advisor", isActive: true })))
            throw new TopicError(400, "Choose an active advisor to supervise the topic");
        const topic = await BachelorTopic.create({
            course: d.courseId,
            term: d.termId,
            supervisor: d.supervisorId,
            title: d.title,
            description: d.description,
            capacity: d.capacity,
            isActive: d.isActive,
        });
        res.status(201).json(await topic.populate(populated));
    } catch (error) {
        next(error);
    }
});
topicRouter.put("/:id", async (req, res, next) => {
    try {
        manager(req.user!.role);
        const topicId = checkedId(req.params.id);
        const parsed = input.omit({ courseId: true, termId: true }).safeParse(req.body);
        if (!parsed.success)
            throw new TopicError(400, parsed.error.issues.map((i) => i.message).join(". "));
        const d = parsed.data;
        if (!(await User.exists({ _id: d.supervisorId, role: "Advisor", isActive: true })))
            throw new TopicError(400, "Choose an active advisor");
        const result = await BachelorTopic.findOneAndUpdate(
            { _id: topicId, assignedCount: { $lte: d.capacity } },
            {
                $set: {
                    title: d.title,
                    description: d.description,
                    supervisor: d.supervisorId,
                    capacity: d.capacity,
                    isActive: d.isActive,
                },
                $inc: { __v: 1 },
            },
            { returnDocument: "after", runValidators: true },
        ).populate(populated);
        if (!result)
            throw new TopicError(
                409,
                "Topic not found, or capacity is below the number of assigned students",
            );
        res.json(result);
    } catch (error) {
        next(error);
    }
});

topicRouter.get("/students/:studentId", async (req, res, next) => {
    try {
        const viewer = req.user!;
        const student = await User.findOne({
            "student.studentId": String(req.params.studentId),
            role: { $in: ["Normal Student", "Advising Student"] },
        });
        if (!student?.student) throw new TopicError(404, "Student not found");
        const term = req.query.termId
            ? await AcademicTerm.findById(checkedId(req.query.termId))
            : await AcademicTerm.findOne({ isActive: true });
        if (!term) throw new TopicError(404, "Academic term not found");
        const assignment = await BachelorTopicAssignment.findOne({
            student: student._id,
            term: term._id,
        }).populate({ path: "topic", populate: populated });
        const own = String(viewer._id) === String(student._id);
        if (!own && !mayAssignTopic(viewer, student)) {
            const assigned = assignment ? await BachelorTopic.findById(assignment.topic) : null;
            if (!assigned || String(assigned.supervisor) !== String(viewer._id))
                throw new TopicError(403, "Forbidden");
        }
        const projectCourseId = await selectedBachelor(student, term._id);
        const canAssign = mayAssignTopic(viewer, student) && term.isActive && student.isActive;
        const topics =
            canAssign && projectCourseId
                ? await BachelorTopic.find({
                      course: projectCourseId,
                      term: term._id,
                      isActive: true,
                  })
                      .populate(populated)
                      .sort({ title: 1 })
                : [];
        res.json({ assignment, topics, projectCourseId, termId: term._id, canAssign });
    } catch (error) {
        next(error);
    }
});
topicRouter.put("/students/:studentId/assignment", async (req, res, next) => {
    try {
        const assignment = await assignTopic(
            req.user!,
            String(req.params.studentId),
            checkedId(req.body?.topicId),
        );
        res.json({ assignment });
    } catch (error) {
        next(error);
    }
});
topicRouter.delete("/students/:studentId/assignment", async (req, res, next) => {
    try {
        const termId = new mongoose.Types.ObjectId(checkedId(req.query.termId));
        await mongoose.connection.transaction(async (session) => {
            const student = await User.findOne({
                "student.studentId": String(req.params.studentId),
            }).session(session);
            if (!student) throw new TopicError(404, "Student not found");
            if (!mayAssignTopic(req.user!, student)) throw new TopicError(403, "Forbidden");
            if (!(await AcademicTerm.exists({ _id: termId, isActive: true }).session(session)))
                throw new TopicError(409, "Only active-term topic assignments can change");
            await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session });
            await releaseStudentTopic(student._id, termId, session);
        });
        res.json({ message: "Topic assignment removed; the place is available again" });
    } catch (error) {
        next(error);
    }
});
topicRouter.get("/:id/students", async (req, res, next) => {
    try {
        staff(req.user!.role);
        const topic = await BachelorTopic.findById(checkedId(req.params.id));
        if (!topic) throw new TopicError(404, "Topic not found");
        if (
            !managedBy.includes(req.user!.role) &&
            String(topic.supervisor) !== String(req.user!._id)
        )
            throw new TopicError(
                403,
                "Only the topic supervisor or management may view its students",
            );
        res.json(
            await BachelorTopicAssignment.find({ topic: topic._id }).populate(
                "student",
                "fullName email student.studentId",
            ),
        );
    } catch (error) {
        next(error);
    }
});
topicRouter.use(
    (
        error: unknown,
        _req: import("express").Request,
        res: import("express").Response,
        next: import("express").NextFunction,
    ) => {
        if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000)
            return void res
                .status(409)
                .json({ error: "A matching topic or student assignment already exists" });
        next(error);
    },
);
