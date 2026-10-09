import { Router } from "express";
import { CourseOffering } from "./CourseOffering.js";
import { offeringService } from "./OfferingService.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { CourseOfferingSchema, UpdateCourseOfferingSchema } from "./offering.schema.js";
import { requireRole } from "../../middleware/requireRole.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res, next) => {
    try {
        const { isPublished } = req.query;
        const filter: any = {};

        // If user is not staff, only show published offerings
        if (req.user && (req.user.role === "Normal Student" || req.user.role === "Advising Student")) {
            filter.isPublished = true;
        } else if (isPublished !== undefined) {
            filter.isPublished = isPublished === "true";
        }

        const offeringsQuery = CourseOffering.find(filter);
        if (req.query.populateCourse === "true") {
            offeringsQuery.populate("course", "courseCode courseName");
        }
        const offerings = await offeringsQuery;
        res.json(offerings);
    } catch (error) {
        next(error);
    }
});

router.get("/:id",requireRole("Administrator"), async (req, res, next) => {
    try {
        const offering = await CourseOffering.findById(req.params.id);
        if (!offering) {
            res.status(404).json({ error: "Offering not found" });
            return;
        }
        res.json(offering);
    } catch (error) {
        next(error);
    }
});

router.post("/",requireRole("Administrator"), validate({ body: CourseOfferingSchema }), async (req, res, next) => {
    try {
        // Validate conflicts and capacity for all proposed slots
        for (const slot of req.body.slots) {
            // 1. Capacity Validation
            if (slot.assignedCount > slot.maxCapacity) {
                res.status(400).json({
                    error: "Invalid capacity",
                    details: `Assigned count (${slot.assignedCount}) cannot exceed max capacity (${slot.maxCapacity})`
                });
                return;
            }

            // 2. Conflict Validation
            const conflict = await offeringService.checkTimetableConflict(
                req.body.term,
                slot.room,
                slot.day,
                slot.startTime,
                slot.endTime
            );
            if (conflict.hasConflict) {
                res.status(400).json({
                    error: "Timetable conflict",
                    details: `Room ${slot.room} is already occupied on ${slot.day} at ${slot.startTime}-${slot.endTime}`
                });
                return;
            }
        }

        const offering = await CourseOffering.create(req.body);
        res.status(201).json(offering);
    } catch (error) {
        next(error);
    }
});

router.put("/:id",requireRole("Administrator"), validate({ body: UpdateCourseOfferingSchema }), async (req, res, next) => {
    try {
        const offering = await CourseOffering.findById(req.params.id);
        if (!offering) {
            res.status(404).json({ error: "Offering not found" });
            return;
        }

        // 1. Capacity Validation
        if (req.body.slots) {
            for (const slot of req.body.slots) {
                const existingSlot = offering.slots.find(s => s.id.toString() === slot.id?.toString());
                if (existingSlot) {
                    try {
                        offeringService.validateCapacity(existingSlot.assignedCount, slot.maxCapacity);
                    } catch (error: any) {
                        res.status(400).json({ error: error.message });
                        return;
                    }
                }


                

                // 2. Conflict Validation
                const conflict = await offeringService.checkTimetableConflict(
                    offering.term.toString(),
                    slot.room,
                    slot.day,
                    slot.startTime,
                    slot.endTime,
                    offering._id.toString(),
                    slot.id?.toString()
                );
                if (conflict.hasConflict) {
                    res.status(400).json({ error: "Timetable conflict" });
                    return;
                }
            }
        }

        const updatedOffering = await CourseOffering.findByIdAndUpdate(
            req.params.id,
            { $set: req.body },
            { new: true }
        );
        res.json(updatedOffering);
    } catch (error) {
        next(error);
    }
});

router.patch("/:id/publish",requireRole("Administrator"), async (req, res, next) => {
    try {
        const { isPublished } = req.body;
        if (isPublished === false) {
            const result = await offeringService.canUnpublish(String(req.params.id));
            if (!result.canUnpublish) {
                res.status(400).json({ error: result.reason });
                return;
            }
        }
        

        const offering = await CourseOffering.findByIdAndUpdate(
            req.params.id,
            { isPublished },
            { new: true }
        );
        res.json(offering);
    } catch (error) {
        next(error);
    }
});

router.delete("/:id",requireRole("Administrator"), async (req, res, next) => {
    try {
        const result = await offeringService.canDelete(String(req.params.id));
        if (!result.canDelete) {
            res.status(400).json({ error: result.reason });
            return;
        }

        await CourseOffering.findByIdAndDelete(req.params.id);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
});

export default router;
