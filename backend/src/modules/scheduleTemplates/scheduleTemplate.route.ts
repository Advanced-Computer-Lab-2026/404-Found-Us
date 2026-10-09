import { Router } from "express";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireCoordinator } from "../../middleware/requireCoordinator.js";
import {
    StandardScheduleSchema,
    UpdateStandardScheduleSchema,
    AssignStudentToGroupSchema,
    ScheduleIdParamSchema,
} from "./scheduleTemplate.schema.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { User } from "../users/User.js";

const router = Router();

router.use(requireAuth);
router.use(requireCoordinator);

const timeToMinutes = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
};

/** Throws if any two slots overlap on the same day, or an offering/slot is invalid. */
async function validateTemplateConflicts(
    slotsData: { offeringId: string; slotId: string }[],
    termId?: string,
) {
    const slotDetails: { day: string; start: number; end: number; label: string }[] = [];

    for (const item of slotsData) {
        const offering = await CourseOffering.findById(item.offeringId);
        if (!offering) throw new Error(`Offering ${item.offeringId} not found`);

        if (termId && offering.term.toString() !== termId) {
            throw new Error(`Offering ${offering._id} does not belong to the selected academic term`);
        }

        const slot = offering.slots.find((s) => s.id.toString() === item.slotId);
        if (!slot) throw new Error(`Slot ${item.slotId} not found in offering ${item.offeringId}`);

        slotDetails.push({
            day: slot.day,
            start: timeToMinutes(slot.startTime),
            end: timeToMinutes(slot.endTime),
            label: `${slot.day} ${slot.startTime}-${slot.endTime}`,
        });
    }

    for (let i = 0; i < slotDetails.length; i++) {
        for (let j = i + 1; j < slotDetails.length; j++) {
            const a = slotDetails[i];
            const b = slotDetails[j];
            if (a.day === b.day && a.start < b.end && a.end > b.start) {
                throw new Error(`Timetable conflict: ${a.label} overlaps with ${b.label}`);
            }
        }
    }
}

// List templates (term populated so the UI can show its name)
router.get("/", async (_req, res, next) => {
    try {
        res.json(await StandardSchedule.find().populate("term").sort({ major: 1, semester: 1, studyGroup: 1 }));
    } catch (error) {
        next(error);
    }
});

// Req 28: Create standard schedule template
router.post("/", validate({ body: StandardScheduleSchema }), async (req, res) => {
    try {
        await validateTemplateConflicts(req.body.allocatedSlots, req.body.term);
        const template = await StandardSchedule.create(req.body);
        res.status(201).json(template);
    } catch (error: any) {
        if (error?.code === 11000) {
            return res.status(409).json({
                error: "A template with this term, major, semester and study group already exists",
            });
        }
        res.status(400).json({ error: error.message });
    }
});

// Req 29: Update standard schedule template (by id, so ANY field can be edited)
router.put(
    "/:id",
    validate({ params: ScheduleIdParamSchema, body: UpdateStandardScheduleSchema }),
    async (req, res) => {
        try {
            const template = await StandardSchedule.findById(req.params.id);
            if (!template) {
                return res.status(404).json({ error: "Schedule template not found" });
            }

            const termId = req.body.term ?? template.term.toString();
            const slots =
                req.body.allocatedSlots ??
                template.allocatedSlots.map((s) => ({
                    offeringId: s.offeringId.toString(),
                    slotId: s.slotId.toString(),
                }));

            await validateTemplateConflicts(slots, termId);

            template.set(req.body);
            await template.save();
            res.json(await template.populate("term"));
        } catch (error: any) {
            if (error?.code === 11000) {
                return res.status(409).json({
                    error: "A template with this term, major, semester and study group already exists",
                });
            }
            res.status(400).json({ error: error.message });
        }
    },
);

// Req 30: Assign or reassign a normal student (by UNIVERSITY student id)
router.patch("/assign", validate({ body: AssignStudentToGroupSchema }), async (req, res, next) => {
    try {
        const { studentId, scheduleId } = req.body;

        const template = await StandardSchedule.findById(scheduleId);
        if (!template) {
            return res.status(404).json({ error: "Schedule template not found" });
        }

        // NOTE: adjust "student.studentId" if your User model names the university id differently
        const user = await User.findOne({ "student.studentId": studentId });
        if (!user) {
            return res.status(404).json({ error: `No student found with ID ${studentId}` });
        }

        if (user.role !== "Normal Student") {
            return res.status(400).json({
                error: "Only Normal Students can be assigned to standard schedule templates",
            });
        }

        if (
            user.student?.major !== template.major ||
            user.student?.currentSemester !== template.semester
        ) {
            return res.status(400).json({
                error: `Student is ${user.student?.major} semester ${user.student?.currentSemester}, but this template is ${template.major} semester ${template.semester}`,
            });
        }

        await User.findByIdAndUpdate(user._id, {
            $set: {
                "student.assignedScheduleId": template._id,
                "student.workflow.status": "Schedule Assigned",
                "student.workflow.updatedAt": new Date(),
            },
        });

        res.json({ message: `${user.fullName ?? studentId} assigned to ${template.studyGroup}` });
    } catch (error) {
        next(error);
    }
});

export default router;