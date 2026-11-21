import { Router } from "express";
import { z } from "zod";
import { CourseOffering, getAllOfferingSessions, type IOfferingGroup } from "./CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { requireRole } from "../../middleware/requireRole.js";
import mongoose from "mongoose";

const DuplicateOfferingsSchema = z.object({
    sourceAcademicYear: z.string().regex(/^\d{4}\/\d{4}$/),
    sourceSeason: z.string(),
    targetTermId: z.string().regex(/^[0-9a-fA-F]{24}$/),
});

const router = Router();

type DuplicateSlot = {
    id: mongoose.Types.ObjectId;
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    day: string;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
};

type ConflictCandidate = {
    course: mongoose.Types.ObjectId;
    slots: DuplicateSlot[];
};

function hasTimetableConflict(slots: DuplicateSlot[], candidates: ConflictCandidate[]): boolean {
    return slots.some((slot) => {
        const start = toMinutes(slot.startTime);
        const end = toMinutes(slot.endTime);

        return candidates.some((candidate) =>
            candidate.slots.some((other) => {
                if (slot.room !== other.room || slot.day !== other.day) return false;
                return start < toMinutes(other.endTime) && end > toMinutes(other.startTime);
            }),
        );
    });
}

function toMinutes(time: string): number {
    const [hours = 0, minutes = 0] = time.split(":").map(Number);
    return hours * 60 + minutes;
}

router.use(requireAuth);

router.post(
    "/duplicate",
    requireRole("Administrator"),
    validate({ body: DuplicateOfferingsSchema }),
    async (req, res, next) => {
        try {
            const { sourceAcademicYear, sourceSeason, targetTermId } = req.body;

            const results = {
                sourceCount: 0,
                copied: 0,
                skipped: [] as Array<{ course: string; reason: string }>,
                conflicts: [] as Array<{ course: string; reason: string }>,
            };

            const [sourceTerm, targetTerm] = await Promise.all([
                AcademicTerm.findOne({
                    academicYear: sourceAcademicYear,
                    season: sourceSeason,
                }),
                AcademicTerm.findById(targetTermId),
            ]);

            if (!sourceTerm) {
                const error = new Error("Source academic term not found") as Error & {
                    status?: number;
                };
                error.status = 404;
                throw error;
            }
            if (!targetTerm) {
                const error = new Error("Target academic term not found") as Error & {
                    status?: number;
                };
                error.status = 404;
                throw error;
            }
            if (sourceTerm._id.equals(targetTerm._id)) {
                const error = new Error("Source and target terms must be different") as Error & {
                    status?: number;
                };
                error.status = 400;
                throw error;
            }

            const [sourceOfferings, targetOfferings] = await Promise.all([
                CourseOffering.find({ term: sourceTerm._id }).lean(),
                CourseOffering.find({ term: targetTerm._id }).lean(),
            ]);
            results.sourceCount = sourceOfferings.length;

            const existingCourses = new Set(
                targetOfferings.map((offering) => offering.course.toString()),
            );
            const conflictCandidates: ConflictCandidate[] = targetOfferings.map((offering) => ({
                course: offering.course,
                slots: getAllOfferingSessions(offering) as DuplicateSlot[],
            }));
            const duplicates: Array<{
                course: mongoose.Types.ObjectId;
                term: mongoose.Types.ObjectId;
                assignedInstructors: mongoose.Types.ObjectId[];
                eligibleGroups: [string, number][];
                isPublished: false;
                groups: IOfferingGroup[];
            }> = [];

            for (const sourceOffering of sourceOfferings) {
                const courseId = sourceOffering.course.toString();
                if (existingCourses.has(courseId)) {
                    results.skipped.push({
                        course: courseId,
                        reason: "Offering already exists in target term",
                    });
                    continue;
                }

                const slots = getAllOfferingSessions(sourceOffering).map((slot) => ({
                    ...slot,
                    id: new mongoose.Types.ObjectId(),
                    assignedCount: 0,
                })) as DuplicateSlot[];
                const slotByOldId = new Map(
                    getAllOfferingSessions(sourceOffering).map((slot, index) => [
                        String(slot.id),
                        slots[index]!,
                    ]),
                );
                const groups = sourceOffering.groups.map((group) => ({
                    ...group,
                    id: new mongoose.Types.ObjectId(),
                    lectureSlots: group.lectureSlots.map((slot) =>
                        slotByOldId.get(String(slot.id))!,
                    ),
                    tutorials: group.tutorials.map((tutorial) => ({
                        ...tutorial,
                        id: new mongoose.Types.ObjectId(),
                        tutorialSlots: tutorial.tutorialSlots.map((slot) =>
                            slotByOldId.get(String(slot.id))!,
                        ),
                        labSlots: tutorial.labSlots.map((slot) =>
                            slotByOldId.get(String(slot.id))!,
                        ),
                    })),
                })) as IOfferingGroup[];

                if (hasTimetableConflict(slots, conflictCandidates)) {
                    results.conflicts.push({
                        course: courseId,
                        reason: "Timetable conflict",
                    });
                }

                duplicates.push({
                    course: sourceOffering.course,
                    term: targetTerm._id,
                    assignedInstructors: sourceOffering.assignedInstructors,
                    eligibleGroups: sourceOffering.eligibleGroups as [string, number][],
                    isPublished: false,
                    groups,
                });
                existingCourses.add(courseId);
                conflictCandidates.push({ course: sourceOffering.course, slots });
            }

            if (duplicates.length > 0) {
                await CourseOffering.insertMany(duplicates, { ordered: true });
            }
            results.copied = duplicates.length;

            res.json(results);
        } catch (error) {
            next(error);
        }
    },
);

export default router;
