import { Router } from "express";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { validate } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireCoordinator } from "../../middleware/requireCoordinator.js";
import {
    StandardScheduleSchema,
    UpdateStandardScheduleSchema,
    AssignStudentToGroupSchema
} from "./scheduleTemplate.schema.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { User } from "../users/User.js";
import mongoose from "mongoose";

const router = Router();

router.use(requireAuth);
router.use(requireCoordinator);

/**
 * Helper to check for timetable conflicts within a set of slots.
 * Timetable conflict: Two slots overlap on the same day.
 */
async function validateTemplateConflicts(slotsData: { offeringId: string; slotId: string }[], termId?: string) {
    const slotDetails: any[] = [];

    for (const item of slotsData) {
        console.log("DATABASE:", mongoose.connection.name);
console.log("COLLECTION:", CourseOffering.collection.name);
console.log("OFFERING ID:", item.offeringId);

const offering = await CourseOffering.findById(item.offeringId);

console.log("FOUND OFFERING:", offering);
        if (!offering) throw new Error(`Offering ${item.offeringId} not found`);

        if (termId && offering.term.toString() !== termId) {
            throw new Error(`Offering ${offering._id} does not belong to the selected academic term`);
        }

        const slot = offering.slots.find(s => s.id.toString() === item.slotId);
        if (!slot) throw new Error(`Slot ${item.slotId} not found in offering ${item.offeringId}`);

        slotDetails.push({
            course: offering.course,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            slotId: slot.id
        });
    }

    const timeToMinutes = (time: string) => {
        const [h, m] = time.split(":").map(Number);
        return h * 60 + m;
    };

    for (let i = 0; i < slotDetails.length; i++) {
        for (let j = i + 1; j < slotDetails.length; j++) {
            const s1 = slotDetails[i];
            const s2 = slotDetails[j];

            if (s1.day === s2.day) {
                const start1 = timeToMinutes(s1.startTime);
                const end1 = timeToMinutes(s1.endTime);
                const start2 = timeToMinutes(s2.startTime);
                const end2 = timeToMinutes(s2.endTime);

                if (start1 < end2 && end1 > start2) {
                    throw new Error(`Timetable conflict: Slots ${s1.slotId} and ${s2.slotId} overlap on ${s1.day}`);
                }
            }
        }
    }
}

// Req 28: Create standard schedule template
router.post("/", validate({ body: StandardScheduleSchema }), async (req, res, next) => {
    try {
        await validateTemplateConflicts(req.body.allocatedSlots, req.body.term);
        const template = await StandardSchedule.create(req.body);
        res.status(201).json(template);
    } catch (error: any) {
        res.status(400).json({ error: error.message });
    }
});

// Req 29: Update standard schedule template
// Req 29: Update standard schedule template
router.put("/", validate({ body: UpdateStandardScheduleSchema }), async (req, res, next) => {
    try {
        const { term, major, semester, studyGroup } = req.body;

        const template = await StandardSchedule.findOne({
            term,
            major,
            semester,
            studyGroup
        });

        if (!template) {
            return res.status(404).json({ error: "Schedule template not found" });
        }

        const updatedSlots = req.body.allocatedSlots || template.allocatedSlots;
        const termId = term || template.term.toString();

        await validateTemplateConflicts(updatedSlots, termId);

        const updatedTemplate = await StandardSchedule.findOneAndUpdate(
            {
                term,
                major,
                semester,
                studyGroup
            },
            { $set: req.body },
            { new: true }
        );

        res.json(updatedTemplate);
    } catch (error: any) {
        res.status(400).json({ error: error.message });
    }
});

// Req 30: Assign or reassign normal students to a standard schedule group
// Req 30: Assign or reassign normal students to a standard schedule group
router.patch("/assign", validate({ body: AssignStudentToGroupSchema }), async (req, res, next) => {
    try {
        const { studentId, scheduleId } = req.body;

        const template = await StandardSchedule.findById(scheduleId);
        if (!template) {
            return res.status(404).json({ error: "Schedule template not found" });
        }

        const user = await User.findById(studentId);
        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }

        if (user.role !== "Normal Student") {
            return res.status(400).json({
                error: "Only Normal Students can be assigned to standard schedule templates"
            });
        }

        // Make sure the student's major and semester match the schedule template
        if (
            user.student?.major !== template.major ||
            user.student?.currentSemester !== template.semester
        ) {
            return res.status(400).json({
                error: "Student major and semester do not match the schedule template"
            });
        }

        await User.findByIdAndUpdate(studentId, {
            $set: {
                "student.assignedScheduleId": scheduleId,
                "student.workflow.status": "Schedule Assigned",
                "student.workflow.updatedAt": new Date()
            }
        });

        res.json({
            message: "Normal Student successfully assigned to schedule group"
        });
    } catch (error: any) {
        next(error);
    }
});

export default router;
