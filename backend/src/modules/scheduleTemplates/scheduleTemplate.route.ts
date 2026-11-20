import { releaseStudentTopic } from "../bachelorTopics/topicService.js";
import { Router, type Response } from "express";
import mongoose from "mongoose";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireCoordinator } from "../../middleware/requireCoordinator.js";
import {
    StandardScheduleSchema,
    UpdateStandardScheduleSchema,
    PublishStandardScheduleSchema,
    AssignStudentToGroupSchema,
    ScheduleIdParamSchema,
} from "./scheduleTemplate.schema.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { Course } from "../courses/Course.js";
import { User } from "../users/User.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { REQUIRED_CREDIT_HOURS_BY_SEMESTER } from "./semesterCreditRequirements.js";
import { normalBachelorQuote, requestNormalBachelor } from "./normalBachelor.js";
import { notifyCoordinators } from "../notifications/notify.js";
import { calculate } from "../advisors/Calculations.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";
import { adjustAssignedSeatCounts } from "./templateSeats.js";
import type { IAllocatedSlot } from "./ScheduleTemplate.js";

const router = Router();

router.use(requireAuth);
router.use(requireCoordinator);

router.get("/bachelor-options/:studentId", async (req, res, next) => {
    try {
        const student = await User.findOne({
            "student.studentId": String(req.params.studentId),
            role: "Normal Student",
        });
        if (!student?.student) {
            res.status(404).json({ error: "Normal student not found" });
            return;
        }
        const eligibility = await calculate(student._id, student.student);
        const term =
            await AcademicTerm.findOne({ isActive: true });
        const projects = await Course.find({
            courseType: "project",
            courseName: /bachelor/i,
        }).select("_id");
        const offerings = await CourseOffering.find({
            term: term?._id,
            course: { $in: projects.map((c) => c._id) },
            isPublished: true,
        }).select("_id");
        const templates = term
            ? await StandardSchedule.find({
                  term: term._id,
                  major: student.student.major,
                  semester: student.student.currentSemester,
                  isPublished: true,
                  "allocatedSlots.offeringId": { $in: offerings.map((o) => o._id) },
              })
            : [];
        const options = await Promise.all(
            templates.map(async (template) => {
                try {
                    const quote = await normalBachelorQuote(student, String(template._id));
                    return {
                        id: String(template._id),
                        label: template.studyGroup,
                        project: quote.project.courseName,
                        accompanying: quote.accompanying.map((c) => c.courseName),
                        totalHours: quote.totalAfterRequest,
                        totalCost: quote.totalCost,
                        reason: null,
                    };
                } catch (error) {
                    return {
                        id: String(template._id),
                        label: template.studyGroup,
                        reason: error instanceof Error ? error.message : "Template unavailable",
                    };
                }
            }),
        );
        const request = term
            ? await ExtraHoursRequest.findOne({
                  student: student._id,
                  term: term._id,
                  status: { $in: ["Pending", "Approved"] },
              })
                  .select("status settlementStatus activatedAt")
                  .sort({ createdAt: -1 })
            : null;
        res.json({
            eligibility: eligibility.bachelorProjectEligibility,
            term: term?.name ?? null,
            options,
            request,
        });
    } catch (error) {
        next(error);
    }
});

// Helpers

const timeToMinutes = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return Number(h) * 60 + Number(m);
};

class DomainError extends Error {
    status: number;
    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}

async function validateTemplateConflicts(
    slotsData: { offeringId: string; slotId: string }[],
    termId?: string,
) {
    const seen = new Set<string>();
    const slotDetails: {
        offeringId: string;
        type: string;
        day: string;
        start: number;
        end: number;
        label: string;
    }[] = [];

    // Track, per offering, the set of component types that exist on the offering
    // and the set of component types the Coordinator has actually selected.
    const offeredTypes = new Map<string, Set<string>>();
    const selectedTypes = new Map<string, Set<string>>();
    const offeringLabels = new Map<string, string>(); // for error messages

    for (const item of slotsData) {
        const offering = await CourseOffering.findById(item.offeringId);
        if (!offering) {
            throw new DomainError(`Offering ${item.offeringId} not found`, 404);
        }

        if (termId && offering.term.toString() !== termId) {
            throw new DomainError(
                `Offering ${offering._id} does not belong to the selected academic term`,
                400,
            );
        }

        const slot = offering.slots.find((s) => s.id.toString() === item.slotId);
        if (!slot) {
            throw new DomainError(
                `Slot ${item.slotId} not found in offering ${item.offeringId}`,
                400,
            );
        }

        // Guard against the same slot appearing twice.
        const key = `${item.offeringId}:${item.slotId}`;
        if (seen.has(key)) {
            throw new DomainError(
                `Slot ${item.slotId} of offering ${item.offeringId} is allocated more than once`,
                400,
            );
        }
        seen.add(key);

        // Record which component types the offering offers, and which we picked.
        const offeringKey = item.offeringId;
        if (!offeredTypes.has(offeringKey)) {
            offeredTypes.set(offeringKey, new Set(offering.slots.map((s) => s.type)));
            selectedTypes.set(offeringKey, new Set());
            offeringLabels.set(offeringKey, offering.course?.toString() ?? offeringKey);
        }
        selectedTypes.get(offeringKey)!.add(slot.type);

        slotDetails.push({
            offeringId: item.offeringId,
            type: slot.type,
            day: slot.day,
            start: timeToMinutes(slot.startTime),
            end: timeToMinutes(slot.endTime),
            label: `${slot.day} ${slot.startTime}-${slot.endTime}`,
        });
    }

    // 4. Component completeness per offering.
    for (const [offeringId, offered] of offeredTypes) {
        const selected = selectedTypes.get(offeringId)!;
        const missing = [...offered].filter((t) => !selected.has(t));
        if (missing.length > 0) {
            throw new DomainError(
                `Offering ${offeringLabels.get(offeringId)} is missing required component(s): ${missing.join(", ")}`,
                400,
            );
        }
    }

    // 5. Pairwise overlap check.
    for (let i = 0; i < slotDetails.length; i++) {
        for (let j = i + 1; j < slotDetails.length; j++) {
            const a = slotDetails[i]!;
            const b = slotDetails[j]!;
            if (a.day === b.day && a.start < b.end && a.end > b.start) {
                throw new DomainError(
                    `Timetable conflict: ${a.label} overlaps with ${b.label}`,
                    400,
                );
            }
        }
    }
}

async function validateTemplateCreditHours(
    semester: number,
    slotsData: {
        offeringId: string | mongoose.Types.ObjectId;
        slotId: string | mongoose.Types.ObjectId;
    }[],
) {
    const offeringIds = [...new Set(slotsData.map((slot) => String(slot.offeringId)))];
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
        .select("course")
        .lean();

    if (offerings.length !== offeringIds.length) {
        throw new DomainError("Unable to verify credit hours because an offering no longer exists");
    }

    const courseIds = [...new Set(offerings.map((offering) => String(offering.course)))];
    const courses = await Course.find({ _id: { $in: courseIds } })
        .select("creditHours courseCode courseName courseType")
        .lean();

    if (courses.length !== courseIds.length) {
        throw new DomainError("Unable to verify credit hours because a course no longer exists");
    }

    const totalCreditHours = courses.reduce((total, course) => total + course.creditHours, 0);
    const projects = courses.filter(
        (c) => c.courseType === "project" && /bachelor/i.test(c.courseName),
    );
    if (projects.length) {
        if (projects.length !== 1)
            throw new DomainError("A bachelor template must contain exactly one bachelor project");
        try {
            validateBachelorCourses(
                courses.filter((c) => String(c._id) !== String(projects[0]!._id)),
                projects[0]!.creditHours,
            );
        } catch (error) {
            throw new DomainError((error as Error).message);
        }
        return;
    }
    const requiredCreditHours = REQUIRED_CREDIT_HOURS_BY_SEMESTER[semester];

    if (requiredCreditHours === undefined) {
        throw new DomainError(`Required credit hours are not configured for semester ${semester}`);
    }

    if (totalCreditHours < requiredCreditHours) {
        throw new DomainError(
            `We can't publish a schedule template with credit hours less than required: ` +
                `this template has ${totalCreditHours} credit hours, but semester ${semester} requires ${requiredCreditHours}.`,
        );
    }
}

function handleError(error: unknown, res: Response) {
    if (error instanceof DomainError) {
        return res.status(error.status).json({ error: error.message });
    }
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
        return res.status(409).json({
            error: "A template with this term, major, semester and study group already exists",
        });
    }
    if (error instanceof mongoose.Error.ValidationError) {
        return res.status(400).json({ error: error.message });
    }
    throw error;
}

// List templates
router.get("/", async (req, res, next) => {
    try {
        const { term, major, semester, studyGroup } = req.query;
        const filter: Record<string, unknown> = {};
        if (term) filter.term = term;
        if (major) filter.major = major;
        if (semester) filter.semester = Number(semester);
        if (studyGroup) filter.studyGroup = studyGroup;

        const templates = await StandardSchedule.find(filter)
            .populate("term")
            .sort({ major: 1, semester: 1, studyGroup: 1 });
        res.json(templates);
    } catch (error) {
        next(error);
    }
});

// Req 28: Create standard schedule template
router.post("/", validate({ body: StandardScheduleSchema }), async (req, res, next) => {
    try {
        await validateTemplateConflicts(req.body.allocatedSlots, req.body.term);

        const template = await StandardSchedule.create(req.body);
        res.status(201).json(await template.populate("term"));
    } catch (error) {
        try {
            handleError(error, res);
        } catch (rethrown) {
            next(rethrown);
        }
    }
});

// Req 29: Update standard schedule template (slots only)
router.put(
    "/:id",
    validate({ params: ScheduleIdParamSchema, body: UpdateStandardScheduleSchema }),
    async (req, res, next) => {
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const template = await StandardSchedule.findById(req.params.id).session(session);
                if (!template) {
                    throw new DomainError("Schedule template not found", 404);
                }

                await validateTemplateConflicts(
                    req.body.allocatedSlots,
                    template.term.toString(),
                );
                if (template.isPublished) {
                    await validateTemplateCreditHours(template.semester, req.body.allocatedSlots);
                }

                const assignedStudentCount = await User.countDocuments({
                    "student.assignedScheduleId": template._id,
                }).session(session);
                const currentKeys = new Set(
                    template.allocatedSlots.map(
                        (allocation) =>
                            `${allocation.offeringId.toString()}:${allocation.slotId.toString()}`,
                    ),
                );
                const nextAllocations: IAllocatedSlot[] = req.body.allocatedSlots.map(
                    (allocation: { offeringId: string; slotId: string }) => ({
                        offeringId: new mongoose.Types.ObjectId(allocation.offeringId),
                        slotId: new mongoose.Types.ObjectId(allocation.slotId),
                    }),
                );
                const nextKeys = new Set(
                    nextAllocations.map(
                        (allocation) =>
                            `${allocation.offeringId.toString()}:${allocation.slotId.toString()}`,
                    ),
                );

                await adjustAssignedSeatCounts(
                    template.allocatedSlots.filter(
                        (allocation) =>
                            !nextKeys.has(
                                `${allocation.offeringId.toString()}:${allocation.slotId.toString()}`,
                            ),
                    ),
                    -assignedStudentCount,
                    session,
                );
                await adjustAssignedSeatCounts(
                    nextAllocations.filter(
                        (allocation) =>
                            !currentKeys.has(
                                `${allocation.offeringId.toString()}:${allocation.slotId.toString()}`,
                            ),
                    ),
                    assignedStudentCount,
                    session,
                );

                template.allocatedSlots = nextAllocations;
                await template.save({ session });
            });

            res.json(await StandardSchedule.findById(req.params.id).populate("term"));
        } catch (error) {
            try {
                handleError(error, res);
            } catch (rethrown) {
                next(rethrown);
            }
        } finally {
            await session.endSession();
        }
    },
);

router.patch(
    "/:id/publish",
    validate({
        params: ScheduleIdParamSchema,
        body: PublishStandardScheduleSchema,
    }),
    async (req, res, next) => {
        try {
            if (req.body.isPublished) {
                const template = await StandardSchedule.findById(req.params.id);
                if (!template) {
                    return res.status(404).json({ error: "Schedule template not found" });
                }

                await validateTemplateCreditHours(template.semester, template.allocatedSlots);
                template.isPublished = true;
                await template.save();
                res.json(await template.populate("term"));
                return;
            }

            const session = await mongoose.startSession();
            try {
                let templateFound = true;
                await session.withTransaction(async () => {
                    const template = await StandardSchedule.findById(req.params.id).session(
                        session,
                    );
                    if (!template) {
                        templateFound = false;
                        return;
                    }

                    const assignedStudentCount = await User.countDocuments({
                        "student.assignedScheduleId": template._id,
                    }).session(session);
                    await adjustAssignedSeatCounts(
                        template.allocatedSlots,
                        -assignedStudentCount,
                        session,
                    );

                    template.isPublished = false;
                    await template.save({ session });
                    const assignedStudents = await User.find({"student.assignedScheduleId":template._id}).select("_id").session(session);
                    for (const student of assignedStudents) await releaseStudentTopic(student._id,template.term,session);
                    await User.updateMany(
                        { "student.assignedScheduleId": template._id },
                        { $set: { "student.assignedScheduleId": null } },
                        { session },
                    );
                });

                if (!templateFound) {
                    return res.status(404).json({ error: "Schedule template not found" });
                }

                const template = await StandardSchedule.findById(req.params.id).populate("term");
                res.json(template);
            } finally {
                await session.endSession();
            }
        } catch (error) {
            try {
                handleError(error, res);
            } catch (rethrown) {
                next(rethrown);
            }
        }
    },
);

// Req 30: Assign or reassign a normal student to a standard schedule template
router.patch(
    "/assign",
    validate({ body: AssignStudentToGroupSchema }),
    async (req, res, next) => {
        const session = await mongoose.startSession();
        try {
            const { studentId, scheduleId } = req.body;

            const selectedTemplate = await StandardSchedule.findById(scheduleId);
            const selectedStudent = await User.findOne({ "student.studentId": studentId });
            if (selectedTemplate && selectedStudent?.role === "Normal Student") {
                const offerings = await CourseOffering.find({
                    _id: { $in: selectedTemplate.allocatedSlots.map((slot) => slot.offeringId) },
                }).select("course");
                if (await Course.exists({
                    _id: { $in: offerings.map((offering) => offering.course) },
                    courseType: "project",
                    courseName: /bachelor/i,
                })) {
                    const result = await requestNormalBachelor(selectedStudent, String(selectedTemplate._id), req.user!._id);
                    // Req 120: a request that needs a Coordinator's decision was created.
                    if ("request" in result && result.request) {
                        await notifyCoordinators({
                            type: "REQUEST",
                            title: "Extra-hours request",
                            body: `${req.user!.fullName} requested ${result.request.totalHours} extra hours of bachelor accompanying courses for ${selectedStudent.fullName} (${selectedStudent.student?.studentId ?? "unknown"}). It is waiting for a decision.`,
                            link: { kind: "extra-hours-request", id: result.request._id.toString() },
                            event: `extra-hours-request:${result.request._id.toString()}`,
                        });
                    }
                    res.json(result);
                    return;
                }
            }

            let assignedStudentName = studentId;
            let studyGroup = "";

            await session.withTransaction(async () => {
                const template = await StandardSchedule.findById(scheduleId).session(session);
                if (!template) {
                    throw new DomainError("Schedule template not found", 404);
                }
                if (!template.isPublished) {
                    throw new DomainError(
                        "Only published schedule templates can be assigned to students",
                    );
                }

                const user = await User.findOne({ "student.studentId": studentId }).session(session);
                if (!user) {
                    throw new DomainError(`No student found with ID ${studentId}`, 404);
                }
                if (user.role !== "Normal Student" || !user.student) {
                    throw new DomainError(
                        "Only Normal Students can be assigned to standard schedule templates",
                    );
                }
                if (
                    user.student.major !== template.major ||
                    user.student.currentSemester !== template.semester
                ) {
                    throw new DomainError(
                        `Student is ${user.student.major} semester ${user.student.currentSemester}, but this template is ${template.major} semester ${template.semester}`,
                    );
                }

                if (await ExtraHoursRequest.exists({
                    student: user._id,
                    term: template.term,
                    normalScheduleTemplate: { $exists: true },
                    status: { $in: ["Pending", "Approved"] },
                }).session(session)) {
                    throw new DomainError("Resolve the existing bachelor extra-hours request before reassigning this standard schedule", 409);
                }

                const previousTemplateId = user.student.assignedScheduleId;
                if (!previousTemplateId?.equals(template._id)) {
                    if (previousTemplateId) {
                        const previousTemplate = await StandardSchedule.findById(
                            previousTemplateId,
                        ).session(session);
                        if (!previousTemplate) {
                            throw new DomainError(
                                "The student's current schedule template no longer exists",
                                409,
                            );
                        }
                        await adjustAssignedSeatCounts(
                            previousTemplate.allocatedSlots,
                            -1,
                            session,
                        );
                    }

                    await adjustAssignedSeatCounts(template.allocatedSlots, 1, session);
                }

                await releaseStudentTopic(user._id, template.term, session);
                user.student.assignedScheduleId = template._id;
                user.student.workflow.status = "Schedule Assigned";
                user.student.workflow.termId = template.term;
                user.student.workflow.updatedAt = new Date();
                await user.save({ session });

                await StudentSchedule.findOneAndUpdate(
                    { studentId: user._id, termId: template.term },
                    {
                        $set: {
                            studentId: user._id,
                            termId: template.term,
                            kind: "standard",
                            status: "processed",
                            studyGroup: template.studyGroup,
                        },
                    },
                    {
                        session,
                        upsert: true,
                        returnDocument: "after",
                        setDefaultsOnInsert: true,
                    },
                );

                assignedStudentName = user.fullName ?? studentId;
                studyGroup = template.studyGroup;
            });

            res.json({
                message: `${assignedStudentName} assigned to ${studyGroup}`,
            });
        } catch (error) {
            try {
                handleError(error, res);
            } catch (rethrown) {
                next(rethrown);
            }
        } finally {
            await session.endSession();
        }
    },
);

export default router;
