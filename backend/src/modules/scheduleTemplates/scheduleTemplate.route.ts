import { Router } from "express";
import mongoose from "mongoose";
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

/**
 * Validates the allocated slots:
 *  1. Every offering exists and belongs to `termId`.
 *  2. Every slotId actually exists inside its offering.
 *  3. No slot is allocated twice.
 *  4. If ANY slot of an offering is chosen, EVERY component type that the
 *     offering provides (Lecture / Tutorial / Lab) must also be chosen —
 *     exactly once each.
 *  5. No two chosen slots overlap on the same day.
 */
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

        const slot = offering.slots.find(
            (s) => s.id.toString() === item.slotId,
        );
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
            offeringLabels.set(
                offeringKey,
                offering.course?.toString() ?? offeringKey,
            );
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

function handleError(error: any, res: any) {
    if (error instanceof DomainError) {
        return res.status(error.status).json({ error: error.message });
    }
    if (error?.code === 11000) {
        return res.status(409).json({
            error:
                "A template with this term, major, semester and study group already exists",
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
router.post(
    "/",
    validate({ body: StandardScheduleSchema }),
    async (req, res, next) => {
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
    },
);

// Req 29: Update standard schedule template (slots only)
router.put(
    "/:id",
    validate({ params: ScheduleIdParamSchema, body: UpdateStandardScheduleSchema }),
    async (req, res, next) => {
        try {
            const template = await StandardSchedule.findById(req.params.id);
            if (!template) {
                return res.status(404).json({ error: "Schedule template not found" });
            }

            await validateTemplateConflicts(
                req.body.allocatedSlots,
                template.term.toString(),
            );

            template.allocatedSlots = req.body.allocatedSlots;
            await template.save();

            res.json(await template.populate("term"));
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
        try {
            const { studentId, scheduleId } = req.body;

            const template = await StandardSchedule.findById(scheduleId);
            if (!template) {
                return res.status(404).json({ error: "Schedule template not found" });
            }

            const user = await User.findOne({ "student.studentId": studentId });
            if (!user) {
                return res
                    .status(404)
                    .json({ error: `No student found with ID ${studentId}` });
            }

            if (user.role !== "Normal Student") {
                return res.status(400).json({
                    error:
                        "Only Normal Students can be assigned to standard schedule templates",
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

            res.json({
                message: `${user.fullName ?? studentId} assigned to ${template.studyGroup}`,
            });
        } catch (error) {
            next(error);
        }
    },
);

export default router;