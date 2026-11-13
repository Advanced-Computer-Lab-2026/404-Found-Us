
import { Router } from "express";
import { CourseOffering } from "./CourseOffering.js";
import { offeringService } from "./OfferingService.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import {
    CourseOfferingSchema,
    UpdateCourseOfferingSchema,
} from "./offering.schema.js";
import { requireRole } from "../../middleware/requireRole.js";
import { User } from "../users/User.js";


const router = Router();

router.use(requireAuth);

router.get("/", async (req, res, next) => {
    try {
        const { isPublished, termId } = req.query;
        const filter: { term?: string; isPublished?: boolean } = {};

        if (typeof termId === "string" && termId) {
            filter.term = termId;
        }

        // Students can only see published offerings.
        if (
            req.user &&
            (req.user.role === "Normal Student" ||
                req.user.role === "Advising Student")
        ) {
            filter.isPublished = true;
        } else if (isPublished !== undefined) {
            filter.isPublished = isPublished === "true";
        }

        const offeringsQuery = CourseOffering.find(filter);

        if (req.query.populateCourse === "true") {
            offeringsQuery.populate("course");
        }

        const offerings = await offeringsQuery;
        res.json(offerings);
    } catch (error) {
        next(error);
    }
});

router.get("/:id", requireRole("Administrator"), async (req, res, next) => {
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

router.post(
    "/",
    requireRole("Administrator"),
    validate({ body: CourseOfferingSchema }),
    async (req, res, next) => {
        try {
            if (req.body.assignedInstructors && req.body.assignedInstructors.length > 0) {
                const users = await User.find({
                    _id: { $in: req.body.assignedInstructors },
                    role: { $in: ["Instructor", "Advisor"] },
                });

                if (users.length !== req.body.assignedInstructors.length) {
                    res.status(400).json({
                        error: "Invalid instructors",
                        details: "One or more of the provided user IDs are invalid or do not have the 'Instructor' or 'Advisor' role.",
                    });
                    return;
                }
            }

            const proposedSlots = req.body.slots;

            for (let i = 0; i < proposedSlots.length; i++) {
                const slot = proposedSlots[i];

                if (slot.assignedCount > slot.maxCapacity) {
                    res.status(400).json({
                        error: "Invalid capacity",
                        details: `Assigned count (${slot.assignedCount}) cannot exceed max capacity (${slot.maxCapacity})`,
                    });
                    return;
                }

                const conflict =
                    await offeringService.checkTimetableConflict(
                        req.body.term,
                        slot.room,
                        slot.day,
                        slot.startTime,
                        slot.endTime,
                        undefined,
                        req.body.course,
                        slot,
                        proposedSlots.filter(
                            (_other: typeof slot, index: number) =>
                                index !== i,
                        ),
                    );

                if (conflict.hasConflict) {
                    if (conflict.reason === "capacity") {
                        res.status(400).json({
                            error: "Invalid shared slot capacity",
                            details:
                                "Combined assigned students exceed the shared slot capacity.",
                        });
                    } else if (
                        conflict.reason === "capacity-mismatch"
                    ) {
                        res.status(400).json({
                            error: "Invalid shared slot capacity",
                            details:
                                "Groups sharing a session must have the same maxCapacity.",
                        });
                    } else {
                        res.status(400).json({
                            error: "Timetable conflict",
                            details: `Room ${slot.room} is already occupied on ${slot.day} at ${slot.startTime}-${slot.endTime}`,
                        });
                    }

                    return;
                }
            }

            const offering = await CourseOffering.create(req.body);
            res.status(201).json(offering);
        } catch (error) {
            next(error);
        }
    },
);

router.put(
    "/:id",
    requireRole("Administrator"),
    validate({ body: UpdateCourseOfferingSchema }),
    async (req, res, next) => {
        try {
            if (req.body.assignedInstructors && req.body.assignedInstructors.length > 0) {
                const users = await User.find({
                    _id: { $in: req.body.assignedInstructors },
                    role: { $in: ["Instructor", "Advisor"] },
                });

                if (users.length !== req.body.assignedInstructors.length) {
                    res.status(400).json({
                        error: "Invalid instructors",
                        details: "One or more of the provided user IDs are invalid or do not have the 'Instructor' or 'Advisor' role.",
                    });
                    return;
                }
            }

            const offering = await CourseOffering.findById(req.params.id);

            if (!offering) {
                res.status(404).json({ error: "Offering not found" });
                return;
            }

            if (req.body.slots) {
                const proposedSlots = req.body.slots;
                const courseId = (
                    req.body.course ?? offering.course
                ).toString();

                for (let i = 0; i < proposedSlots.length; i++) {
                    const slot = proposedSlots[i];

                    if (slot.assignedCount > slot.maxCapacity) {
                        res.status(400).json({
                            error: "Invalid capacity",
                            details: `Assigned count (${slot.assignedCount}) cannot exceed max capacity (${slot.maxCapacity})`,
                        });
                        return;
                    }

                    const existingSlot = offering.slots.find(
                        (existing) =>
                            existing.id.toString() ===
                            slot.id?.toString(),
                    );

                    if (existingSlot) {
                        try {
                            offeringService.validateCapacity(
                                existingSlot.assignedCount,
                                slot.maxCapacity,
                            );
                        } catch (error: any) {
                            res.status(400).json({
                                error: error.message,
                            });
                            return;
                        }
                    }

                    const conflict =
                        await offeringService.checkTimetableConflict(
                            (req.body.term ?? offering.term).toString(),
                            slot.room,
                            slot.day,
                            slot.startTime,
                            slot.endTime,
                            offering._id.toString(),
                            courseId,
                            slot,
                            proposedSlots.filter(
                                (_other: typeof slot, index: number) =>
                                    index !== i,
                            ),
                        );

                    if (conflict.hasConflict) {
                        if (conflict.reason === "capacity") {
                            res.status(400).json({
                                error: "Invalid shared slot capacity",
                                details:
                                    "Combined assigned students exceed the shared slot capacity.",
                            });
                        } else if (
                            conflict.reason === "capacity-mismatch"
                        ) {
                            res.status(400).json({
                                error: "Invalid shared slot capacity",
                                details:
                                    "Groups sharing a session must have the same maxCapacity.",
                            });
                        } else {
                            res.status(400).json({
                                error: "Timetable conflict",
                                details:
                                    "Room is already occupied during this time.",
                            });
                        }

                        return;
                    }
                }
            }

            const updatedOffering =
                await CourseOffering.findByIdAndUpdate(
                    req.params.id,
                    { $set: req.body },
                    { new: true },
                );

            res.json(updatedOffering);
        } catch (error) {
            next(error);
        }
    },
);

router.patch(
    "/:id/publish",
    requireRole("Administrator"),
    async (req, res, next) => {
        try {
            const { isPublished } = req.body;

            if (isPublished === false) {
                const result = await offeringService.canUnpublish(
                    String(req.params.id),
                );

                if (!result.canUnpublish) {
                    res.status(400).json({ error: result.reason });
                    return;
                }
            }

            const offering = await CourseOffering.findByIdAndUpdate(
                req.params.id,
                { isPublished },
                { new: true },
            );

            res.json(offering);
        } catch (error) {
            next(error);
        }
    },
);

router.delete(
    "/:id",
    requireRole("Administrator"),
    async (req, res, next) => {
        try {
            const result = await offeringService.canDelete(
                String(req.params.id),
            );

            if (!result.canDelete) {
                res.status(400).json({ error: result.reason });
                return;
            }

            await CourseOffering.findByIdAndDelete(req.params.id);
            res.status(204).send();
        } catch (error) {
            next(error);
        }
    },
);

export default router;
